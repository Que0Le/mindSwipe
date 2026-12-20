// Group the answers to one part: equal answers together (0,5 = 1/2), in the
// order they first came in. Never sorted by count or "right first": the order
// must not give the answer away while the teacher keeps it hidden.
import { normText, parseNumber, type AnswerType, type Response } from "./answers.ts";

export interface GivenAnswer {
  userId: string;
  response: Response;
  correct: boolean;
}

export interface AnswerGroup {
  text: string; // as most students wrote it, or the chosen choices' text
  count: number;
  correct: boolean;
  userIds: string[];
}

/** One key per distinct answer; `text` is how this response reads. For
 *  choices it is the chosen choices' text, otherwise what the student typed. */
function normal(type: AnswerType, choices: { id: string; text: string }[], r: Response): { key: string; text: string } {
  if (type === "number") {
    const raw = (r.value ?? "").trim();
    const n = parseNumber(raw);
    return { key: n == null ? `t:${raw.toLowerCase()}` : `n:${+n.toPrecision(12)}`, text: raw };
  }
  if (type === "text") {
    const raw = normText(r.value, true);
    return { key: `s:${raw.toLowerCase()}`, text: raw };
  }
  const ids = [...(r.choices ?? [])].sort();
  return { key: `c:${ids.join(",")}`, text: ids.map((id) => choices.find((c) => c.id === id)?.text ?? id).join(" + ") };
}

export function groupAnswers(
  type: AnswerType,
  choices: { id: string; text: string }[],
  answers: GivenAnswer[]
): AnswerGroup[] {
  // per distinct answer: how often each way of writing it occurs (0,5 / 1/2)
  const groups = new Map<string, { forms: Map<string, number>; correct: boolean; userIds: string[] }>();
  for (const a of answers) {
    const n = normal(type, choices, a.response);
    // where case matters, "Ja" (right) and "ja" (wrong) stay apart
    const key = type === "text" ? `${n.key}:${a.correct}` : n.key;
    const text = n.text;
    const g = groups.get(key) ?? { forms: new Map<string, number>(), correct: false, userIds: [] as string[] };
    g.forms.set(text, (g.forms.get(text) ?? 0) + 1);
    g.correct ||= a.correct;
    g.userIds.push(a.userId);
    groups.set(key, g);
  }
  // a Map keeps the order of first appearance
  return [...groups.values()].map((g) => ({
    // the most common way of writing it
    text: [...g.forms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
    count: g.userIds.length,
    correct: g.correct,
    userIds: g.userIds,
  }));
}

/** How many students ticked each choice, in the order students see them, and
 *  how many got the whole part right. */
export function countChoices(
  choices: { id: string }[],
  answers: Pick<GivenAnswer, "response" | "correct">[]
): { choices: { id: string; count: number }[]; allCorrect: number } {
  return {
    choices: choices.map((c) => ({
      id: c.id,
      count: answers.filter((a) => (a.response.choices ?? []).includes(c.id)).length,
    })),
    allCorrect: answers.filter((a) => a.correct).length,
  };
}

/** Answers grouped per part id, in one pass, keeping their order. */
export function byPart<A extends { partId: number }>(answers: A[]): Map<number, A[]> {
  const m = new Map<number, A[]>();
  for (const a of answers) {
    const list = m.get(a.partId);
    if (list) list.push(a);
    else m.set(a.partId, [a]);
  }
  return m;
}
