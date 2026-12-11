/** An error as a sentence for the person: its message, or `fallback` when it
 *  has none (or is not an Error at all). */
export function errText(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}
