// Explore: public sets anyone signed in can find and practise (migration 0031).
// Keys never reach the browser: practice_set() sends the questions as a task
// does, and check_practice() grades on the server.
import type { PartFeedback, PartResponse, PracticeSet, PublicSet, ReactionKind, Reactions } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";

function fail(error: { message: string } | null, what: string): never {
  const msg = error?.message ?? "unknown error";
  throw new Error(msg.length < 140 ? msg : `${what} failed`);
}

interface DbPublicSet {
  id: number;
  title: string;
  description: string | null;
  subject: string | null;
  tags: string[] | null;
  author: string | null;
  questions: number;
  learners: number;
  mine: number;
  published_at: string;
  updated_at: string;
}

/** Public sets matching every word of `query` (all of them when empty), most practised first. */
export async function exploreSets(query: string): Promise<PublicSet[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("explore_sets", { p_query: query, p_limit: 40 });
  if (error) fail(error, "Searching");
  return ((data ?? []) as DbPublicSet[]).map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    subject: r.subject,
    tags: r.tags ?? [],
    author: r.author,
    questions: Number(r.questions),
    learners: Number(r.learners),
    mine: Number(r.mine),
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
  }));
}

/** The most used tags of public sets. */
export async function exploreTags(): Promise<{ tag: string; sets: number }[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("explore_tags", { p_limit: 16 });
  if (error) fail(error, "Loading tags");
  return ((data ?? []) as { tag: string; sets: number }[]).map((t) => ({ tag: t.tag, sets: Number(t.sets) }));
}

interface DbPracticeSet {
  id: number;
  title: string;
  description: string | null;
  subject: string | null;
  tags: string[] | null;
  author: string | null;
  total_points: number;
  questions: PracticeSet["questions"];
}

/** A set to practise, or null if it is not public (and not the caller's). */
export async function getPracticeSet(setId: number): Promise<PracticeSet | null> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("practice_set", { p_set: setId });
  if (error) fail(error, "Loading the set");
  const r = data as DbPracticeSet | null;
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    subject: r.subject,
    tags: r.tags ?? [],
    author: r.author,
    totalPoints: Number(r.total_points),
    questions: r.questions ?? [],
  };
}

interface DbFeedback {
  part_id: number;
  response: { value?: string; choices?: string[] };
  correct: boolean;
  earned: number;
  points: number;
  key: string | string[] | null;
  solution: string | null;
  trap: string | null;
  reactions?: Reactions;
}

/** Grade practice answers; feedback for the parts sent (blank ones are skipped). */
export async function checkPractice(
  setId: number,
  answers: { partId: number; response: PartResponse }[]
): Promise<PartFeedback[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("check_practice", {
    p_set: setId,
    p_answers: answers.map((a) => ({ part_id: a.partId, response: a.response })),
  });
  if (error) fail(error, "Checking your answers");
  return ((data ?? []) as DbFeedback[]).map((r) => ({
    partId: r.part_id,
    response: r.response,
    correct: r.correct,
    earned: Number(r.earned),
    points: r.points,
    key: r.key,
    solution: r.solution,
    trap: r.trap,
    reactions: r.reactions ? asReactions(r.reactions) : undefined,
  }));
}

function asReactions(r: Reactions): Reactions {
  return { groan: Number(r.groan), lol: Number(r.lol), heard: Number(r.heard), mine: r.mine ?? null };
}

/** Set (or with null, clear) one's reaction to a part; the counts after it. */
export async function reactPart(setId: number, partId: number, kind: ReactionKind | null): Promise<Reactions> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("react_part", { p_set: setId, p_part: partId, p_kind: kind });
  if (error) fail(error, "Reacting");
  return asReactions(data as Reactions);
}
