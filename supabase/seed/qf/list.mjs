#!/usr/bin/env node
// School 1: "Quadratische Funktionen: Grundlagen", one list of 15 questions for
// the first classroom test (docs/QUADRATIC.md, piece 1). Five skills, each at
// three levels, ordered easy to hard. Every wrong answer we expect is a trap
// with a hint ("Check the sign in the bracket").
//
// Keys are COMPUTED from each function, never typed, and then checked a second
// way: the vertex by symmetry, zeros by putting them in, the standard form by
// comparing values. Every formula is rendered with KaTeX. A problem stops the
// script before any SQL is printed.
//
//   node supabase/seed/qf/list.mjs --check    check and print the list as text, no SQL
//   node supabase/seed/qf/list.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres'
//
// ADDITIVE and IDEMPOTENT, on top of a loaded School 1: replaces an earlier copy
// of this list in Frau Weber's library (not handed out, so it never has answers)
// through the app's own save_set(). She can start it as a live practice or hand it out.

import katex from "katex";
import { S, num, ch, de, m } from "../exam9/lib.mjs";
import { parseNumber } from "../../../frontend/src/answers.ts";

const WEBER = "51000000-0000-0000-0000-000000000001";
const TENANT = 2;
const TITLE = "Quadratische Funktionen: Grundlagen";
const NOTE =
  "15 Aufgaben zu Parabeln, von leicht bis schwer: Scheitelpunkt, Verschieben, Scheitelpunktform, Nullstellen, Sachaufgaben. Nach jedem Check siehst du den Lösungsweg.";

/** The skills, in the order of docs/QUADRATIC.md. The skill is the question's topic. */
const SKILL = {
  vertex: "Scheitelpunkt ablesen",
  shift: "Verschieben und strecken",
  forms: "Scheitelpunktform und allgemeine Form",
  zeros: "Nullstellen",
  story: "Sachaufgaben",
};

// --- maths ---------------------------------------------------------------------
/** f(x) = a(x - d)^2 + e, as a function. */
const vf = (a, d, e) => (x) => a * (x - d) ** 2 + e;
/** The vertex form as LaTeX, in braces so a phone never breaks the line inside: a(x - d)^2 + e, with "-2", "x + 3", "+ 1" written properly. */
function vtex(a, d, e) {
  const A = a === 1 ? "" : a === -1 ? "-" : m(a);
  const br = d === 0 ? "x" : d > 0 ? `(x - ${m(d)})` : `(x + ${m(-d)})`;
  const sq = d === 0 ? "x^2" : `${br}^2`;
  const E = e === 0 ? "" : e > 0 ? ` + ${m(e)}` : ` - ${m(-e)}`;
  return `{${A}${sq}${E}}`; // braces: KaTeX never breaks the line inside
}
/** ax^2 + bx + c as LaTeX. */
function stex(a, b, c) {
  const A = a === 1 ? "" : a === -1 ? "-" : m(a);
  const B = b === 0 ? "" : b > 0 ? ` + ${b === 1 ? "" : m(b)}x` : ` - ${b === -1 ? "" : m(-b)}x`;
  const C = c === 0 ? "" : c > 0 ? ` + ${m(c)}` : ` - ${m(-c)}`;
  return `{${A}x^2${B}${C}}`;
}
/** The vertex of ax^2 + bx + c. */
const vertexOf = (a, b, c) => { const d = -b / (2 * a); return [d, a * d * d + b * d + c]; };
/** Real zeros of ax^2 + bx + c, smaller first. */
function zerosOf(a, b, c) {
  const D = b * b - 4 * a * c;
  if (D < 0) return [];
  if (D === 0) return [-b / (2 * a)];
  const r = Math.sqrt(D);
  return [(-b - r) / (2 * a), (-b + r) / (2 * a)].sort((p, q) => p - q);
}
/** Standard form of a(x - d)^2 + e: [a, b, c]. */
const expand = (a, d, e) => [a, -2 * a * d, a * d * d + e];

// --- question helpers ------------------------------------------------------------
/** A number part with traps: [[value, hint], ...]. */
function n(prompt, value, traps, o = {}) {
  const p = num(prompt, value, o);
  p.traps = traps.map(([v, note]) => ({ value: de(v).replace("−", "-"), note }));
  return p;
}
/** A choice part with traps: [[index, hint], ...]. */
function c(prompt, choices, correct, traps, o = {}) {
  const p = ch(prompt, choices, correct, o);
  p.traps = traps.map(([i, note]) => ({ choice: i, note }));
  return p;
}
/** A question: its skill, its level (1–3), its text, its parts, and checks that
 *  recompute the keys another way (each returns true when right). */
