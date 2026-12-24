#!/usr/bin/env node
// School 1: "Quadratische Funktionen: Üben mit neuen Zahlen", 30 questions with
// changing numbers (docs/QUADRATIC.md piece 3, docs/VARIANTS.md option C).
// Five skills × three levels × two templates. Each template makes 30 variants:
// its own numbers in the text, the key, the typical mistakes (traps) and the
// worked solution. Practice (Explore) shows one variant per run and "New
// numbers" the next; live practice and hand-outs use variant 1 (migration 0041).
//
// Fair numbers: a template's numbers come from a small range of cases of the
// same kind (same signs, same number of zeros, nice results). Numbers where a
// typical mistake would give the right answer, or two mistakes the same one, are
// left out, so every variant has the same traps.
//
// Every variant is checked: the keys are worked out and then checked another way,
// keys are whole or halves, no trap counts as right, no two choices are the
// same, every formula renders. A problem stops the script before any SQL.
//
//   node supabase/seed/qf/templates.mjs --check    check, print variant 1 of each and all keys
//   node supabase/seed/qf/templates.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres'
//
// Needs migration 0041. ADDITIVE and IDEMPOTENT, on top of a loaded School 1: replaces
// an earlier copy in Frau Weber's library (private, not handed out) through save_set().

import { S, de, m, vf, vtex, stex, xm, plus, vertexOf, zerosOf, expand, same, isVertex, nice, signHint, n, c, partErrors, katexErrors, partPayload, sqlJson as json } from "./lib.mjs";
import { parseNumber } from "../../../frontend/src/answers.ts";

const WEBER = "51000000-0000-0000-0000-000000000001";
const TENANT = 2;
const TITLE = "Quadratische Funktionen: Üben mit neuen Zahlen";
const NOTE =
  "30 Aufgaben zu Parabeln, von leicht bis schwer. Jede Aufgabe gibt es mit 30 verschiedenen Zahlen: Mit „Neue Zahlen“ übst du dieselbe Aufgabe noch einmal, anders.";
const VARIANTS = 30;

const SKILL = {
  vertex: "Scheitelpunkt ablesen",
  shift: "Verschieben und strecken",
  forms: "Scheitelpunktform und allgemeine Form",
  zeros: "Nullstellen",
  story: "Sachaufgaben",
};

// --- numbers -----------------------------------------------------------------------
const range = (a, b, step = 1) => { const r = []; for (let x = a; x <= b + 1e-9; x += step) r.push(Math.round(x * 1e6) / 1e6); return r; };
const nz = (a, b) => range(a, b).filter((x) => x !== 0);
/** Every combination: grid({a: [1, 2], b: [3]}) -> [{a: 1, b: 3}, {a: 2, b: 3}]. */
function grid(axes) {
  return Object.entries(axes).reduce((all, [k, vs]) => all.flatMap((o) => vs.map((v) => ({ ...o, [k]: v }))), [{}]);
}
/** A small seeded generator (mulberry32), so every run makes the same variants. */
function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);
function shuffled(a, rnd) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

/** A choice part from [{text, right} or {text, trap}], in a fixed mixed order, so
 *  the right one is not always first where the order is kept (live practice). */
function mixed(prompt, items, rnd, o = {}) {
  const order = shuffled(items, rnd);
  return c(prompt, order.map((x) => x.text), order.findIndex((x) => x.right),
    order.flatMap((x, i) => (x.trap ? [[i, x.trap]] : [])), o);
}
const par = (x) => (x < 0 ? `(${m(x)})` : m(x));
const pt = (x, y) => S`$S(${m(x)} \mid ${m(y)})$`;
const swapHint = S`Die Zahl in der Klammer gehört zur x-Koordinate, die hinter der Klammer zur y-Koordinate.`;
const yHint = S`Die Zahl hinter der Klammer ist die y-Koordinate, mit ihrem Vorzeichen.`;

// --- the templates ----------------------------------------------------------------------
/** A template: skill, level, an id, every allowed set of numbers, and make(p, rnd)
 *  -> { text, parts, checks }. o.group: picks evenly from these groups. */
const T = [];
const tpl = (skill, level, id, params, make, o = {}) => T.push({ skill, level, id, params, make, ...o });

