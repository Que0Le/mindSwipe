// Group the answers to one part: equal answers together (0,5 = 1/2), from
// most to least common. Never "right first": the order must not give the
// answer away while the teacher keeps it hidden.
import { parseNumber, type AnswerType, type Response } from "./answers.ts";

export interface GivenAnswer {
  userId: string;
  response: Response;
  correct: boolean;
}

export interface AnswerGroup {
  text: string; // as most students wrote it, or the chosen choices' text
  count: number;
  share: number; // 0..100, of everyone who answered this part
  correct: boolean;
  userIds: string[];
}

/** One key per distinct answer; `text` is how this response reads. For
 *  choices it is the chosen choices' text, for numbers what the student typed. */
function normal(type: AnswerType, choices: { id: string; text: string }[], r: Response): { key: string; text: string } {
  if (type === "number") {
    const raw = (r.value ?? "").trim();
    const n = parseNumber(raw);
    return { key: n == null ? `t:${raw.toLowerCase()}` : `n:${+n.toPrecision(12)}`, text: raw };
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
    const { key, text } = normal(type, choices, a.response);
    const g = groups.get(key) ?? { forms: new Map<string, number>(), correct: false, userIds: [] as string[] };
    g.forms.set(text, (g.forms.get(text) ?? 0) + 1);
    g.correct ||= a.correct;
    g.userIds.push(a.userId);
    groups.set(key, g);
  }
  const total = answers.length;
  return [...groups.values()]
    .map((g) => ({
      // the most common way of writing it
      text: [...g.forms.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
      count: g.userIds.length,
      share: total ? Math.round((g.userIds.length / total) * 100) : 0,
      correct: g.correct,
      userIds: g.userIds,
    }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}

export interface ChoiceCount {
  id: string;
  count: number;
  share: number; // 0..100 of everyone who answered; for several choices they add up to more
}

/** How many students ticked each choice, in the order students see them, and
 *  how many got the whole part right. */
export function countChoices(
  choices: { id: string }[],
  answers: GivenAnswer[]
): { choices: ChoiceCount[]; allCorrect: number; allCorrectShare: number } {
  const total = answers.length;
  const share = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const allCorrect = answers.filter((a) => a.correct).length;
  return {
    choices: choices.map((c) => {
      const count = answers.filter((a) => (a.response.choices ?? []).includes(c.id)).length;
      return { id: c.id, count, share: share(count) };
    }),
    allCorrect,
    allCorrectShare: share(allCorrect),
  };
}