const Q = (skill, level, text, parts, checks) => ({ skill, level, text, parts, checks });

const same = (x, y) => Math.abs(x - y) < 1e-9;
/** The vertex check: f is symmetric around d and lowest/highest there. */
const isVertex = (f, d, e) => same(f(d), e) && same(f(d - 1.7), f(d + 1.7)) && f(d + 1) !== e;

// --- the questions -------------------------------------------------------------------
/** The sign mistake: the bracket of vertex x = d read with the wrong sign. */
const signHint = (d) =>
  S`Achte auf das Vorzeichen: $${d > 0 ? `(x - ${m(d)})^2` : `(x + ${m(-d)})^2`}$ hat den Scheitel bei $x = ${m(d)}$, nicht bei $x = ${m(-d)}$.`;
const Qs = [];

// Read off the vertex
{
  const [a, d, e] = [1, 2, 1], f = vf(a, d, e);
  Qs.push(Q("vertex", 1, S`Gegeben ist $f(x) = ${vtex(a, d, e)}$. Wo liegt der Scheitelpunkt $S$?`, [
    n("x-Koordinate von $S$?", d, [[-d, signHint(d)]], { solution: S`Scheitelpunktform $f(x) = (x - d)^2 + e$ mit $S(d \mid e)$: hier $S(${m(d)} \mid ${m(e)})$.` }),
    n("y-Koordinate von $S$?", e, [[-e, S`Die Zahl hinter der Klammer ist die y-Koordinate, mit ihrem Vorzeichen.`]]),
  ], [isVertex(f, d, e)]));
}
{
  const [a, d, e] = [-2, -3, -4], f = vf(a, d, e);
  Qs.push(Q("vertex", 2, S`Gegeben ist $f(x) = ${vtex(a, d, e)}$.`, [
    n("x-Koordinate des Scheitelpunkts?", d, [[-d, signHint(d)]], { solution: S`$x + 3 = x - (-3)$, also $S(-3 \mid -4)$.` }),
    n("y-Koordinate des Scheitelpunkts?", e, [[-e, S`Die Zahl hinter der Klammer ist die y-Koordinate, mit ihrem Vorzeichen.`], [a, S`Die $-2$ vor der Klammer streckt und spiegelt die Parabel; sie verschiebt sie nicht.`]]),
    c("Wie ist die Parabel geöffnet?", ["nach unten", "nach oben"], 0, [[1, S`Der Faktor vor der Klammer ist negativ ($-2$): Die Parabel ist nach unten geöffnet.`]], {
      solution: S`Der Faktor vor der Klammer ist $-2$, also negativ: nach unten geöffnet und schmaler als die Normalparabel.` }),
  ], [isVertex(f, d, e), f(d) > f(d + 1)]));
}
{
  const [a, d, e] = [-0.5, 4, 3], f = vf(a, d, e);
  Qs.push(Q("vertex", 3, S`Ein Wasserstrahl aus einem Brunnen hat die Form $h(x) = ${vtex(a, d, e)}$. Dabei ist $x$ der Abstand von der Düse und $h$ die Höhe über dem Wasser, beides in Metern.`, [
    n("In welchem Abstand von der Düse ist der Strahl am höchsten (in m)?", d, [[-d, signHint(d)]], { solution: S`Der höchste Punkt ist der Scheitelpunkt $S(${m(d)} \mid ${m(e)})$: nach unten geöffnet, weil $${m(a)} < 0$.` }),
    n("Wie hoch ist der Strahl dort (in m)?", e, [[a, S`$${m(a)}$ sagt, wie breit der Strahl ist, nicht wie hoch.`]]),
  ], [isVertex(f, d, e), f(d) > f(d + 1)]));
}