// Read off the vertex ------------------------------------------------------------------
tpl("vertex", 1, "va", grid({ d: range(1, 6), e: range(1, 6) }).filter((p) => p.d !== p.e), ({ d, e }) => ({
  text: S`Gegeben ist $f(x) = ${vtex(1, d, e)}$. Wo liegt der Scheitelpunkt $S$?`,
  parts: [
    n("x-Koordinate von $S$?", d, [[-d, signHint(d)], [e, swapHint]], { solution: S`Scheitelpunktform $f(x) = (x - d)^2 + e$ mit $S(d \mid e)$: hier ${pt(d, e)}.` }),
    n("y-Koordinate von $S$?", e, [[-e, yHint], [d, swapHint]]),
  ],
  checks: [isVertex(vf(1, d, e), d, e)],
}));
tpl("vertex", 1, "vb", grid({ d: range(1, 6), e: range(1, 6) }).filter((p) => p.d !== p.e), ({ d, e }) => ({
  text: S`Gegeben ist $f(x) = ${vtex(1, -d, -e)}$. Wo liegt der Scheitelpunkt $S$?`,
  parts: [
    n("x-Koordinate von $S$?", -d, [[d, signHint(-d)], [-e, swapHint]], {
      solution: S`$x + ${m(d)} = x - (${m(-d)})$ und $- ${m(e)} = + (${m(-e)})$, also ${pt(-d, -e)}.` }),
    n("y-Koordinate von $S$?", -e, [[e, yHint], [-d, swapHint]]),
  ],
  checks: [isVertex(vf(1, -d, -e), -d, -e)],
}));
tpl("vertex", 2, "vc", grid({ a: [-3, -2, 2, 3], d: nz(-5, 5), e: nz(-5, 5) }).filter((p) => Math.abs(p.d) !== Math.abs(p.e)), ({ a, d, e }, rnd) => ({
  text: S`Gegeben ist $f(x) = ${vtex(a, d, e)}$.`,
  parts: [
    n("x-Koordinate des Scheitelpunkts?", d, [[-d, signHint(d)]], { solution: S`Scheitelpunktform $f(x) = a(x - d)^2 + e$ mit $S(d \mid e)$: hier ${pt(d, e)}.` }),
    n("y-Koordinate des Scheitelpunkts?", e, [[-e, yHint], [a, S`Die $${m(a)}$ vor der Klammer streckt die Parabel${a < 0 ? " und spiegelt sie" : ""}; sie verschiebt sie nicht.`]]),
    mixed("Wie ist die Parabel geöffnet?", [
      { text: a < 0 ? "nach unten" : "nach oben", right: true },
      { text: a < 0 ? "nach oben" : "nach unten", trap: S`Der Faktor vor der Klammer ist $${m(a)}$, also ${a < 0 ? "negativ: nach unten" : "positiv: nach oben"} geöffnet.` },
    ], rnd, { solution: S`Der Faktor vor der Klammer ist $${m(a)}$: ${a < 0 ? "negativ, also nach unten" : "positiv, also nach oben"} geöffnet, und schmaler als die Normalparabel.` }),
  ],
  checks: [isVertex(vf(a, d, e), d, e), (vf(a, d, e)(d + 1) > e) === a > 0],
}));
tpl("vertex", 2, "vd", grid({ d: nz(-6, 6), e: nz(-6, 6) }).filter((p) => Math.abs(p.d) !== Math.abs(p.e)), ({ d, e }, rnd) => ({
  text: S`Welcher Punkt ist der Scheitelpunkt von $f(x) = ${vtex(1, d, e)}$?`,
  parts: [
    mixed("", [
      { text: pt(d, e), right: true },
      { text: pt(-d, e), trap: signHint(d) },
      { text: pt(e, d), trap: swapHint },
      { text: pt(d, -e), trap: yHint },
    ], rnd, { solution: S`Scheitelpunktform $f(x) = (x - d)^2 + e$ mit $S(d \mid e)$: hier ${pt(d, e)}.` }),
  ],
  checks: [isVertex(vf(1, d, e), d, e)],
}));
tpl("vertex", 3, "ve", grid({ a: [-2, -0.5, 0.5, 2], d: nz(-6, 6), e: nz(-6, 6) }), ({ a, d, e }, rnd) => {
  const low = a > 0;
  return {
    text: S`Gegeben ist $f(x) = ${vtex(a, d, e)}$.`,
    parts: [
      mixed("Hat $f$ einen kleinsten oder einen größten Funktionswert?", [
        { text: low ? "einen kleinsten" : "einen größten", right: true },
        { text: low ? "einen größten" : "einen kleinsten", trap: S`$a = ${m(a)}$ ist ${low ? "positiv: Die Parabel ist nach oben geöffnet, der Scheitel ist der tiefste Punkt" : "negativ: Die Parabel ist nach unten geöffnet, der Scheitel ist der höchste Punkt"}.` },
      ], rnd, { solution: S`$a = ${m(a)} ${low ? ">" : "<"} 0$: nach ${low ? "oben" : "unten"} geöffnet. Der Scheitel ${pt(d, e)} ist der ${low ? "tiefste" : "höchste"} Punkt, also ist $${m(e)}$ der ${low ? "kleinste" : "größte"} Funktionswert, bei $x = ${m(d)}$.` }),
      n("Welcher Wert ist es?", e, [[-e, yHint], [a, S`$${m(a)}$ sagt, wie breit die Parabel ist und wie sie geöffnet ist, nicht wie hoch der Scheitel liegt.`], [d, S`Gesucht ist der Funktionswert, also die y-Koordinate des Scheitels, nicht die Stelle.`]]),
      n("An welcher Stelle $x$?", d, [[-d, signHint(d)]]),
    ],
    checks: [isVertex(vf(a, d, e), d, e), (vf(a, d, e)(d + 1) > e) === low],
  };
});
tpl("vertex", 3, "vf", grid({ p: nz(-7, 7), q: nz(-7, 7) }).filter(({ p, q }) => p < q && (p + q) % 2 === 0 && p !== -q), ({ p, q }) => {
  const d = (p + q) / 2, f = (x) => (x - p) * (x - q), e = f(d);
  return {
    text: S`Gegeben ist $f(x) = {(${xm(p)})(${xm(q)})}$. Wo liegt der Scheitelpunkt?`,
    parts: [
      n("x-Koordinate des Scheitelpunkts?", d, [[p + q, S`Der Scheitel liegt in der Mitte zwischen den Nullstellen: $\frac{${m(p)} + ${m(q)}}{2}$.`], [-d, S`Die Nullstellen sind $${m(p)}$ und $${m(q)}$: $x ${p < 0 ? "+" : "-"} ${m(Math.abs(p))} = 0$ bei $x = ${m(p)}$. Das Vorzeichen dreht sich um.`]], {
        solution: S`Nullstellen $x = ${m(p)}$ und $x = ${m(q)}$. Der Scheitel liegt genau in der Mitte: $x = \frac{${m(p)} + ${m(q)}}{2} = ${m(d)}$. Dann $f(${m(d)}) = (${m(d)} ${plus(-p)})(${m(d)} ${plus(-q)}) = ${par(d - p)} \cdot ${par(d - q)} = ${m(e)}$, also ${pt(d, e)}.` }),
      n("y-Koordinate des Scheitelpunkts?", e, [[p * q, S`$${m(p * q)}$ ist $f(0)$, der Schnittpunkt mit der y-Achse. Setze $x = ${m(d)}$ ein.`], [-e, S`Die Parabel ist nach oben geöffnet und hat zwei Nullstellen: Der Scheitel liegt unter der x-Achse.`]]),
    ],
    checks: [isVertex(f, d, e), same(vertexOf(1, -(p + q), p * q)[1], e)],
  };
});

