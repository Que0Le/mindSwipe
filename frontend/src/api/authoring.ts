// Card drafting and review, playlist curation, assignments.
import type { Choice, Draft, DraftInput, PlaylistItem, PoolCard, ModerationStatus, Playlist } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId, DbPlaylistRow, PLAYLIST_COLS, mapPlaylistRow } from "./common";

interface DbDraftRow {
  id: number;
  status: ModerationStatus;
  subject: string | null;
  topic: string | null;
  difficulty: number | null;
  prompt: string;
  choices: Choice[] | null;
  answer: { correct: string[]; explanation: string } | null;
  visibility: "tenant" | "public" | string;
  created_by: string | null;
  review_note: string | null;
  created_at: string;
}

const DRAFT_COLS =
  "id,status,subject,topic,difficulty,prompt,choices,answer,visibility,created_by,review_note,created_at";

function mapDraft(r: DbDraftRow, myId: string): Draft {
  return {
    id: r.id,
    status: r.status,
    subject: r.subject ?? "",
    topic: r.topic ?? "",
    difficulty: r.difficulty ?? 1,
    prompt: r.prompt ?? "",
    choices: Array.isArray(r.choices) ? r.choices : [],
    correct: r.answer?.correct ?? [],
    explanation: r.answer?.explanation ?? "",
    visibility: r.visibility === "public" ? "public" : "tenant",
    mine: r.created_by === myId,
    reviewNote: r.review_note,
    createdAt: r.created_at,
  };
}

// Pack the editor's fields into the post row shape (choices + answer jsonb).
function draftToRow(input: DraftInput) {
  return {
    subject: input.subject.trim() || null,
    topic: input.topic.trim() || null,
    difficulty: input.difficulty,
    question_type: "mcq",
    prompt: input.prompt.trim(),
    choices: input.choices,
    answer: { correct: input.correct, explanation: input.explanation.trim() },
    visibility: input.visibility,
  };
}

/** Create a card draft. RLS forces status='pending' and created_by=auth.uid(). */
export async function createDraft(tenantId: number, input: DraftInput): Promise<Draft | null> {
  await ensureAuth();
  const myId = await currentUserId();
  const { data, error } = await supabase
    .from("post")
    .insert({ ...draftToRow(input), tenant_id: tenantId, status: "pending", created_by: myId })
    .select(DRAFT_COLS)
    .single();
  if (error) {
    console.warn("createDraft:", error.message);
    return null;
  }
  return mapDraft(data as DbDraftRow, myId);
}

/** Revise an own draft (pending/rejected). Resubmitting a rejected card returns
 *  it to 'pending' for another review pass. RLS enforces ownership + status gate. */
export async function updateDraft(id: number, input: DraftInput): Promise<Draft | null> {
  await ensureAuth();
  const myId = await currentUserId();
  const { data, error } = await supabase
    .from("post")
    .update({ ...draftToRow(input), status: "pending", review_note: null })
    .eq("id", id)
    .select(DRAFT_COLS)
    .single();
  if (error) {
    console.warn("updateDraft:", error.message);
    return null;
  }
  return mapDraft(data as DbDraftRow, myId);
}

/** Move a card to another topic (RLS: own card or staff). Only the topic field
 *  changes, so status stays as-is (no re-review). */
export async function setCardTopic(id: number, topic: string): Promise<boolean> {
  await ensureAuth();
  const { error } = await supabase.from("post").update({ topic: topic.trim() || null }).eq("id", id);
  if (error) {
    console.warn("setCardTopic:", error.message);
    return false;
  }
  return true;
}

/** Delete a card (RLS: own card, or staff of the tenant). Activity + list
 *  memberships cascade. */
export async function deletePost(id: number): Promise<boolean> {
  await ensureAuth();
  const { error } = await supabase.from("post").delete().eq("id", id);
  if (error) {
    console.warn("deletePost:", error.message);
    return false;
  }
  return true;
}

/** The author's own cards (any status). post_read returns created_by = me. */
export async function getMyDrafts(): Promise<Draft[]> {
  await ensureAuth();
  const myId = await currentUserId();
  const { data, error } = await supabase
    .from("post")
    .select(DRAFT_COLS)
    .eq("created_by", myId)
    .order("created_at", { ascending: false });
  if (error) return [];
  return ((data ?? []) as DbDraftRow[]).map((r) => mapDraft(r, myId));
}

/** The staff review queue: pending cards in the tenant. post_read returns the
 *  whole tenant to staff; we filter to pending here. */
export async function getReviewQueue(tenantId: number): Promise<Draft[]> {
  await ensureAuth();
  const myId = await currentUserId();
  const { data, error } = await supabase
    .from("post")
    .select(DRAFT_COLS)
    .eq("tenant_id", tenantId)
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (error) return [];
  return ((data ?? []) as DbDraftRow[]).map((r) => mapDraft(r, myId));
}

/** Staff approve/reject a card. The DB trigger stamps the reviewer and blocks a
 *  non-staff self-approval; a rejection carries an optional note back to the author. */