// Shift and stretch
{
  const ch1 = [S`$f(x) = (x - 3)^2$`, S`$f(x) = (x + 3)^2$`, S`$f(x) = x^2 + 3$`, S`$f(x) = x^2 - 3$`];
  Qs.push(Q("shift", 1, S`Die Normalparabel $y = x^2$ wird um 3 nach **rechts** verschoben.`, [
    c("Welcher Term gehört dazu?", ch1, 0, [
      [1, S`Nach rechts heißt **minus** in der Klammer: Bei $x = 3$ muss die Klammer 0 sein.`],
      [2, S`$+3$ hinter dem $x^2$ schiebt die Parabel nach **oben**, nicht nach rechts.`],
    ], { solution: S`Der Scheitel wandert von $(0 \mid 0)$ nach $(3 \mid 0)$. Die Klammer muss bei $x = 3$ null sein: $(x - 3)^2$.` }),
  ], [vf(1, 3, 0)(3) === 0 && vf(1, -3, 0)(3) !== 0]));
}
{
  const ch2 = [S`$(x + 2)^2 - 5$`, S`$(x - 2)^2 - 5$`, S`$(x + 2)^2 + 5$`, S`$(x - 5)^2 + 2$`];
  Qs.push(Q("shift", 2, S`Die Normalparabel wird um 2 nach **links** und um 5 nach **unten** verschoben.`, [
    c("Welcher Term gehört dazu?", ch2, 0, [
      [1, S`Nach links heißt **plus** in der Klammer: Bei $x = -2$ muss die Klammer 0 sein.`],
      [2, S`Nach unten heißt **minus** hinter der Klammer.`],
      [3, S`Die Verschiebung nach links/rechts steht in der Klammer, die nach oben/unten dahinter.`],
    ], { solution: S`Neuer Scheitel $S(-2 \mid -5)$: $f(x) = (x - (-2))^2 - 5 = (x + 2)^2 - 5$.` }),
    n("y-Koordinate des neuen Scheitelpunkts?", -5, [[5, S`Nach unten verschoben: die y-Koordinate wird negativ.`]]),
  ], [isVertex(vf(1, -2, -5), -2, -5)]));
}
{
  const ch3 = [S`$f(x) = -0{,}5x^2$`, S`$f(x) = -2x^2$`, S`$f(x) = 0{,}5x^2$`, S`$f(x) = 2x^2$`];
  Qs.push(Q("shift", 3, S`Welche Parabel ist **breiter** als die Normalparabel **und** nach **unten** geöffnet?`, [
    c("", ch3, 0, [
      [1, S`Ist $|a| > 1$, wird die Parabel **schmaler**. Breiter wird sie mit $|a| < 1$.`],
      [2, S`Breiter ja, aber $a > 0$: nach **oben** geöffnet.`],
    ], { solution: S`Nach unten geöffnet: $a < 0$. Breiter als $y = x^2$: $|a| < 1$. Nur $a = -0{,}5$ erfüllt beides; z. B. ist $f(2) = -2$ statt $-4$.` }),
  ], [Math.abs(-0.5 * 4) < 4, -0.5 < 0]));
}

// Vertex form <-> standard form
{
  const [a, d, e] = [1, 3, 2], [A, B, C] = expand(a, d, e);
  Qs.push(Q("forms", 1, S`Multipliziere $f(x) = ${vtex(a, d, e)}$ aus. Du erhältst $f(x) = x^2 + bx + c$.`, [
    n("$b$ = ?", B, [[-3, S`Das mittlere Glied der binomischen Formel ist $2 \cdot x \cdot 3 = 6x$, mit Minus.`], [6, S`Bei $(x - 3)^2$ ist das mittlere Glied negativ: $-6x$.`]], {
      solution: S`$(x - 3)^2 + 2 = x^2 - 6x + 9 + 2 = ${stex(A, B, C)}$` }),
    n("$c$ = ?", C, [[-7, S`$(x - 3)^2$ ist **nicht** $x^2 - 9$: binomische Formel, $(x - 3)^2 = x^2 - 6x + 9$.`], [2, S`Das $+9$ aus der Klammer kommt noch dazu: $9 + 2 = 11$.`]]),
  ], [[0, 1, -2, 5.5].every((x) => same(vf(a, d, e)(x), A * x * x + B * x + C))]));
}
{
  const [A, B, C] = [1, -6, 5], [d, e] = vertexOf(A, B, C);
  Qs.push(Q("forms", 2, S`Bringe $f(x) = ${stex(A, B, C)}$ auf Scheitelpunktform. Wo liegt der Scheitelpunkt?`, [
    n("x-Koordinate?", d, [[-d, signHint(d)], [6, S`Ergänze quadratisch mit der **Hälfte** von 6: $(x - 3)^2$.`]], {
      solution: S`$x^2 - 6x + 5 = x^2 - 6x + 9 - 9 + 5 = (x - 3)^2 - 4$, also $S(3 \mid -4)$.` }),
    n("y-Koordinate?", e, [[C, S`Das $+5$ ist nur der Schnittpunkt mit der y-Achse. Der Scheitel liegt bei $f(3)$.`], [4, S`$-9 + 5 = -4$: Achte auf das Vorzeichen.`]]),
  ], [isVertex((x) => A * x * x + B * x + C, d, e)]));
}
{
  const [A, B, C] = [2, 8, 3], [d, e] = vertexOf(A, B, C);
  Qs.push(Q("forms", 3, S`Bringe $f(x) = ${stex(A, B, C)}$ auf Scheitelpunktform. Klammere zuerst die 2 aus.`, [
    n("x-Koordinate des Scheitelpunkts?", d, [[-d, signHint(d)], [-4, S`Erst die 2 ausklammern: $2(x^2 + 4x)$. Die Hälfte von **4** ist 2.`]], {
      solution: S`$2(x^2 + 4x) + 3 = 2(x^2 + 4x + 4) - 8 + 3 = 2(x + 2)^2 - 5$, also $S(-2 \mid -5)$.` }),
    n("y-Koordinate des Scheitelpunkts?", e, [[-1, S`Die ergänzte 4 steht in der Klammer, die mit 2 malgenommen wird: Abziehen musst du $2 \cdot 4 = 8$, nicht 4.`]]),
  ], [isVertex((x) => A * x * x + B * x + C, d, e)]));
}

