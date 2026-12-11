import type { Task, TaskAnswer } from "./types";

/** How one class did on one question of a list. */
export interface ClassResult {
  groupId: number;
  name: string;
  /** Edited for this class after handing out: parts may not line up. */
  modified: boolean;
  earned: number;
  possible: number;
  /** Per part: right answers of all answers. */
  parts: { right: number; n: number }[];
}

/** Per question of a list, how each class it went to did. Answers are matched
 *  by position (a class's copy has its own question and part ids), so every
 *  row has one entry per class, also a class with no answers yet. A class
 *  that got the list twice counts as one. */
export function classResults(
  handed: readonly (readonly [Task, TaskAnswer[]])[],
  questionCount: number,
  nameOf: (groupId: number) => string
): ClassResult[][] {
  const empty = (t: Task): ClassResult => ({
    groupId: t.groupId,
    name: t.groupName ?? nameOf(t.groupId),
    modified: t.modified,
    earned: 0,
    possible: 0,
    parts: [],
  });
  const perQ: Map<number, ClassResult>[] = [];
  for (const [t, answers] of handed) {
    const at = new Map<number, [number, number]>();
    t.questions.forEach((q, qi) => q.parts.forEach((p, pi) => at.set(p.id, [qi, pi])));
    for (const a of answers) {
      const pos = at.get(a.partId);
      if (!pos) continue;
      const [qi, pi] = pos;
      const row = (perQ[qi] ??= new Map());
      const r = row.get(t.groupId) ?? empty(t);
      row.set(t.groupId, r);
      r.modified ||= t.modified;
      r.earned += a.earned;
      r.possible += a.points;
      const part = (r.parts[pi] ??= { right: 0, n: 0 });
      part.n += 1;
      if (a.correct) part.right += 1;
    }
  }
  const classes = [...new Map(handed.map(([t]) => [t.groupId, t])).values()];
  return Array.from({ length: Math.max(questionCount, perQ.length) }, (_, qi) =>
    classes.map((t) => perQ[qi]?.get(t.groupId) ?? empty(t))
  );
}
