// Helpers shared by the API modules.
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