// Zeros
{
  const [z1, z2] = [-4, 2], f = (x) => (x - z2) * (x - z1);
  Qs.push(Q("zeros", 1, S`Gegeben ist $f(x) = {(x - 2)(x + 4)}$. Wo schneidet die Parabel die x-Achse?`, [
    n("Kleinere Nullstelle?", z1, [[4, S`$x + 4 = 0$ bei $x = -4$: Das Vorzeichen dreht sich um.`]], {
      solution: S`Ein Produkt ist 0, wenn ein Faktor 0 ist: $x - 2 = 0$ oder $x + 4 = 0$, also $x = 2$ oder $x = -4$.` }),
    n("Größere Nullstelle?", z2, [[-2, S`$x - 2 = 0$ bei $x = 2$: Das Vorzeichen dreht sich um.`]]),
  ], [f(z1) === 0, f(z2) === 0, z1 < z2]));
}
{
  const [a, d, e] = [1, 1, -9], f = vf(a, d, e), [z1, z2] = zerosOf(...expand(a, d, e));
  Qs.push(Q("zeros", 2, S`Bestimme die Nullstellen von $f(x) = ${vtex(a, d, e)}$.`, [
    n("Kleinere Nullstelle?", z1, [[-4, S`$x - 1 = -3$ gibt $x = -3 + 1 = -2$.`]], {
      solution: S`$(x - 1)^2 - 9 = 0 \Rightarrow (x - 1)^2 = 9 \Rightarrow x - 1 = 3$ oder $x - 1 = -3$, also $x = 4$ oder $x = -2$.` }),
    n("Größere Nullstelle?", z2, [[10, S`Nicht die Wurzel vergessen: $(x - 1)^2 = 9$ heißt $x - 1 = \pm 3$.`], [2, S`$x - 1 = 3$ gibt $x = 3 + 1 = 4$.`]]),
  ], [same(f(z1), 0), same(f(z2), 0), z1 === -2 && z2 === 4]));
}
{
  const [a, d, e] = [-1, -1, -2];
  Qs.push(Q("zeros", 3, S`Wie viele Nullstellen hat $f(x) = ${vtex(a, d, e)}$?`, [
    c("", ["keine", "eine", "zwei"], 0, [
      [2, S`Der Scheitel $S(-1 \mid -2)$ liegt **unter** der x-Achse und die Parabel ist nach **unten** geöffnet: Sie kommt nie hoch bis zur x-Achse.`],
      [1, S`Genau eine Nullstelle gibt es nur, wenn der Scheitel **auf** der x-Achse liegt.`],
    ], { solution: S`Scheitel $S(-1 \mid -2)$, also unter der x-Achse. Nach unten geöffnet ($a = -1$): Alle Werte sind höchstens $-2$, die Parabel erreicht die x-Achse nie.` }),
  ], [zerosOf(...expand(a, d, e)).length === 0]));
}