// Shift and stretch --------------------------------------------------------------------
/** What a shifted normal parabola does, for the hints. */
const TERM = {
  rechts: (k) => ({ tex: S`$f(x) = (x - ${k})^2$`, does: S`$(x - ${k})^2$ verschiebt nach rechts: Die Klammer ist bei $x = ${k}$ null.` }),
  links: (k) => ({ tex: S`$f(x) = (x + ${k})^2$`, does: S`$(x + ${k})^2$ verschiebt nach links: Die Klammer ist bei $x = -${k}$ null.` }),
  oben: (k) => ({ tex: S`$f(x) = x^2 + ${k}$`, does: S`$+${k}$ hinter dem $x^2$ verschiebt nach oben.` }),
  unten: (k) => ({ tex: S`$f(x) = x^2 - ${k}$`, does: S`$-${k}$ hinter dem $x^2$ verschiebt nach unten.` }),
};
tpl("shift", 1, "sa", grid({ dir: ["rechts", "links", "oben", "unten"], k: range(1, 8) }), ({ dir, k }, rnd) => ({
  text: S`Die Normalparabel $y = x^2$ wird um ${k} nach ${dir} verschoben. Welcher Term gehört dazu?`,
  parts: [
    mixed("", Object.keys(TERM).map((d) => (d === dir ? { text: TERM[d](k).tex, right: true } : { text: TERM[d](k).tex, trap: TERM[d](k).does })), rnd, {
      solution: S`${TERM[dir](k).does} Also ${TERM[dir](k).tex}.` }),
  ],
  checks: [true],
}));
tpl("shift", 1, "sb", grid({ d: range(1, 6), e: range(1, 6) }).filter((p) => p.d !== p.e), ({ d, e }) => ({
  text: S`Die Normalparabel $y = x^2$ wird um ${d} nach rechts und um ${e} nach oben verschoben. Wo liegt jetzt ihr Scheitelpunkt?`,
  parts: [
    n("x-Koordinate?", d, [[e, S`Nach rechts verändert die x-Koordinate, nach oben die y-Koordinate.`], [-d, S`Nach rechts heißt: Die x-Koordinate wird größer.`]], {
      solution: S`Der Scheitel der Normalparabel ist $(0 \mid 0)$. Um ${d} nach rechts: $x = ${d}$, um ${e} nach oben: $y = ${e}$, also ${pt(d, e)}. Der Term ist $f(x) = ${vtex(1, d, e)}$.` }),
    n("y-Koordinate?", e, [[d, S`Nach rechts verändert die x-Koordinate, nach oben die y-Koordinate.`], [-e, S`Nach oben heißt: Die y-Koordinate wird größer.`]]),
  ],
  checks: [isVertex(vf(1, d, e), d, e)],
}));
tpl("shift", 2, "sc", grid({ h: [1, -1], v: [1, -1], a: range(1, 5), b: range(1, 5) }).filter((p) => p.a !== p.b), ({ h, v, a, b }, rnd) => {
  const d = h * a, e = v * b;
  const t = (dd, ee) => S`$f(x) = ${vtex(1, dd, ee)}$`;
  return {
    text: S`Die Normalparabel wird um ${a} nach ${h > 0 ? "rechts" : "links"} und um ${b} nach ${v > 0 ? "oben" : "unten"} verschoben.`,
    parts: [
      mixed("Welcher Term gehört dazu?", [
        { text: t(d, e), right: true },
        { text: t(-d, e), trap: S`Nach ${h > 0 ? "rechts heißt minus" : "links heißt plus"} in der Klammer: Bei $x = ${m(d)}$ muss die Klammer 0 sein.` },
        { text: t(d, -e), trap: S`Nach ${v > 0 ? "oben heißt plus" : "unten heißt minus"} hinter der Klammer.` },
        { text: t(h * b, v * a), trap: S`Die Verschiebung nach links/rechts steht in der Klammer, die nach oben/unten dahinter.` },
      ], rnd, { solution: S`Neuer Scheitel ${pt(d, e)}: Die Klammer ist bei $x = ${m(d)}$ null, dahinter steht $${v > 0 ? "+" : "-"}${b}$. Also $f(x) = ${vtex(1, d, e)}$.` }),
      n("y-Koordinate des neuen Scheitelpunkts?", e, [[-e, S`Nach ${v > 0 ? "oben" : "unten"} verschoben: Die y-Koordinate wird ${v > 0 ? "positiv" : "negativ"}.`]]),
    ],
    checks: [isVertex(vf(1, d, e), d, e)],
  };
}, { group: (p) => `${p.h}${p.v}` });
tpl("shift", 2, "sd", grid({ d: nz(-4, 4), e: nz(-4, 4), k: range(1, 4), j: range(1, 4) }).filter((p) => p.d + p.k !== 0 && p.e - p.j !== 0), ({ d, e, k, j }) => ({
  text: S`Die Parabel $f(x) = ${vtex(1, d, e)}$ wird um ${k} nach rechts und um ${j} nach unten verschoben. Das ergibt die Parabel $g$. Wo liegt ihr Scheitelpunkt?`,
  parts: [
    n("x-Koordinate?", d + k, [[d - k, S`Nach rechts wird die x-Koordinate größer: $${m(d)} + ${k}$.`], [-(d + k), signHint(d + k)]], {
      solution: S`$f$ hat den Scheitel ${pt(d, e)}. Nach rechts: $x = ${m(d)} + ${k} = ${m(d + k)}$, nach unten: $y = ${m(e)} - ${j} = ${m(e - j)}$. Also ${pt(d + k, e - j)} und $g(x) = ${vtex(1, d + k, e - j)}$.` }),
    n("y-Koordinate?", e - j, [[e + j, S`Nach unten wird die y-Koordinate kleiner: $${m(e)} - ${j}$.`]]),
  ],
  checks: [isVertex((x) => vf(1, d, e)(x - k) - j, d + k, e - j)],
}));
tpl("shift", 3, "se", grid({ wide: [true, false], down: [true, false], w: [0.25, 0.5, 0.75], s: [2, 3, 4, 5] }), ({ wide, down, w, s }, rnd) => {
  const a = (wide ? w : s) * (down ? -1 : 1);
  const term = (x) => S`$f(x) = ${m(x)}x^2$`;
  const why = (x) => S`$a = ${m(x)}$: ${Math.abs(x) < 1 ? "breiter" : "schmaler"} ($|a| ${Math.abs(x) < 1 ? "<" : ">"} 1$) und nach ${x < 0 ? "unten" : "oben"} geöffnet ($a ${x < 0 ? "<" : ">"} 0$).`;
  return {
    text: S`Welche Parabel ist ${wide ? "breiter" : "schmaler"} als die Normalparabel und nach ${down ? "unten" : "oben"} geöffnet?`,
    parts: [
      mixed("", [w, -w, s, -s].map((x) => (x === a ? { text: term(x), right: true } : { text: term(x), trap: why(x) })), rnd, {
        solution: S`Nach ${down ? "unten" : "oben"} geöffnet: $a ${down ? "<" : ">"} 0$. ${wide ? "Breiter" : "Schmaler"} als $y = x^2$: $|a| ${wide ? "<" : ">"} 1$. Nur $a = ${m(a)}$ erfüllt beides; z. B. ist $f(2) = ${m(a * 4)}$ statt $4$.` }),
    ],
    checks: [(Math.abs(a) < 1) === wide && (a < 0) === down],
  };
}, { group: (p) => `${p.wide}${p.down}` });
tpl("shift", 3, "sf", grid({ a: [2, 3], d: range(1, 4), e: nz(-5, 5), t: [-2, -1, 1, 2] }).filter((p) => p.d + p.t !== 0), ({ a, d, e, t }) => {
  const x0 = d + t, g = vf(a, d, e), v = g(x0);
  return {
    text: S`Die Normalparabel wird mit dem Faktor ${a} gestreckt und dann um ${d} nach rechts und um ${Math.abs(e)} nach ${e > 0 ? "oben" : "unten"} verschoben. Das ergibt die Parabel $g$.`,
    parts: [
      n(S`Berechne $g(${m(x0)})$.`, v, [
        [(x0 - d) ** 2 + e, S`Der Streckfaktor ${a} fehlt: $g(x) = ${vtex(a, d, e)}$.`],
        [a * (x0 + d) ** 2 + e, S`Nach rechts heißt minus in der Klammer: $(x - ${d})^2$.`],
        [(a * (x0 - d)) ** 2 + e, S`Nur die Klammer wird quadriert, dann mal ${a}: $${a} \cdot (${m(x0)} - ${d})^2$.`],
      ], { solution: S`$g(x) = ${vtex(a, d, e)}$, also $g(${m(x0)}) = ${a} \cdot (${m(x0)} - ${d})^2 ${plus(e)} = ${a} \cdot ${m(t * t)} ${plus(e)} = ${m(v)}$.` }),
    ],
    checks: [same(v, a * t * t + e), same(g(d), e)],
  };
});

