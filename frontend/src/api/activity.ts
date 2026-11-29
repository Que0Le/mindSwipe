// The signed-in user's own answers, reactions and views.
import type { BoolMap, AnswerMap } from "../localState";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId } from "./common";

export async function recordAttempt(postId: number, selected: string[], durationMs?: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase
    .from("attempt")
    .insert({ post_id: postId, selected, duration_ms: durationMs ?? null });
  if (error) console.warn("recordAttempt failed:", error.message);
}

export async function setReaction(postId: number, kind: "like" | "dislike", on: boolean): Promise<void> {
  await ensureAuth();
  if (on) {
    const { error } = await supabase.from("reaction").insert({ post_id: postId, kind });
    if (error && error.code !== "23505") console.warn("setReaction failed:", error.message);
  } else {
    const { error } = await supabase.from("reaction").delete().eq("post_id", postId).eq("kind", kind);
    if (error) console.warn("clearReaction failed:", error.message);
  }
}

export async function recordView(postId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("view_event").insert({ post_id: postId });
  if (error) console.warn("recordView failed:", error.message);
}

/** Hydrate per-user state (likes + answered choices) from the DB on load.
 *  null if it could not be read, so the caller keeps its local copy. */
export async function getUserState(): Promise<{ likes: BoolMap; answers: AnswerMap } | null> {
  await ensureAuth();
  const likes: BoolMap = {};
  const answers: AnswerMap = {};
  // Filter by user: staff may also read their students' attempts. Newest first,
  // so the API's row limit drops old history rather than recent answers.
  const uid = await currentUserId();
  if (!uid) return null;
  const [reacts, atts] = await Promise.all([
    supabase.from("reaction").select("post_id,kind").eq("kind", "like"),
    supabase.from("attempt").select("post_id,selected").eq("user_id", uid).order("id", { ascending: false }),
  ]);
  if (reacts.error || atts.error) return null;
  for (const r of (reacts.data ?? []) as { post_id: number }[]) likes[r.post_id] = true;
  for (const a of (atts.data ?? []) as { post_id: number; selected: string[] }[]) {
    if (Array.isArray(a.selected) && a.selected.length) answers[a.post_id] ??= a.selected;
  }
  return { likes, answers };
}

/** Delete this user's attempts + reactions (RLS scopes it to their own rows). */
export async function clearUserActivity(): Promise<void> {
  await ensureAuth();
  const att = await supabase.from("attempt").delete().gte("id", 0);
  if (att.error) console.warn("clear attempts failed:", att.error.message);
  const rea = await supabase.from("reaction").delete().gte("id", 0);
  if (rea.error) console.warn("clear reactions failed:", rea.error.message);
}