// Word problems
{
  const [a, d, e] = [-5, 1, 6], f = vf(a, d, e);
  Qs.push(Q("story", 1, S`Ein Ball wird hochgeworfen. Seine Höhe nach $t$ Sekunden ist $h(t) = ${vtex(a, d, e).replace(/x/g, "t")}$ (in Metern).`, [
    n("Nach wie vielen Sekunden ist der Ball am höchsten?", d, [[-d, S`Achte auf das Vorzeichen: $(t - 1)^2$ hat den Scheitel bei $t = 1$. Eine negative Zeit gibt es hier nicht.`]], { solution: S`Der höchste Punkt ist der Scheitel $S(1 \mid 6)$: nach 1 Sekunde, 6 m hoch.` }),
    n("Wie hoch fliegt er höchstens (in m)?", e, [[-5, S`$-5$ sagt nur, wie schnell der Ball wieder fällt.`]]),
  ], [isVertex(f, d, e), f(d) > f(d + 0.5)]));
}
{
  const [a, d, e] = [-0.1, 10, 10], f = vf(a, d, e), [z1, z2] = zerosOf(...expand(a, d, e)), at = 5, h5 = f(at);
  Qs.push(Q("story", 2, S`Ein Brückenbogen hat die Form $h(x) = ${vtex(a, d, e)}$ ($x$ und $h$ in Metern). Er beginnt bei $x = 0$ auf der Straße.`, [
    n("Wie hoch ist der Bogen bei $x = 5$ (in m)?", h5, [[12.5, S`Erst die Klammer, dann malnehmen: $(5 - 10)^2 = 25$ und $-0{,}1 \cdot 25 = -2{,}5$.`]], {
      solution: S`$h(5) = -0{,}1 \cdot (5 - 10)^2 + 10 = -0{,}1 \cdot 25 + 10 = 7{,}5$` }),
    n("Wie weit ist der Bogen unten gespannt (in m)?", z2 - z1, [[10, S`10 m ist die Mitte des Bogens. Er reicht von $x = 0$ bis $x = 20$.`]], {
      solution: S`$h(x) = 0 \Rightarrow (x - 10)^2 = 100 \Rightarrow x = 0$ oder $x = 20$: 20 m.` }),
  ], [same(h5, 7.5), same(f(z1), 0) && same(f(z2), 0), same(z1, 0)]));
}
{
  // a gate 6 m wide and 4.5 m high, origin in the middle on the ground
  const [w, h] = [6, 4.5], A = -h / (w / 2) ** 2;
  Qs.push(Q("story", 3, S`Ein Tor hat die Form einer Parabel. Es ist unten 6 m breit und 4,5 m hoch. Der Ursprung liegt am Boden in der Mitte, also gilt $f(x) = {ax^2 + 4{,}5}$.`, [
    n("$a$ = ?", A, [
      [0.5, S`Das Tor ist nach unten geöffnet: $a$ muss negativ sein.`],
      [-1.5, S`$x$ ist quadriert: $a \cdot 3^2 = 9a$, nicht $3a$.`],
      [-0.125, S`Die Nullstellen liegen bei $x = -3$ und $x = 3$ (die Hälfte der Breite), nicht bei 6.`],
    ], { points: 2, solution: S`Unten bei $x = 3$ ist die Höhe 0: $a \cdot 3^2 + 4{,}5 = 0 \Rightarrow 9a = -4{,}5 \Rightarrow a = -0{,}5$.` }),
  ], [same(A * 3 * 3 + h, 0), same(A * 9 + h, 0) && same((A * (-3) ** 2) + h, 0)]));
}

