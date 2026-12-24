// Explore: public sets anyone signed in can find and practise (migration 0031).
// Keys never reach the browser: practice_set() sends the questions as a task
// does, and check_practice() grades on the server.
import type { PartFeedback, PartResponse, PracticeSet, PublicSet, ReactionKind, Reactions } from "../types";
import { asReactions, rpc, rpcRows, toFeedback, type DbFeedback } from "./common";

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
  const rows = await rpcRows<DbPublicSet>("explore_sets", { p_query: query, p_limit: 40 }, "Searching");
  return rows.map((r) => ({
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
  const rows = await rpcRows<{ tag: string; sets: number }>("explore_tags", { p_limit: 16 }, "Loading tags");
  return rows.map((t) => ({ tag: t.tag, sets: Number(t.sets) }));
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

/** A set to practise, or null if it is not public (and not the caller's).
 *  `round` picks the numbers of questions that have variants: each round others. */
export async function getPracticeSet(setId: number, round?: number): Promise<PracticeSet | null> {
  const r = await rpc<DbPracticeSet | null>("practice_set", { p_set: setId, p_round: round ?? null }, "Loading the set");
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

/** Grade practice answers; feedback for the parts sent (blank ones are skipped).
 *  A part of a question with variants is graded against the variant shown. */
export async function checkPractice(
  setId: number,
  answers: { partId: number; response: PartResponse; variant?: number }[]
): Promise<PartFeedback[]> {
  const rows = await rpcRows<DbFeedback>(
    "check_practice",
    {
      p_set: setId,
      p_answers: answers.map((a) => ({ part_id: a.partId, response: a.response, ...(a.variant ? { variant: a.variant } : {}) })),
    },
    "Checking your answers"
  );
  return rows.map(toFeedback);
}

/** Set (or with null, clear) one's reaction to a part; the counts after it. */
export async function reactPart(setId: number, partId: number, kind: ReactionKind | null): Promise<Reactions> {
  return asReactions(await rpc<Reactions>("react_part", { p_set: setId, p_part: partId, p_kind: kind }, "Reacting"));
}
