/** Earned over possible as a whole percentage; null when nothing was possible. */
export function pct(earned: number, possible: number): number | null {
  return possible > 0 ? Math.round((earned / possible) * 100) : null;
}
