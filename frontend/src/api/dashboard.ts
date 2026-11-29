// The home screen: stats, due reviews, topics, playlists, assignments.
import type { Assignment, Playlist, ReviewSummary, Stats, TopicMastery } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { DbPlaylistRow, mapPlaylistRow, PLAYLIST_COLS } from "./common";

export async function getStats(): Promise<Stats> {
  await ensureAuth();
  const { data } = await supabase.from("my_stats").select("*").maybeSingle();
  return (data as Stats) ?? { answered: 0, correct: 0, likes: 0, viewed: 0 };
}

/** null if the schedule can't be read, so the dashboard just hides it. */
export async function getReviewSummary(): Promise<ReviewSummary | null> {
  await ensureAuth();
  const [due, next] = await Promise.all([
    supabase.from("my_review").select("post_id", { count: "exact", head: true }).eq("is_due", true),
    supabase.from("my_review").select("due_on").eq("is_due", false).order("due_on").limit(1),
  ]);
  if (due.error || next.error) return null;
  const rows = (next.data ?? []) as { due_on: string }[];
  return { due: due.count ?? 0, nextOn: rows[0]?.due_on ?? null };
}

export async function getTopicMastery(): Promise<TopicMastery[]> {
  await ensureAuth();
  const { data } = await supabase.from("my_topic_mastery").select("*");
  return (data ?? []) as TopicMastery[];
}

export async function getTopicInterests(): Promise<string[]> {
  await ensureAuth();
  const { data } = await supabase.from("topic_interest").select("topic");
  return ((data ?? []) as { topic: string }[]).map((r) => r.topic);
}

export async function addTopicInterest(topic: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("topic_interest").insert({ topic });
  if (error && error.code !== "23505") console.warn("addTopicInterest:", error.message);
}

export async function removeTopicInterest(topic: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("topic_interest").delete().eq("topic", topic);
  if (error) console.warn("removeTopicInterest:", error.message);
}

export async function getPlaylists(): Promise<Playlist[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("playlist")
    .select(PLAYLIST_COLS)
    .order("id", { ascending: true });
  if (error) return [];
  return ((data ?? []) as unknown as DbPlaylistRow[]).map(mapPlaylistRow);
}

interface DbAssignmentRow {
  id: number;
  title: string;
  description: string | null;
  source_type: "playlist" | "topic";
  playlist_id: number | null;
  topic: string | null;
  assignee: string | null;
  due_at: string | null;
}

export async function getAssignments(): Promise<Assignment[]> {
  await ensureAuth();
  const [{ data: rows }, { data: prog }] = await Promise.all([
    supabase
      .from("assignment")
      .select("id,title,description,source_type,playlist_id,topic,assignee,due_at")
      .order("due_at", { ascending: true }),
    supabase.from("my_assignment_progress").select("*"),
  ]);
  const progMap = new Map<number, { total: number; attempted: number; correct: number }>();
  for (const p of (prog ?? []) as { assignment_id: number; total: number; attempted: number; correct: number }[]) {
    progMap.set(p.assignment_id, { total: p.total, attempted: p.attempted, correct: p.correct });
  }
  return ((rows ?? []) as unknown as DbAssignmentRow[]).map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    sourceType: r.source_type,
    playlistId: r.playlist_id,
    topic: r.topic,
    assignee: r.assignee,
    dueAt: r.due_at,
    progress: progMap.get(r.id) ?? { total: 0, attempted: 0, correct: 0 },
  }));
}