// Vertex form <-> standard form ----------------------------------------------------------
tpl("forms", 1, "fa", grid({ d: range(1, 6), e: nz(-6, 6) }), ({ d, e }) => {
  const [A, B, C] = expand(1, d, e);
  return {
    text: S`Multipliziere $f(x) = ${vtex(1, d, e)}$ aus. Du erhältst $f(x) = x^2 + bx + c$.`,
    parts: [
      n("$b$ = ?", B, [[-d, S`Das mittlere Glied der binomischen Formel ist $2 \cdot x \cdot ${d} = ${2 * d}x$, mit Minus.`], [2 * d, S`Bei $(x - ${d})^2$ ist das mittlere Glied negativ: $-${2 * d}x$.`]], {
        solution: S`$(x - ${d})^2 ${plus(e)} = x^2 - ${2 * d}x + ${d * d} ${plus(e)} = ${stex(A, B, C)}$` }),
      n("$c$ = ?", C, [[e - d * d, S`$(x - ${d})^2$ ist nicht $x^2 - ${d * d}$: binomische Formel, $(x - ${d})^2 = x^2 - ${2 * d}x + ${d * d}$.`], [e, S`Das $+${d * d}$ aus der Klammer kommt noch dazu: $${d * d} ${plus(e)} = ${m(C)}$.`]]),
    ],
    checks: [[0, 1, -2, 5.5].every((x) => same(vf(1, d, e)(x), A * x * x + B * x + C))],
  };
});
tpl("forms", 1, "fb", grid({ d: range(1, 6), e: nz(-6, 6) }), ({ d, e }) => {
  const [A, B, C] = expand(1, -d, e);
  return {
    text: S`Multipliziere $f(x) = ${vtex(1, -d, e)}$ aus. Du erhältst $f(x) = x^2 + bx + c$.`,
    parts: [
      n("$b$ = ?", B, [[d, S`Das mittlere Glied der binomischen Formel ist $2 \cdot x \cdot ${d} = ${2 * d}x$.`], [-2 * d, S`Bei $(x + ${d})^2$ ist das mittlere Glied positiv: $+${2 * d}x$.`]], {
        solution: S`$(x + ${d})^2 ${plus(e)} = x^2 + ${2 * d}x + ${d * d} ${plus(e)} = ${stex(A, B, C)}$` }),
      n("$c$ = ?", C, [[e - d * d, S`Das Quadrat ist positiv: $(+${d})^2 = +${d * d}$, nicht $-${d * d}$.`], [e, S`Das $+${d * d}$ aus der Klammer kommt noch dazu: $${d * d} ${plus(e)} = ${m(C)}$.`]]),
    ],
    checks: [[0, 1, -2, 5.5].every((x) => same(vf(1, -d, e)(x), A * x * x + B * x + C))],
  };
});
tpl("forms", 2, "fc", grid({ d: nz(-5, 5), e: nz(-6, 6) }), ({ d, e }) => {
  const [, B, C] = expand(1, d, e);
  return {
    text: S`Bringe $f(x) = ${stex(1, B, C)}$ auf Scheitelpunktform. Wo liegt der Scheitelpunkt?`,
    parts: [
      n("x-Koordinate?", d, [[-d, signHint(d)], [-B, S`Ergänze quadratisch mit der Hälfte von $${m(Math.abs(B))}$: $(${xm(d)})^2$.`]], {
        solution: S`$${stex(1, B, C)} = x^2 ${B < 0 ? "-" : "+"} ${m(Math.abs(B))}x + ${d * d} - ${d * d} ${plus(C)} = ${vtex(1, d, e)}$, also ${pt(d, e)}.` }),
      n("y-Koordinate?", e, [[C, S`$${m(C)}$ ist nur der Schnittpunkt mit der y-Achse, $f(0)$. Der Scheitel liegt bei $f(${m(d)})$.`], [C + d * d, S`Die ergänzte $${d * d}$ musst du wieder abziehen: $${m(C)} - ${d * d} = ${m(e)}$.`]]),
    ],
    checks: [isVertex((x) => x * x + B * x + C, d, e), same(vertexOf(1, B, C)[0], d)],
  };
});
tpl("forms", 2, "fd", grid({ d: nz(-5, 5), e: nz(-6, 6) }), ({ d, e }, rnd) => {
  const [, B, C] = expand(1, d, e);
  const t = (dd, ee) => S`$f(x) = ${vtex(1, dd, ee)}$`;
  return {
    text: S`Welche Scheitelpunktform gehört zu $f(x) = ${stex(1, B, C)}$?`,
    parts: [
      mixed("", [
        { text: t(d, e), right: true },
        { text: t(-d, e), trap: S`Multipliziere zur Probe aus: $(${xm(-d)})^2$ gibt $${B < 0 ? "+" : "-"}${m(Math.abs(B))}x$, nicht $${B < 0 ? "-" : "+"}${m(Math.abs(B))}x$.` },
        { text: t(d, C), trap: S`Die $${d * d}$, die du ergänzt, musst du wieder abziehen: $${m(C)} - ${d * d} = ${m(e)}$.` },
        { text: t(2 * d, e), trap: S`In die Klammer kommt die Hälfte von $${m(Math.abs(B))}$, also $${m(Math.abs(d))}$.` },
      ], rnd, { solution: S`$${stex(1, B, C)} = (x^2 ${B < 0 ? "-" : "+"} ${m(Math.abs(B))}x + ${d * d}) - ${d * d} ${plus(C)} = ${vtex(1, d, e)}$` }),
    ],
    checks: [[0, 1, -3].every((x) => same(vf(1, d, e)(x), x * x + B * x + C))],
  };
});
tpl("forms", 3, "fe", grid({ a: [2, 3], d: nz(-4, 4), e: nz(-6, 6) }), ({ a, d, e }) => {
  const [A, B, C] = expand(a, d, e), h = B / a;
  return {
    text: S`Bringe $f(x) = ${stex(A, B, C)}$ auf Scheitelpunktform. Klammere zuerst die ${a} aus.`,
    parts: [
      n("x-Koordinate des Scheitelpunkts?", d, [[-d, signHint(d)], [-B / 2, S`Erst die ${a} ausklammern: $${a}(x^2 ${h < 0 ? "-" : "+"} ${m(Math.abs(h))}x)$. Die Hälfte von $${m(Math.abs(h))}$ ist $${m(Math.abs(d))}$.`]], {
        solution: S`$${a}(x^2 ${h < 0 ? "-" : "+"} ${m(Math.abs(h))}x) ${plus(C)} = ${a}(x^2 ${h < 0 ? "-" : "+"} ${m(Math.abs(h))}x + ${d * d}) - ${a * d * d} ${plus(C)} = ${vtex(a, d, e)}$, also ${pt(d, e)}.` }),
      n("y-Koordinate des Scheitelpunkts?", e, [[C - d * d, S`Die ergänzte $${d * d}$ steht in der Klammer, die mit ${a} malgenommen wird: Abziehen musst du $${a} \cdot ${d * d} = ${a * d * d}$, nicht $${d * d}$.`], [C, S`$${m(C)}$ ist $f(0)$, der Schnittpunkt mit der y-Achse.`]]),
    ],
    checks: [isVertex((x) => A * x * x + B * x + C, d, e), same(vertexOf(A, B, C)[1], e)],
  };
});
tpl("forms", 3, "ff", grid({ d: nz(-5, 5), e: range(1, 9) }), ({ d, e }) => {
  const [A, B, C] = expand(-1, d, e);
  return {
    text: S`Bringe $f(x) = ${stex(A, B, C)}$ auf Scheitelpunktform. Klammere zuerst das Minus aus.`,
    parts: [
      n("x-Koordinate des Scheitelpunkts?", d, [[-d, S`Nach dem Ausklammern steht $-(x^2 ${B > 0 ? "-" : "+"} ${m(Math.abs(B))}x)$, also $(${xm(d)})^2$: Der Scheitel liegt bei $x = ${m(d)}$.`]], {
        solution: S`$-(x^2 ${B > 0 ? "-" : "+"} ${m(Math.abs(B))}x) ${plus(C)} = -(x^2 ${B > 0 ? "-" : "+"} ${m(Math.abs(B))}x + ${d * d}) + ${d * d} ${plus(C)} = ${vtex(-1, d, e)}$, also ${pt(d, e)}.` }),
      n("y-Koordinate des Scheitelpunkts?", e, [[C - d * d, S`Vor der Klammer steht ein Minus: $-${d * d}$ in der Klammer heißt $+${d * d}$ außerhalb. Also $${m(C)} + ${d * d} = ${m(e)}$.`], [C, S`$${m(C)}$ ist $f(0)$, der Schnittpunkt mit der y-Achse.`]]),
    ],
    checks: [isVertex((x) => A * x * x + B * x + C, d, e), same(vertexOf(A, B, C)[1], e)],
  };
});

