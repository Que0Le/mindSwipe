// Audio in questions (docs/MEDIA.md, migration 0034). Files sit in the
// private bucket 'media'; the browser gets signed URLs. Every player on the
// page asks for its id; the ids asked within one tick go in one call to
// media_info() and one to storage, so a set of 30 questions costs two requests.
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";

export interface MediaFile {
  id: string;
  kind: "audio" | "image";
  mime: string;
  durationMs: number | null;
  url: string;
}

/** loading · ready · missing (unknown, not allowed, or the file is gone) */
export type MediaState = { status: "loading" } | { status: "ready"; file: MediaFile } | { status: "missing" };

// Signed URLs live an hour; ask again after 50 minutes.
const URL_SECONDS = 3600;
const FRESH_MS = 50 * 60 * 1000;

const cache = new Map<string, { at: number; promise: Promise<MediaFile | null> }>();
let queue = new Map<string, (f: MediaFile | null) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush(): Promise<void> {
  const batch = queue;
  queue = new Map();
  timer = null;
  const ids = [...batch.keys()];
  const found = new Map<string, MediaFile>();
  try {
    await ensureAuth();
    const { data, error } = await supabase.rpc("media_info", { p_ids: ids });
    if (error) throw error;
    const rows = (data ?? []) as { public_id: string; path: string; kind: MediaFile["kind"]; mime: string; duration_ms: number | null }[];
    if (rows.length > 0) {
      const { data: signed, error: e2 } = await supabase.storage
        .from("media")
        .createSignedUrls(rows.map((r) => r.path), URL_SECONDS);
      if (e2) throw e2;
      for (const r of rows) {
        const s = signed?.find((x) => x.path === r.path);
        if (s?.signedUrl && !s.error)
          found.set(r.public_id, { id: r.public_id, kind: r.kind, mime: r.mime, durationMs: r.duration_ms, url: s.signedUrl });
      }
    }
  } catch {
    // a failed request: forget these ids, so the next player asks again
    for (const id of ids) cache.delete(id);
  }
  for (const [id, done] of batch) done(found.get(id) ?? null);
}

/** One file, from the cache or with the next batch. */
export function loadMedia(id: string): Promise<MediaFile | null> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.promise;
  const promise = new Promise<MediaFile | null>((resolve) => {
    queue.set(id, resolve);
    timer ??= setTimeout(() => void flush(), 0);
  });
  cache.set(id, { at: Date.now(), promise });
  return promise;
}

export function useMedia(id: string): MediaState {
  const [state, setState] = useState<{ id: string; s: MediaState }>({ id, s: { status: "loading" } });
  useEffect(() => {
    let live = true;
    void loadMedia(id).then((f) => live && setState({ id, s: f ? { status: "ready", file: f } : { status: "missing" } }));
    return () => {
      live = false;
    };
  }, [id]);
  return state.id === id ? state.s : { status: "loading" };
}

// --- uploading (teachers and authors) ---------------------------------------

export const AUDIO_ACCEPT = ".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a";
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_MS = 10 * 60 * 1000;

/** The length of an audio file, read by the browser; null if it cannot tell. */
function durationOf(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (v: number | null) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    a.preload = "metadata";
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : null);
    a.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    a.src = url;
  });
}

function mimeOf(file: File, ext: string): string {
  if (file.type) return file.type;
  return ext === "mp3" ? "audio/mpeg" : "audio/mp4";
}

/** Uploads an .mp3 or .m4a and returns the token to put into the text. */
export async function uploadAudio(tenantId: number, file: File): Promise<string> {
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] ?? "").toLowerCase();
  if (!["mp3", "m4a"].includes(ext)) throw new Error("Use an .mp3 or .m4a file.");
  if (file.size > MAX_BYTES) throw new Error("The file is larger than 10 MB.");
  const durationMs = await durationOf(file);
  if (durationMs !== null && durationMs > MAX_MS) throw new Error("The recording is longer than 10 minutes.");
  const mime = mimeOf(file, ext);

  const { data, error } = await supabase.rpc("add_media", {
    p_tenant: tenantId,
    p_kind: "audio",
    p_mime: mime,
    p_bytes: file.size,
    p_duration_ms: durationMs,
    p_ext: ext,
  });
  if (error) throw new Error(error.message);
  const made = data as { id: string; path: string };
  const up = await supabase.storage.from("media").upload(made.path, file, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
  const alt = file.name.replace(/\.[^.]+$/, "").replace(/[[\]\n]/g, " ").trim().slice(0, 80) || "Audio";
  return `![${alt}](media:${made.id})`;
}
