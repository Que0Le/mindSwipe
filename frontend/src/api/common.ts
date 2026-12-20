// Helpers shared by the API modules.
import type { PartFeedback, Reactions } from "../types";
import { supabase } from "../supabase";

/** Throws a Postgres error as a sentence for the user: the database's own
 *  words when short (our functions raise readable ones), else "<what> failed". */
export function fail(error: { message: string } | null, what: string): never {
  const msg = error?.message ?? "unknown error";
  throw new Error(msg.length < 140 ? msg : `${what} failed`);
}

/** The signed-in user's id from the locally cached session ("" if none). Reads
 *  the session rather than hitting /auth/v1/user, so callers stay single-round-trip. */
export async function currentUserId(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.user?.id ?? "";
}

/** A graded part as check_practice() and live_submit() send it. */
export interface DbFeedback {
  part_id: number;
  response: { value?: string; choices?: string[] };
  correct: boolean;
  earned: number;
  points: number;
  key: string | string[] | null;
  solution: string | null;
  trap: string | null;
  reactions?: Reactions;
  blank?: boolean;
}

export function toFeedback(r: DbFeedback): PartFeedback {
  return {
    partId: r.part_id,
    response: r.response,
    correct: r.correct,
    earned: Number(r.earned),
    points: r.points,
    key: r.key,
    solution: r.solution,
    trap: r.trap,
    blank: r.blank,
    reactions: r.reactions ? asReactions(r.reactions) : undefined,
  };
}

export function asReactions(r: Reactions): Reactions {
  return { groan: Number(r.groan), lol: Number(r.lol), heard: Number(r.heard), mine: r.mine ?? null };
}