// Zeros ----------------------------------------------------------------------------------
tpl("zeros", 1, "za", grid({ p: range(1, 7), q: range(1, 7) }).filter((x) => x.p !== x.q), ({ p, q }) => {
  const f = (x) => (x - p) * (x + q);
  return {
    text: S`Gegeben ist $f(x) = {(x - ${p})(x + ${q})}$. Wo schneidet die Parabel die x-Achse?`,
    parts: [
      n("Kleinere Nullstelle?", -q, [[q, S`$x + ${q} = 0$ bei $x = -${q}$: Das Vorzeichen dreht sich um.`]], {
        solution: S`Ein Produkt ist 0, wenn ein Faktor 0 ist: $x - ${p} = 0$ oder $x + ${q} = 0$, also $x = ${p}$ oder $x = -${q}$.` }),
      n("Größere Nullstelle?", p, [[-p, S`$x - ${p} = 0$ bei $x = ${p}$: Das Vorzeichen dreht sich um.`]]),
    ],
    checks: [f(-q) === 0, f(p) === 0],
  };
});
tpl("zeros", 1, "zb", grid({ p: range(1, 9), q: range(1, 9) }).filter((x) => x.p < x.q), ({ p, q }) => {
  const f = (x) => (x - p) * (x - q);
  return {
    text: S`Gegeben ist $f(x) = {(x - ${p})(x - ${q})}$. Wo schneidet die Parabel die x-Achse?`,
    parts: [
      n("Kleinere Nullstelle?", p, [[-p, S`$x - ${p} = 0$ bei $x = ${p}$: Das Vorzeichen dreht sich um.`], [-q, S`Das Vorzeichen dreht sich um, und die kleinere ist $${p}$.`]], {
        solution: S`Ein Produkt ist 0, wenn ein Faktor 0 ist: $x - ${p} = 0$ oder $x - ${q} = 0$, also $x = ${p}$ oder $x = ${q}$.` }),
      n("Größere Nullstelle?", q, [[-q, S`$x - ${q} = 0$ bei $x = ${q}$: Das Vorzeichen dreht sich um.`]]),
    ],
    checks: [f(p) === 0, f(q) === 0],
  };
});
tpl("zeros", 2, "zc", grid({ d: nz(-4, 4), k: range(2, 6) }).filter((x) => Math.abs(x.d) !== x.k), ({ d, k }) => {
  const f = vf(1, d, -k * k), [z1, z2] = zerosOf(...expand(1, d, -k * k));
  return {
    text: S`Bestimme die Nullstellen von $f(x) = ${vtex(1, d, -k * k)}$.`,
    parts: [
      n("Kleinere Nullstelle?", z1, [[-k - d, S`$${xm(d)} = -${k}$ gibt $x = -${k} ${plus(d)} = ${m(z1)}$.`]], {
        solution: S`$(${xm(d)})^2 - ${k * k} = 0 \Rightarrow (${xm(d)})^2 = ${k * k} \Rightarrow ${xm(d)} = ${k}$ oder $${xm(d)} = -${k}$, also $x = ${m(z2)}$ oder $x = ${m(z1)}$.` }),
      n("Größere Nullstelle?", z2, [[k * k + d, S`Nicht die Wurzel vergessen: $(${xm(d)})^2 = ${k * k}$ heißt $${xm(d)} = \pm ${k}$.`], [k - d, S`$${xm(d)} = ${k}$ gibt $x = ${k} ${plus(d)} = ${m(z2)}$.`]]),
    ],
    checks: [same(f(z1), 0), same(f(z2), 0), same(z1, d - k) && same(z2, d + k)],
  };
});
tpl("zeros", 2, "zd", grid({ p: range(-6, -1), q: range(1, 6) }).filter((x) => x.p !== -x.q), ({ p, q }) => {
  const B = -(p + q), C = p * q, f = (x) => x * x + B * x + C;
  return {
    text: S`Bestimme die Nullstellen von $f(x) = ${stex(1, B, C)}$.`,
    parts: [
      n("Kleinere Nullstelle?", p, [[-q, S`Setze zur Probe ein: $f(${m(-q)}) \neq 0$. Achte auf die Vorzeichen; $f(x) = {(${xm(p)})(${xm(q)})}$.`]], {
        solution: S`Gesucht sind zwei Zahlen mit dem Produkt $${m(C)}$ und der Summe $${m(-B)}$: $${m(p)}$ und $${m(q)}$. Also $f(x) = {(${xm(p)})(${xm(q)})}$, Nullstellen $x = ${m(p)}$ und $x = ${m(q)}$. Probe: $f(${m(p)}) = ${m(p * p)} ${plus(B * p)} ${plus(C)} = 0$.` }),
      n("Größere Nullstelle?", q, [[-p, S`Setze zur Probe ein: $f(${m(-p)}) \neq 0$. Achte auf die Vorzeichen; $f(x) = {(${xm(p)})(${xm(q)})}$.`]]),
    ],
    checks: [f(p) === 0, f(q) === 0, zerosOf(1, B, C).length === 2],
  };
});
tpl("zeros", 3, "ze", grid({ a: [-2, -1, -0.5, 0.5, 1, 2], d: range(-3, 3), e: range(-4, 4) }), ({ a, d, e }, rnd) => {
  const count = e === 0 ? 1 : (a > 0) === (e < 0) ? 2 : 0;
  const words = ["keine", "eine", "zwei"];
  const where = e === 0 ? "auf der x-Achse" : e < 0 ? "unter der x-Achse" : "über der x-Achse";
  const open = a > 0 ? "nach oben" : "nach unten";
  const why = {
    0: S`Der Scheitel ${pt(d, e)} liegt ${where} und die Parabel ist ${open} geöffnet: Sie erreicht die x-Achse nie.`,
    1: S`Der Scheitel ${pt(d, e)} liegt auf der x-Achse: Die Parabel berührt sie nur.`,
    2: S`Der Scheitel ${pt(d, e)} liegt ${where} und die Parabel ist ${open} geöffnet: Sie schneidet die x-Achse zweimal.`,
  };
  const trap = (k) => (k === 1 ? S`Genau eine Nullstelle gibt es nur, wenn der Scheitel auf der x-Achse liegt.` : why[count]);
  return {
    text: S`Wie viele Nullstellen hat $f(x) = ${vtex(a, d, e)}$?`,
    parts: [
      mixed("", words.map((w, k) => (k === count ? { text: w, right: true } : { text: w, trap: trap(k) })), rnd, { solution: why[count] }),
    ],
    checks: [zerosOf(...expand(a, d, e)).length === count],
  };
}, { group: ({ a, e }) => (e === 0 ? 1 : (a > 0) === (e < 0) ? 2 : 0) });
tpl("zeros", 3, "zf", grid({ a: [-2, -0.5, 0.5, 2, 3], d: nz(-3, 3), k: range(1, 4) }).filter(({ a, k }) => nice(-a * k * k)), ({ a, d, k }) => {
  const e = -a * k * k, [z1, z2] = zerosOf(...expand(a, d, e));
  return {
    text: S`Bestimme die Nullstellen von $f(x) = ${vtex(a, d, e)}$.`,
    parts: [
      n("Kleinere Nullstelle?", z1, [[-d - k, signHint(d)]], {
        solution: S`$${vtex(a, d, e)} = 0 \Rightarrow ${m(a)}(${xm(d)})^2 = ${m(-e)} \Rightarrow (${xm(d)})^2 = ${k * k} \Rightarrow ${xm(d)} = \pm ${k}$, also $x = ${m(z1)}$ oder $x = ${m(z2)}$.` }),
      n("Größere Nullstelle?", z2, [[-d + k, signHint(d)]]),
    ],
    checks: [same(vf(a, d, e)(z1), 0), same(vf(a, d, e)(z2), 0), same(z1, d - k) && same(z2, d + k)],
  };
});

