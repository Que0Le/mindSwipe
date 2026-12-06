// Randomness for practice (Explore): each run shows the questions, and the
// choices of a question, in a new order. Grading goes by part and choice id,
// so the order is only how it looks. Exercise lists keep the teacher's order.

/** A shuffled copy (Fisher–Yates). `random` is replaceable for tests. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// "All of the above", "keine davon" … only make sense in their place.
const POSITIONAL = /\b(all|none|both|neither) of (the )?(above|these|them)\b|\b(alle|keine|beide) (der |davon|oben)/i;

/** Some choice lists must keep their order: true / false (two choices read
 *  in a fixed way) and lists that point at other choices ("all of the above"). */
export function keepChoiceOrder(choices: readonly { text: string }[]): boolean {
  return choices.length <= 2 || choices.some((c) => POSITIONAL.test(c.text));
}

interface Shufflable {
  no: number;
  parts: { choices: { text: string }[] }[];
}

/** The questions in a new order, numbered 1, 2, 3 … again, each part's
 *  choices shuffled unless their order matters. */
export function shuffleQuestions<Q extends Shufflable>(questions: readonly Q[], random: () => number = Math.random): Q[] {
  return shuffled(questions, random).map((q, i) => ({
    ...q,
    no: i + 1,
    parts: q.parts.map((p) => (keepChoiceOrder(p.choices) ? p : { ...p, choices: shuffled(p.choices, random) })),
  }));
}
