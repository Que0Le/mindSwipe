// Audio and pictures in questions (docs/MEDIA.md, migrations 0034, 0035).
// Files sit in the private bucket 'media'; the browser gets signed URLs. Every
// player or picture on the page asks for its id; the ids asked within one tick go in one call to
// media_info() and one to storage, so a set of 30 questions costs two requests.
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";

export interface MediaFile {
  id: string;
  kind: "audio" | "image";
  mime: string;
  durationMs: number | null;
  /** Pictures: their size, so the card keeps the space before they load. */
  width: number | null;
  height: number | null;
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
    const rows = (data ?? []) as {
      public_id: string;
      path: string;
      kind: MediaFile["kind"];
      mime: string;
      duration_ms: number | null;
      width: number | null;
      height: number | null;
    }[];
    if (rows.length > 0) {
      const { data: signed, error: e2 } = await supabase.storage
        .from("media")
        .createSignedUrls(rows.map((r) => r.path), URL_SECONDS);
      if (e2) throw e2;
      for (const r of rows) {
        const s = signed?.find((x) => x.path === r.path);
        if (s?.signedUrl && !s.error)
          found.set(r.public_id, {
            id: r.public_id,
            kind: r.kind,
            mime: r.mime,
            durationMs: r.duration_ms,
            width: r.width,
            height: r.height,
            url: s.signedUrl,
          });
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
export const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_MS = 10 * 60 * 1000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** Bigger pictures are scaled down to this many pixels on the long side. */
const IMAGE_LONG_SIDE = 1600;

const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();

/** The name students see: the file name without its extension. */
function altOf(name: string, fallback: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/[[\]\n]/g, " ").trim().slice(0, 80) || fallback;
}

/** Makes the row, uploads the file to its path, returns the token. */
async function upload(
  tenantId: number,
  kind: "audio" | "image",
  body: Blob,
  mime: string,
  ext: string,
  alt: string,
  extra: { durationMs?: number | null; width?: number; height?: number }
): Promise<string> {
  const { data, error } = await supabase.rpc("add_media", {
    p_tenant: tenantId,
    p_kind: kind,
    p_mime: mime,
    p_bytes: body.size,
    p_duration_ms: extra.durationMs ?? null,
    p_ext: ext,
    p_width: extra.width ?? null,
    p_height: extra.height ?? null,
  });
  if (error) throw new Error(error.message);
  const made = data as { id: string; path: string };
  const up = await supabase.storage.from("media").upload(made.path, body, { contentType: mime, upsert: false });
  if (up.error) throw new Error(`Upload failed: ${up.error.message}`);
  return `![${alt}](media:${made.id})`;
}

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

/** Uploads an .mp3 or .m4a and returns the token to put into the text. */
export async function uploadAudio(tenantId: number, file: File): Promise<string> {
  const ext = extOf(file.name);
  if (!["mp3", "m4a"].includes(ext)) throw new Error("Use an .mp3 or .m4a file.");
  if (file.size > MAX_AUDIO_BYTES) throw new Error("The file is larger than 10 MB.");
  const durationMs = await durationOf(file);
  if (durationMs !== null && durationMs > MAX_AUDIO_MS) throw new Error("The recording is longer than 10 minutes.");
  const mime = file.type || (ext === "mp3" ? "audio/mpeg" : "audio/mp4");
  return upload(tenantId, "audio", file, mime, ext, altOf(file.name, "Audio"), { durationMs });
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This picture cannot be read. Use a .jpg, .png or .webp file."));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture could not be made smaller."))), "image/jpeg", quality)
  );
}

/** Uploads a picture and returns the token. A photo that is too large (over
 *  2 MB or over 1600 px on the long side) is scaled down to a JPEG first. */
export async function uploadImage(tenantId: number, file: File): Promise<string> {
  let ext = extOf(file.name);
  if (!["jpg", "jpeg", "png", "webp"].includes(ext)) throw new Error("Use a .jpg, .png or .webp picture.");
  const img = await loadImage(file);
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  let body: Blob = file;
  let mime = file.type || (ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg");

  if (file.size > MAX_IMAGE_BYTES || Math.max(width, height) > IMAGE_LONG_SIDE) {
    const scale = Math.min(1, IMAGE_LONG_SIDE / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("The picture could not be made smaller.");
    g.fillStyle = "#fff"; // JPEG has no transparency: white behind a graph
    g.fillRect(0, 0, width, height);
    g.drawImage(img, 0, 0, width, height);
    body = await toBlob(canvas, 0.85);
    if (body.size > MAX_IMAGE_BYTES) body = await toBlob(canvas, 0.7);
    if (body.size > MAX_IMAGE_BYTES) throw new Error("The picture is larger than 2 MB, even made smaller.");
    mime = "image/jpeg";
    ext = "jpg";
  }
  return upload(tenantId, "image", body, mime, ext, altOf(file.name, "Picture"), { width, height });
}