// Word problems ----------------------------------------------------------------------------
const tt = (s) => s.replace(/x/g, "t");
tpl("story", 1, "ta", grid({ d: [1, 1.5, 2, 2.5, 3], e: range(6, 20) }), ({ d, e }) => ({
  text: S`Ein Ball wird hochgeworfen. Seine Höhe nach $t$ Sekunden ist $h(t) = ${tt(vtex(-5, d, e))}$ (in Metern).`,
  parts: [
    n("Nach wie vielen Sekunden ist der Ball am höchsten?", d, [[-d, S`${tt(signHint(d))} Eine negative Zeit gibt es hier nicht.`], [e, S`$${m(e)}$ ist die Höhe, nicht die Zeit.`]], {
      solution: S`Der höchste Punkt ist der Scheitel $S(${m(d)} \mid ${m(e)})$: nach ${de(d)} Sekunden, ${e} m hoch.` }),
    n("Wie hoch fliegt er höchstens (in m)?", e, [[-5, S`$-5$ sagt nur, wie schnell der Ball wieder fällt.`], [d, S`$${m(d)}$ ist die Zeit, nicht die Höhe.`]]),
  ],
  checks: [isVertex(vf(-5, d, e), d, e)],
}));
tpl("story", 1, "tb", grid({ a: [-1, -0.5, -0.25], d: range(2, 6), e: range(2, 6) }).filter((p) => p.d !== p.e), ({ a, d, e }) => ({
  text: S`Ein Wasserstrahl aus einem Brunnen hat die Form $h(x) = ${vtex(a, d, e)}$. Dabei ist $x$ der Abstand von der Düse und $h$ die Höhe über dem Wasser, beides in Metern.`,
  parts: [
    n("In welchem Abstand von der Düse ist der Strahl am höchsten (in m)?", d, [[-d, signHint(d)], [e, S`$${m(e)}$ ist die Höhe, nicht der Abstand.`]], {
      solution: S`Der höchste Punkt ist der Scheitelpunkt ${pt(d, e)}: nach unten geöffnet, weil $${m(a)} < 0$. In ${d} m Abstand ist der Strahl ${e} m hoch.` }),
    n("Wie hoch ist der Strahl dort (in m)?", e, [[a, S`$${m(a)}$ sagt, wie breit der Strahl ist, nicht wie hoch.`], [d, S`$${m(d)}$ ist der Abstand, nicht die Höhe.`]]),
  ],
  checks: [isVertex(vf(a, d, e), d, e)],
}));
tpl("story", 2, "tc", grid({ d: [3, 4, 5, 6, 8, 10], a: [-1, -0.5, -0.25, -0.2, -0.1], x0: range(1, 19) })
  .filter(({ d, a, x0 }) => x0 < 2 * d && x0 !== d && nice(-a * d * d) && -a * d * d <= 20 && -a * d * d >= 4 && nice(vf(a, d, -a * d * d)(x0))),
({ d, a, x0 }) => {
  const e = -a * d * d, f = vf(a, d, e), v = f(x0), [z1, z2] = zerosOf(...expand(a, d, e));
  return {
    text: S`Ein Brückenbogen hat die Form $h(x) = ${vtex(a, d, e)}$ ($x$ und $h$ in Metern). Er beginnt bei $x = 0$ auf der Straße.`,
    parts: [
      n(S`Wie hoch ist der Bogen bei $x = ${x0}$ (in m)?`, v, [[e - a * (x0 - d) ** 2, S`Erst die Klammer, dann malnehmen, mit dem Minus: $(${x0} - ${d})^2 = ${(x0 - d) ** 2}$ und $${m(a)} \cdot ${(x0 - d) ** 2} = ${m(a * (x0 - d) ** 2)}$.`]], {
        solution: S`$h(${x0}) = ${m(a)} \cdot (${x0} - ${d})^2 + ${m(e)} = ${m(a)} \cdot ${(x0 - d) ** 2} + ${m(e)} = ${m(v)}$` }),
      n("Wie weit ist der Bogen unten gespannt (in m)?", z2 - z1, [[d, S`${d} m ist die Mitte des Bogens. Er reicht von $x = 0$ bis $x = ${2 * d}$.`], [e, S`$${m(e)}$ m ist die Höhe des Bogens in der Mitte.`]], {
        solution: S`$h(x) = 0 \Rightarrow (x - ${d})^2 = ${d * d} \Rightarrow x = 0$ oder $x = ${2 * d}$: ${2 * d} m.` }),
    ],
    checks: [same(z1, 0), same(f(z2), 0), same(v, e + a * (x0 - d) ** 2)],
  };
}, { group: (p) => p.d });
tpl("story", 2, "td", [...grid({ d: [1], e: range(6, 20) }), ...grid({ d: [2], e: range(21, 35) })], ({ d, e }) => {
  const f = vf(-5, d, e), h0 = f(0);
  return {
    text: S`Ein Ball wird von einem Balkon nach oben geworfen. Seine Höhe über dem Boden nach $t$ Sekunden ist $h(t) = ${tt(vtex(-5, d, e))}$ (in Metern).`,
    parts: [
      n("Aus welcher Höhe wird der Ball geworfen (in m)?", h0, [[e, S`$${e}$ m ist die größte Höhe. Gefragt ist die Höhe beim Abwurf, also $h(0)$.`], [e + 5 * d * d, S`$(0 - ${d})^2 = ${d * d}$, und das mal $-5$: $-${5 * d * d}$.`]], {
        solution: S`Beim Abwurf ist $t = 0$: $h(0) = -5 \cdot (0 - ${d})^2 + ${e} = -${5 * d * d} + ${e} = ${m(h0)}$.` }),
      n("Nach wie vielen Sekunden ist er wieder auf dieser Höhe?", 2 * d, [[d, S`Nach ${d} s ist der Ball am höchsten. Die Parabel ist symmetrisch: Er braucht noch einmal so lange.`]], {
        solution: S`Die Parabel ist symmetrisch zum Scheitel bei $t = ${d}$. $t = 0$ liegt ${d} s davor, also ist der Ball ${d} s danach wieder auf derselben Höhe: nach $${2 * d}$ s. Probe: $h(${2 * d}) = ${m(f(2 * d))}$.` }),
    ],
    checks: [same(f(2 * d), h0), h0 > 0],
  };
}, { group: (p) => p.d });
tpl("story", 3, "te", grid({ a: [-2, -1, -0.75, -0.5, -0.25], w: [4, 6, 8, 10, 12], B: [2, 2.2, 2.4, 2.5], H: [2.5, 3, 3.5, 4, 4.5] })
  .filter(({ a, w, B, H }) => { const h = -a * (w / 2) ** 2, at = a * (B / 2) ** 2 + h; return h >= 3 && h <= 12 && nice(h) && B < w && Math.abs(at - H) >= 0.25 && Math.abs(at - H) <= 2.5; }),
({ a, w, B, H }, rnd) => {
  const h = -a * (w / 2) ** 2, at = a * (B / 2) ** 2 + h, fits = at >= H;
  return {
    text: S`Ein Tor hat die Form einer Parabel mit $f(x) = {${a === -1 ? "-" : m(a)}x^2 + c}$. Es ist am Boden ${w} m breit; der Ursprung liegt am Boden in der Mitte.`,
    parts: [
      n("Wie hoch ist das Tor (in m)?", h, [
        [-a * w * w, S`Die Nullstellen liegen bei $x = \pm ${w / 2}$, der Hälfte der Breite, nicht bei ${w}.`],
        [-a * (w / 2), S`$x$ ist quadriert: $${m(a)} \cdot ${w / 2}^2 = ${m(a * (w / 2) ** 2)}$.`],
      ], { solution: S`Am Rand, bei $x = ${w / 2}$, ist die Höhe 0: $${m(a)} \cdot ${w / 2}^2 + c = 0 \Rightarrow c = ${m(h)}$. Das Tor ist ${de(h)} m hoch.` }),
      mixed(S`Passt ein Lkw durch, der ${de(B)} m breit und ${de(H)} m hoch ist, wenn er genau in der Mitte fährt?`, [
        { text: fits ? "ja" : "nein", right: true },
        { text: fits ? "nein" : "ja", trap: S`Entscheidend ist die Höhe am Rand des Lkw, bei $x = ${m(B / 2)}$: $f(${m(B / 2)}) = ${m(at)}$ m.` },
      ], rnd, { solution: S`Der Lkw reicht von $x = -${m(B / 2)}$ bis $x = ${m(B / 2)}$. Dort ist das Tor $f(${m(B / 2)}) = ${m(a)} \cdot ${m(B / 2)}^2 + ${m(h)} = ${m(at)}$ m hoch. ${fits ? `Das ist mehr als ${de(H)} m: Er passt.` : `Das ist weniger als ${de(H)} m: Er passt nicht.`}` }),
    ],
    checks: [same(a * (w / 2) ** 2 + h, 0), same(vf(a, 0, h)(-B / 2), at)],
  };
}, { group: ({ a, w }) => `${a},${w}` });
tpl("story", 3, "tf", range(8, 124, 4).map((U) => ({ U })), ({ U }) => {
  const s = U / 2, x = U / 4, A = x * (s - x), f = (t) => t * (s - t);
  return {
    text: S`Mit ${U} m Zaun soll ein rechteckiges Beet eingezäunt werden. Ist eine Seite $x$ m lang, so ist die andere $${s} - x$ m lang, und die Fläche ist $A(x) = {x(${s} - x)}$.`,
    parts: [
      n("Für welches $x$ ist die Fläche am größten (in m)?", x, [[s, S`$${s}$ ist die Summe zweier Seiten. Die Fläche ist am größten in der Mitte zwischen den Nullstellen 0 und ${s}.`]], {
        solution: S`$A$ hat die Nullstellen $x = 0$ und $x = ${s}$. Der Scheitel liegt in der Mitte: $x = ${x}$. Das Beet ist dann ein Quadrat.` }),
      n("Wie groß ist diese Fläche (in m²)?", A, [[x * s, S`$A(x) = x(${s} - x)$, nicht $x \cdot ${s}$: Ziehe $x$ ab.`], [s * s, S`$${s}^2$ wäre ein Quadrat mit der Seite ${s} m. Die Seite ist aber $x = ${x}$: $A(${x}) = ${x} \cdot ${s - x}$.`]], {
        solution: S`$A(${x}) = ${x} \cdot (${s} - ${x}) = ${x} \cdot ${s - x} = ${A}$` }),
    ],
    checks: [isVertex(f, x, A), same(f(0), 0) && same(f(s), 0)],
  };
});

