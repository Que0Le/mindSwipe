// Helpers for the exam-preparation questions. Keys are computed, not typed:
// num(…, 3 * Math.sqrt(3), { dp: 2 }) writes the key "5,20" and a tolerance
// that accepts the usual rounding.

/** Tag for question text: backslashes stay (LaTeX), ${…} still interpolates. */
export const S = String.raw;

/** A number as German text: 2.5 -> "2,5"; with dp, rounded to dp places. */
export function de(x, dp) {
  if (typeof x !== "number" || !Number.isFinite(x)) throw new Error(`not a number: ${x}`);
  let s = dp == null ? String(Math.round(x * 1e9) / 1e9) : x.toFixed(dp);
  if (s.includes("e")) throw new Error(`number too large or small for text: ${x}`);
  if (s === "-0") s = "0";
  return s.replace("-", "−").replace(".", ",");
}
/** The same number for LaTeX: 2.5 -> "2{,}5", minus as "-". */
export const m = (x, dp) => de(x, dp).replace("−", "-").replace(",", "{,}");

/** A number answer. value: a number (formatted here) or a string such as
 *  "3/10". o.dp: rounded to dp places; the tolerance then accepts one unit in
 *  the last place (other rounding of in-between results, π as 3,14).
 *  o.tol: explicit tolerance. o.wrong: typical wrong answers (for the demo). */
export function num(prompt, value, o = {}) {
  const v = typeof value === "number" ? de(value, o.dp) : value;
  let tol = o.tol ?? (o.dp != null ? 10 ** -o.dp : null);
  // o.pi: worked out with π; 3,14 instead of π is off by 0,05 %, so allow 0,1 %
  if (o.pi) tol = Math.max(tol ?? 0, Math.ceil(Math.abs(value) * 0.001 * 10 ** (o.dp ?? 0)) / 10 ** (o.dp ?? 0));
  const key = { value: v.replace("−", "-") };
  if (tol != null) key.tolerance = de(tol).replace("−", "-");
  return { type: "number", prompt, key, points: o.points, solution: o.solution, wrong: o.wrong?.map(String) };
}

/** Spellings a student may type for a term: with and without spaces, ^2 or ²,
 *  - or −, a * or · or nothing between factors. */
export function spellings(...forms) {
  const out = new Set();
  for (const f of forms) {
    const tight = f.replace(/\s+/g, "");
    const loose = tight.replace(/(?<=[\w)²³])([+\-=])/g, " $1 ");
    for (const base of [tight, loose]) {
      for (const pw of [base, base.replace(/\^2/g, "²").replace(/\^3/g, "³")]) {
        out.add(pw);
        out.add(pw.replace(/-/g, "−"));
        out.add(pw.replace(/(\d)([a-z(])/g, "$1*$2"));
        out.add(pw.replace(/(\d)([a-z(])/g, "$1·$2"));
        out.add(pw.replace(/\)\(/g, ")*("));
        out.add(pw.replace(/\)\(/g, ")·("));
      }
    }
  }
  return [...out];
}

/** Spellings of a point: (3|1), (3 | 1), S(3|1), (3;1); with whole numbers
 *  also (3,1). */
export function point(x, y, name = "S") {
  const a = de(x).replace("−", "-"), b = de(y).replace("−", "-");
  const forms = [`(${a}|${b})`, `(${a} | ${b})`, `${name}(${a}|${b})`, `${name}(${a} | ${b})`, `(${a};${b})`, `(${a}; ${b})`];
  if (Number.isInteger(x) && Number.isInteger(y)) forms.push(`(${a},${b})`, `(${a}, ${b})`);
  return [...new Set([...forms, ...forms.map((f) => f.replace(/-/g, "−"))])];
}

/** A text answer: any of `accepted`. */
export function txt(prompt, accepted, o = {}) {
  return { type: "text", prompt, key: { accepted }, points: o.points, solution: o.solution, wrong: o.wrong };
}

/** A choice answer. correct: an index or a list of indices (select all). */
export function ch(prompt, choices, correct, o = {}) {
  return { type: "choice", prompt, choices, correct: [correct].flat(), points: o.points, solution: o.solution };
}

/** A question for list A (9A), B (9B) or both ("AB"). */
export const Q = (lv, text, ...parts) => ({ lv, text, parts });
