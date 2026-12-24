// Shared by the quadratic-functions seeds: list.mjs (the checked list) and
// templates.mjs (questions with changing numbers). Maths, part builders, the
// checks every part must pass, and the payload save_set() takes.

import katex from "katex";
import { S, num, ch, de, m } from "../exam9/lib.mjs";
import { parseNumber } from "../../../frontend/src/answers.ts";

export { S, de, m };

// --- maths ---------------------------------------------------------------------
/** f(x) = a(x - d)^2 + e, as a function. */
export const vf = (a, d, e) => (x) => a * (x - d) ** 2 + e;
/** The vertex form as LaTeX, in braces so a phone never breaks the line inside: a(x - d)^2 + e, with "-2", "x + 3", "+ 1" written properly. */
export function vtex(a, d, e) {
  const A = a === 1 ? "" : a === -1 ? "-" : m(a);
  const br = d === 0 ? "x" : d > 0 ? `(x - ${m(d)})` : `(x + ${m(-d)})`;
  const sq = d === 0 ? "x^2" : `${br}^2`;
  const E = e === 0 ? "" : e > 0 ? ` + ${m(e)}` : ` - ${m(-e)}`;
  return `{${A}${sq}${E}}`; // braces: KaTeX never breaks the line inside
}
/** ax^2 + bx + c as LaTeX. */
export function stex(a, b, c) {
  const A = a === 1 ? "" : a === -1 ? "-" : m(a);
  const B = b === 0 ? "" : b > 0 ? ` + ${b === 1 ? "" : m(b)}x` : ` - ${b === -1 ? "" : m(-b)}x`;
  const C = c === 0 ? "" : c > 0 ? ` + ${m(c)}` : ` - ${m(-c)}`;
  return `{${A}x^2${B}${C}}`;
}
/** (x - p) as LaTeX: "x - 3", "x + 2", "x". */
export const xm = (p, v = "x") => (p === 0 ? v : p > 0 ? `${v} - ${m(p)}` : `${v} + ${m(-p)}`);
/** " + 3" / " - 3" / "" as LaTeX, for a term after another. */
export const plus = (e) => (e === 0 ? "" : e > 0 ? ` + ${m(e)}` : ` - ${m(-e)}`);
/** The vertex of ax^2 + bx + c. */
export const vertexOf = (a, b, c) => { const d = -b / (2 * a); return [d, a * d * d + b * d + c]; };
/** Real zeros of ax^2 + bx + c, smaller first. */
export function zerosOf(a, b, c) {
  const D = b * b - 4 * a * c;
  if (Math.abs(D) < 1e-12) return [-b / (2 * a)];
  if (D < 0) return [];
  const r = Math.sqrt(D);
  return [(-b - r) / (2 * a), (-b + r) / (2 * a)].sort((p, q) => p - q);
}
/** Standard form of a(x - d)^2 + e: [a, b, c]. */
export const expand = (a, d, e) => [a, -2 * a * d, a * d * d + e];

export const same = (x, y) => Math.abs(x - y) < 1e-9;
/** The vertex check: f is symmetric around d and lowest/highest there. */
export const isVertex = (f, d, e) => same(f(d), e) && same(f(d - 1.7), f(d + 1.7)) && f(d + 1) !== e;
/** Whole, or a half. */
export const nice = (x) => Number.isInteger(Math.round(x * 2 * 1e9) / 1e9);

/** The sign mistake: the bracket of vertex x = d read with the wrong sign. */
export const signHint = (d, v = "x") =>
  S`Achte auf das Vorzeichen: $${d > 0 ? `(${v} - ${m(d)})^2` : `(${v} + ${m(-d)})^2`}$ hat den Scheitel bei $${v} = ${m(d)}$, nicht bei $${v} = ${m(-d)}$.`;

// --- parts ---------------------------------------------------------------------
/** A number part with traps: [[value, hint], ...]. */
export function n(prompt, value, traps, o = {}) {
  const p = num(prompt, value, o);
  p.traps = traps.map(([v, note]) => ({ value: de(v).replace("−", "-"), note }));
  return p;
}
/** A choice part with traps: [[index, hint], ...]. */
export function c(prompt, choices, correct, traps, o = {}) {
  const p = ch(prompt, choices, correct, o);
  p.traps = traps.map(([i, note]) => ({ choice: i, note }));
  return p;
}

// --- checks --------------------------------------------------------------------
const near = (x, y, tol) => Math.abs(x - y) <= tol + 1e-9;

/** What is wrong with one part (texts it uses go into `tex`). */
export function partErrors(p, where, { first, needSolution = true } = {}, tex = []) {
  const errors = [];
  if (needSolution && !p.solution?.trim() && !first?.solution) errors.push(`${where}: no worked solution`);
  if (!p.traps.length) errors.push(`${where}: no typical mistake`);
  tex.push(p.prompt, p.solution ?? "", ...p.traps.map((t) => t.note), ...(p.choices ?? []));
  if (p.type === "number") {
    const k = parseNumber(p.key.value), tol = p.key.tolerance ? parseNumber(p.key.tolerance) : 0;
    if (k == null) errors.push(`${where}: key ${p.key.value} unreadable`);
    if (k != null && !Number.isInteger(k * 2)) errors.push(`${where}: key ${p.key.value} is not a nice number`);
    const seen = new Set();
    for (const t of p.traps) {
      const v = parseNumber(t.value);
      if (v == null) errors.push(`${where}: trap ${t.value} unreadable`);
      else if (near(v, k, tol)) errors.push(`${where}: trap ${t.value} would count as right`);
      if (seen.has(v)) errors.push(`${where}: trap ${t.value} twice`);
      seen.add(v);
    }
  } else {
    if (new Set(p.choices).size !== p.choices.length) errors.push(`${where}: two choices are the same`);
    if (p.correct.some((x) => !(x >= 0 && x < p.choices.length))) errors.push(`${where}: bad correct`);
    const seen = new Set();
    for (const t of p.traps) {
      if (p.correct.includes(t.choice) || !(t.choice < p.choices.length)) errors.push(`${where}: trap ${t.choice} is right or missing`);
      if (seen.has(t.choice)) errors.push(`${where}: trap ${t.choice} twice`);
      seen.add(t.choice);
    }
  }
  return errors;
}

/** Every $…$ in the texts renders with KaTeX. */
export function katexErrors(texts) {
  const errors = [];
  for (const t of texts)
    for (const mt of t.matchAll(/\$([^$]+)\$/g)) {
      try { katex.renderToString(mt[1], { throwOnError: true }); } catch (e) { errors.push(`KaTeX: ${mt[1]}: ${e.message}`); }
    }
  return errors;
}

// --- SQL -----------------------------------------------------------------------
/** A part as save_set() takes it. */
export function partPayload(p) {
  const base = { prompt: p.prompt, answer_type: p.type, points: p.points ?? 1, solution: p.solution ?? "" };
  if (p.type === "choice")
    return {
      ...base,
      choices: p.choices.map((text, i) => ({ id: `c${i + 1}`, text })),
      key: { correct: p.correct.map((i) => `c${i + 1}`), traps: p.traps.map((t) => ({ choice: `c${t.choice + 1}`, note: t.note })) },
    };
  return { ...base, choices: [], key: { ...p.key, traps: p.traps } };
}
/** A value as a jsonb literal, safe inside the script's $do$ … $do$. */
export const sqlJson = (v) => `$j$${JSON.stringify(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
