// Helpers shared by the API modules.
import type { PartFeedback, Reactions } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";

/** Throws a Postgres error as a sentence for the user: the database's own
 *  words when short (our functions raise readable ones), else "<what> failed". */
export function fail(error: { message: string } | null, what: string): never {
  const msg = error?.message ?? "unknown error";
  throw new Error(msg.length < 140 ? msg : `${what} failed`);
}

type Args = Record<string, unknown>;
type Result = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Calls a database function as the signed-in user (or the visitor); its
 *  result. `what` names the step for the error ("Saving the list"). */
export async function rpc<T = void>(fn: string, args: Args | undefined, what: string): Promise<T> {
  await ensureAuth();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) fail(error, what);
  return data as T;
}

/** The rows a set-returning function sends ([] for none). */
export async function rpcRows<T>(fn: string, args: Args | undefined, what: string): Promise<T[]> {
  return (await rpc<T[] | null>(fn, args, what)) ?? [];
}

/** Runs a table query, built after sign-in, as the signed-in user; its data. */
export async function query<T>(build: () => Result, what: string): Promise<T> {
  await ensureAuth();
  const { data, error } = await build();
  if (error) fail(error, what);
  return data as T;
}

/** The rows of a table query ([] for none). */
export async function queryRows<T>(build: () => Result, what: string): Promise<T[]> {
  return (await query<T[] | null>(build, what)) ?? [];
}

/** The signed-in user's id (after sign-in) from the locally cached session ("" if
 *  none). Reads the session rather than hitting /auth/v1/user, so callers stay
 *  single-round-trip. */
export async function currentUserId(): Promise<string> {
  await ensureAuth();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.user?.id ?? "";
}

/** A graded part as check_practice(), live_submit() and the task functions send it. */
export interface DbFeedback {
  part_id: number;
  response: { value?: string; choices?: string[] };
  correct: boolean;
  earned: number;
  points: number;
  key: string | string[] | null;
  solution: string | null;
  trap?: string | null; // practice and live practice only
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