// --- variants ----------------------------------------------------------------------------
/** The traps of a made question are all different from its key and each other. */
function trapsApart(q) {
  return q.parts.every((p) => {
    if (p.type !== "number") return new Set(p.choices).size === p.choices.length;
    const vals = [p.key.value, ...p.traps.map((t) => t.value)].map(parseNumber);
    return vals.every((v) => v != null) && new Set(vals.map((v) => Math.round(v * 1e9))).size === vals.length;
  });
}

const errors = [];
const built = T.map((t) => {
  const at = `${t.id} (${t.skill} ${t.level})`;
  const made = t.params
    .map((p) => ({ p, q: t.make(p, rng(hash(t.id + JSON.stringify(p)))) }))
    .filter((x) => trapsApart(x.q));
  // evenly over the groups when given, in a seeded order
  const order = shuffled(made, rng(hash(t.id)));
  const groups = new Map();
  for (const x of order) { const g = t.group ? String(t.group(x.p)) : ""; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
  const lanes = [...groups.values()], picked = [];
  for (let i = 0; picked.length < VARIANTS && lanes.some((l) => i < l.length); i++)
    for (const l of lanes) if (i < l.length && picked.length < VARIANTS) picked.push(l[i]);
  if (picked.length < VARIANTS) errors.push(`${at}: only ${picked.length} usable sets of numbers, ${VARIANTS} needed`);
  return { ...t, at, variants: picked.map((x) => x.q), params: picked.map((x) => x.p) };
});

const tex = [];
for (const t of built) {
  if (!SKILL[t.skill]) errors.push(`${t.at}: unknown skill`);
  const shape = (q) => q.parts.map((p) => `${p.type}:${p.points ?? 1}:${p.choices?.length ?? 0}`).join(",");
  t.variants.forEach((q, vi) => {
    const at = `${t.at} variant ${vi + 1} ${JSON.stringify(t.params[vi])}`;
    q.checks.forEach((ok, i) => { if (ok !== true) errors.push(`${at}: check ${i + 1} failed: a key is wrong`); });
    if (shape(q) !== shape(t.variants[0])) errors.push(`${at}: parts differ from variant 1`);
    tex.push(q.text);
    q.parts.forEach((p, i) => errors.push(...partErrors(p, `${at} ${"abcdefgh"[i]}`, { first: i > 0 ? q.parts[0] : null }, tex)));
  });
  if (new Set(t.variants.map((q) => q.text + JSON.stringify(q.parts.map((p) => [p.prompt, p.choices, p.key])))).size !== t.variants.length)
    errors.push(`${t.at}: two variants are the same`);
}
const levels = Object.keys(SKILL).map((s) => built.filter((t) => t.skill === s).map((t) => t.level).sort().join(""));
if (levels.some((l) => l !== "112233")) errors.push(`each skill needs two templates at each level: ${levels}`);
errors.push(...katexErrors(tex));
if (errors.length) {
  process.stderr.write(errors.slice(0, 40).join("\n") + `\n${errors.length} problem(s)\n`);
  process.exit(1);
}

const ordered = [1, 2, 3].flatMap((lv) => Object.keys(SKILL).flatMap((s) => built.filter((t) => t.skill === s && t.level === lv)));

if (process.argv.includes("--check")) {
  const show = (p) => (p.type === "number" ? p.key.value : p.correct.map((i) => p.choices[i]).join(" / "));
  ordered.forEach((t, i) => {
    const q = t.variants[0];
    console.log(`\n${i + 1}. [${SKILL[t.skill]}, Stufe ${t.level}, ${t.id}] ${q.text}`);
    q.parts.forEach((p, j) => {
      console.log(`   ${"abcdefgh"[j]}) ${p.prompt || "(Auswahl)"}  →  ${show(p)}`);
      if (p.choices) p.choices.forEach((x, k) => console.log(`        ${p.correct.includes(k) ? "✓" : " "} ${x}`));
      for (const tr of p.traps) console.log(`        Falle ${tr.value ?? p.choices[tr.choice]}: ${tr.note}`);
      if (p.solution) console.log(`        Lösung: ${p.solution}`);
    });
    console.log(`   Alle ${t.variants.length} Varianten: ${t.variants.map((v) => v.parts.map(show).join("; ")).join(" | ")}`);
  });
  const parts = built.reduce((s, t) => s + t.variants.reduce((x, q) => x + q.parts.length, 0), 0);
  console.log(`\n${built.length} templates, ${built.length * VARIANTS} variants, ${parts} parts and ${tex.length} texts passed.`);
  process.exit(0);
}

// --- SQL ---------------------------------------------------------------------------------
const variantParts = (q) => q.parts.map((p) => { const x = partPayload(p); return { prompt: x.prompt, choices: x.choices, key: x.key, solution: x.solution }; });
const payload = {
  tenant_id: TENANT, title: TITLE, subject: "Mathe", folder: "Quadratische Funktionen", description: NOTE,
  tags: ["Quadratische Funktionen", "Klasse 9", "Parabeln", "Neue Zahlen"],
  questions: ordered.map((t) => ({ text: t.variants[0].text, topic: SKILL[t.skill], parts: t.variants[0].parts.map(partPayload) })),
};
const variants = ordered.flatMap((t, i) => t.variants.map((q, vi) => ({ pos: i + 1, no: vi + 1, text: q.text, parts: variantParts(q) })));
console.log(`-- School 1: ${TITLE}, generated by supabase/seed/qf/templates.mjs
\\set ON_ERROR_STOP on
begin;
set local client_min_messages = warning;
select set_config('request.jwt.claims', '{"sub":"${WEBER}","role":"authenticated"}', true) \\g /dev/null
do $do$
declare
    old bigint[] := array(select id from public.question_set
                          where tenant_id = ${TENANT} and owner_id = '${WEBER}' and title = '${TITLE}');
    sid bigint;
begin
    if not exists (select 1 from auth.users where id = '${WEBER}') then
        raise exception 'Frau Weber not found: load School 1 first';
    end if;
    if to_regclass('public.question_variant') is null then
        raise exception 'question variants missing: run migration 0041 first';
    end if;
    delete from public.task where set_id = any(old);
    delete from public.question where id in (select question_id from public.question_set_item where set_id = any(old));
    delete from public.question_set where id = any(old);
    sid := public.save_set(${json(payload)});
    insert into public.question_variant (question_id, no, text, parts)
    select i.question_id, (v ->> 'no')::smallint, v ->> 'text', v -> 'parts'
    from jsonb_array_elements(${json(variants)}) v
    join public.question_set_item i on i.set_id = sid and i.position = (v ->> 'pos')::int;
end
$do$;
select count(distinct i.question_id) as questions, count(v.no) as variants
from public.question_set_item i join public.question_set s on s.id = i.set_id
left join public.question_variant v on v.question_id = i.question_id
where s.owner_id = '${WEBER}' and s.title = '${TITLE}';
commit;`);