export async function reviewPost(
  id: number,
  status: "approved" | "rejected",
  note?: string
): Promise<boolean> {
  await ensureAuth();
  const patch: { status: string; review_note: string | null } = {
    status,
    review_note: status === "rejected" ? note?.trim() || null : null,
  };
  const { error } = await supabase.from("post").update(patch).eq("id", id);
  if (error) {
    console.warn("reviewPost:", error.message);
    return false;
  }
  return true;
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);
  // A short random suffix keeps (tenant_id, slug) unique without a round trip.
  return `${base || "playlist"}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Create a playlist. created_by defaults to the caller (RLS: can_author). */
export async function createPlaylist(
  tenantId: number,
  title: string,
  description: string,
  visibility: "tenant" | "public"
): Promise<Playlist | null> {
  await ensureAuth();
  const myId = await currentUserId();
  const { data, error } = await supabase
    .from("playlist")
    .insert({
      tenant_id: tenantId,
      slug: slugify(title),
      title: title.trim(),
      description: description.trim() || null,
      visibility,
    })
    .select(PLAYLIST_COLS)
    .single();
  if (error) {
    console.warn("createPlaylist:", error.message);
    return null;
  }
  const r = data as unknown as DbPlaylistRow;
  return { ...mapPlaylistRow(r), createdBy: r.created_by ?? myId };
}

/** Create a tenant-wide assignment from a playlist (RLS: assignment_write = staff). */
export async function createAssignment(
  tenantId: number,
  input: { title: string; playlistId: number; dueAt: string | null; description?: string }
): Promise<boolean> {
  await ensureAuth();
  const myId = await currentUserId();
  const { error } = await supabase.from("assignment").insert({
    tenant_id: tenantId,
    created_by: myId,
    title: input.title.trim(),
    description: input.description?.trim() || null,
    source_type: "playlist",
    playlist_id: input.playlistId,
    due_at: input.dueAt || null,
  });
  if (error) {
    console.warn("createAssignment:", error.message);
    return false;
  }
  return true;
}

/** Edit a playlist's metadata (RLS: owner or staff). */
export async function updatePlaylist(
  id: number,
  patch: { title?: string; description?: string | null; visibility?: "tenant" | "public"; color?: string | null }
): Promise<boolean> {
  await ensureAuth();
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.description !== undefined) row.description = patch.description?.trim() || null;
  if (patch.visibility !== undefined) row.visibility = patch.visibility;
  if (patch.color !== undefined) row.color = patch.color;
  const { error } = await supabase.from("playlist").update(row).eq("id", id);
  if (error) {
    console.warn("updatePlaylist:", error.message);
    return false;
  }
  return true;
}

/** Delete a playlist (RLS: owner or staff). playlist_item rows cascade. */
export async function deletePlaylist(id: number): Promise<boolean> {
  await ensureAuth();
  const { error } = await supabase.from("playlist").delete().eq("id", id);
  if (error) {
    console.warn("deletePlaylist:", error.message);
    return false;
  }
  return true;
}

/** The ordered cards in a playlist (approved only — matches the delivery feed). */
export async function getPlaylistItems(playlistId: number): Promise<PlaylistItem[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("playlist_item")
    .select("position, post:post(id,prompt,subject,topic,status)")
    .eq("playlist_id", playlistId)
    .order("position", { ascending: true });
  if (error) return [];
  return ((data ?? []) as unknown as {
    position: number;
    post: { id: number; prompt: string; subject: string | null; topic: string | null; status: string } | null;
  }[])
    .filter((r) => r.post && r.post.status === "approved")
    .map((r) => {
      const p = r.post as { id: number; prompt: string; subject: string | null; topic: string | null };
      return { id: p.id, prompt: p.prompt, subject: p.subject ?? "", topic: p.topic ?? "", position: r.position };
    });
}

/** Approved cards in the tenant — the pool the curator can add from, with the
 *  metadata the table sorts on and the choices/answer for the expanded view. */
export async function getApprovedCards(tenantId: number): Promise<PoolCard[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("post")
    .select("id,prompt,subject,topic,difficulty,created_at,choices,answer,visibility")
    .eq("tenant_id", tenantId)
    .eq("status", "approved")
    .order("id", { ascending: true });
  if (error) return [];
  return ((data ?? []) as {
    id: number;
    prompt: string;
    subject: string | null;
    topic: string | null;
    difficulty: number | null;
    created_at: string | null;
    choices: Choice[] | null;
    answer: { correct: string[]; explanation: string } | null;
    visibility: string | null;
  }[]).map((r) => ({
    id: r.id,
    prompt: r.prompt,
    subject: r.subject ?? "",
    topic: r.topic ?? "",
    difficulty: r.difficulty ?? 0,
    createdAt: r.created_at ?? "",
    choices: Array.isArray(r.choices) ? r.choices : [],
    correct: r.answer?.correct ?? [],
    explanation: r.answer?.explanation ?? "",
    visibility: r.visibility === "public" ? "public" : "tenant",
  }));
}

/** Append a card to the end of a playlist (RLS: curate rights on the playlist). */
export async function addToPlaylist(playlistId: number, postId: number, position: number): Promise<boolean> {
  await ensureAuth();
  const { error } = await supabase
    .from("playlist_item")
    .insert({ playlist_id: playlistId, post_id: postId, position });
  if (error && error.code !== "23505") {
    console.warn("addToPlaylist:", error.message);
    return false;
  }
  return true;
}

export async function removeFromPlaylist(playlistId: number, postId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase
    .from("playlist_item")
    .delete()
    .eq("playlist_id", playlistId)
    .eq("post_id", postId);
  if (error) console.warn("removeFromPlaylist:", error.message);
}