// --- check ----------------------------------------------------------------------------
const errors = [];
const tex = [];
const near = (x, y, tol) => Math.abs(x - y) <= tol + 1e-9;
Qs.forEach((q, qi) => {
  const at = `Q${qi + 1} (${q.skill} ${q.level})`;
  if (!SKILL[q.skill]) errors.push(`${at}: unknown skill`);
  if (![1, 2, 3].includes(q.level)) errors.push(`${at}: level must be 1, 2 or 3`);
  q.checks.forEach((ok, i) => { if (ok !== true) errors.push(`${at}: check ${i + 1} failed: a key is wrong`); });
  tex.push(q.text);
  q.parts.forEach((p, i) => {
    const where = `${at}${"abcdefgh"[i]}`;
    if (!p.solution?.trim() && !(i > 0 && q.parts[0].solution)) errors.push(`${where}: no worked solution`);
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
      for (const t of p.traps) if (p.correct.includes(t.choice) || !(t.choice < p.choices.length)) errors.push(`${where}: trap ${t.choice} is right or missing`);
    }
  });
});
const levels = Object.keys(SKILL).map((s) => Qs.filter((q) => q.skill === s).map((q) => q.level).sort().join(""));
if (levels.some((l) => l !== "123")) errors.push(`each skill needs levels 1, 2, 3 once: ${levels}`);
// every $…$ renders
for (const t of tex)
  for (const mt of t.matchAll(/\$([^$]+)\$/g)) {
    try { katex.renderToString(mt[1], { throwOnError: true }); } catch (e) { errors.push(`KaTeX: ${mt[1]}: ${e.message}`); }
  }
if (errors.length) {
  process.stderr.write(errors.join("\n") + `\n${errors.length} problem(s)\n`);
  process.exit(1);
}

// easy to hard: every skill at level 1, then 2, then 3
const ordered = [1, 2, 3].flatMap((lv) => Object.keys(SKILL).flatMap((s) => Qs.filter((q) => q.skill === s && q.level === lv)));

if (process.argv.includes("--check")) {
  // the list as plain text, for a teacher to check by hand
  const show = (p) => (p.type === "number" ? p.key.value : p.correct.map((i) => p.choices[i]).join(" / "));
  ordered.forEach((q, i) => {
    console.log(`\n${i + 1}. [${SKILL[q.skill]}, Stufe ${q.level}] ${q.text}`);
    q.parts.forEach((p, j) => {
      console.log(`   ${"abcdefgh"[j]}) ${p.prompt || "(Auswahl)"}  →  ${show(p)}`);
      if (p.choices) p.choices.forEach((x, k) => console.log(`        ${p.correct.includes(k) ? "✓" : " "} ${x}`));
      for (const t of p.traps) console.log(`        Falle ${t.value ?? p.choices[t.choice]}: ${t.note}`);
    });
  });
  const parts = Qs.reduce((s, q) => s + q.parts.length, 0);
  console.log(`\n${Qs.length} questions, ${parts} parts, ${Qs.reduce((s, q) => s + q.checks.length, 0)} key checks and ${tex.length} texts passed.`);
  process.exit(0);
}

// --- SQL ------------------------------------------------------------------------------
function partPayload(p) {
  const base = { prompt: p.prompt, answer_type: p.type, points: p.points ?? 1, solution: p.solution ?? "" };
  if (p.type === "choice")
    return {
      ...base,
      choices: p.choices.map((text, i) => ({ id: `c${i + 1}`, text })),
      key: { correct: p.correct.map((i) => `c${i + 1}`), traps: p.traps.map((t) => ({ choice: `c${t.choice + 1}`, note: t.note })) },
    };
  return { ...base, choices: [], key: { ...p.key, traps: p.traps } };
}
const payload = {
  tenant_id: TENANT, title: TITLE, subject: "Mathe", folder: "Quadratische Funktionen", description: NOTE,
  tags: ["Quadratische Funktionen", "Klasse 9", "Parabeln"],
  questions: ordered.map((q) => ({ text: q.text, topic: SKILL[q.skill], parts: q.parts.map(partPayload) })),
};
const json = (v) => `$j$${JSON.stringify(v).replaceAll("$", "\\u0024")}$j$::jsonb`;
console.log(`-- School 1: ${TITLE}, generated by supabase/seed/qf/list.mjs
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
select set_config('request.jwt.claims', '{"sub":"${WEBER}","role":"authenticated"}', true) \\g /dev/null
do $do$
declare
    old bigint[] := array(select id from public.question_set
                          where tenant_id = ${TENANT} and owner_id = '${WEBER}' and title = '${TITLE}');
begin
    if not exists (select 1 from auth.users where id = '${WEBER}') then
        raise exception 'Frau Weber not found: load School 1 first';
    end if;
    delete from public.task where set_id = any(old);
    delete from public.question where id in (select question_id from public.question_set_item where set_id = any(old));
    delete from public.question_set where id = any(old);
    perform public.save_set(${json(payload)});
end
$do$;
select count(*) as questions from public.question_set_item i join public.question_set s on s.id = i.set_id
where s.owner_id = '${WEBER}' and s.title = '${TITLE}';
commit;`);
