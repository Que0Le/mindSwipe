// Interactive graphs (docs/GRAPH.md): the format, checking it, and a curve's
// formula as text. Only numbers are read; nothing in a graph is ever executed.

export interface Line {
  id: string;
  kind: "line";
  m: number;
  b: number;
}
/** Vertex form: a(x - d)² + e. */
export interface Parabola {
  id: string;
  kind: "parabola";
  a: number;
  d: number;
  e: number;
}
export type Curve = Line | Parabola;
export type CurveKind = Curve["kind"];
export type Param = "m" | "b" | "a" | "d" | "e";
export type Range = [number, number];

export interface GraphSpec {
  v: 1;
  x: Range;
  y: Range;
  curves: Curve[];
  /** What may be changed, always of the first curve. Empty: a still picture. */
  move: Param[];
  /** For everything that moves; without it each parameter has its own (STEP). */
  step?: number;
}

export const PARAMS: Record<CurveKind, Param[]> = { line: ["m", "b"], parabola: ["a", "d", "e"] };
const STEP: Record<Param, number> = { m: 0.25, a: 0.25, b: 0.5, d: 0.5, e: 0.5 };

const MAX_NUMBER = 1000;
const MAX_CURVES = 6;
const SPAN: Range = [2, 40];

/** "newer": made by a later version of the app. "broken": not a graph. */
export type SpecResult = { ok: true; spec: GraphSpec } | { ok: false; why: "newer" | "broken" };

const isNumber = (n: unknown): n is number => typeof n === "number" && Math.abs(n) <= MAX_NUMBER;
const isObject = (o: unknown): o is Record<string, unknown> => typeof o === "object" && o !== null && !Array.isArray(o);

function readRange(r: unknown): Range | null {
  if (!Array.isArray(r) || r.length !== 2 || !isNumber(r[0]) || !isNumber(r[1])) return null;
  const span = r[1] - r[0];
  return span >= SPAN[0] && span <= SPAN[1] ? [r[0], r[1]] : null;
}

/** Reads a ```graph block. Anything doubtful is refused, never guessed. */
export function readGraphSpec(text: string): SpecResult {
  const broken: SpecResult = { ok: false, why: "broken" };
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    return broken;
  }
  if (!isObject(o) || typeof o.v !== "number") return broken;
  if (o.v !== 1) return { ok: false, why: o.v > 1 ? "newer" : "broken" };
  const x = readRange(o.x);
  const y = readRange(o.y);
  if (!x || !y || !Array.isArray(o.curves) || o.curves.length < 1 || o.curves.length > MAX_CURVES) return broken;

  const curves: Curve[] = [];
  for (const c of o.curves as unknown[]) {
    if (!isObject(c) || typeof c.kind !== "string") return broken;
    if (c.kind !== "line" && c.kind !== "parabola") return { ok: false, why: "newer" };
    const { id, kind } = c;
    if (typeof id !== "string" || !/^[a-z]\w{0,7}$/i.test(id) || curves.some((k) => k.id === id)) return broken;
    if (kind === "line" && isNumber(c.m) && isNumber(c.b)) curves.push({ id, kind, m: c.m, b: c.b });
    else if (kind === "parabola" && isNumber(c.a) && isNumber(c.d) && isNumber(c.e)) curves.push({ id, kind, a: c.a, d: c.d, e: c.e });
    else return broken;
  }

  const move = o.move ?? [];
  const allowed = PARAMS[curves[0].kind];
  if (!Array.isArray(move) || !move.every((p) => allowed.includes(p))) return broken;
  const spec: GraphSpec = { v: 1, x, y, curves, move: allowed.filter((p) => move.includes(p)) };
  if (o.step !== undefined) {
    if (!isNumber(o.step) || o.step < 0.01) return broken;
    spec.step = o.step;
  }
  return { ok: true, spec };
}

// ---------- parameters ----------

export function getParam(c: Curve, p: Param): number {
  return (c as unknown as Record<Param, number>)[p];
}

export function withParams(c: Curve, patch: Partial<Record<Param, number>>): Curve {
  return { ...c, ...patch } as Curve;
}

export const stepOf = (spec: Pick<GraphSpec, "step">, p: Param): number => spec.step ?? STEP[p];

/** How far a parameter goes: positions stay in the picture. */
export function limits(spec: Pick<GraphSpec, "x" | "y">, p: Param): Range {
  if (p === "d") return spec.x;
  if (p === "b" || p === "e") return spec.y;
  return p === "a" ? [-3, 3] : [-5, 5];
}

// ---------- the formula ----------

/** A number the German way: decimal comma, a real minus. Halves round away
 *  from 0, as taught in school. */
export function num(n: number, decimals = 3): string {
  const ten = 10 ** decimals;
  const r = Math.round(Math.abs(n) * ten) / ten;
  return (n < 0 && r > 0 ? "−" : "") + String(r).replace(".", ",");
}

/** A worked-out number at 2 decimals, with ≈ when that is not all of it. */
export function approx(n: number): string {
  const exact = Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
  return (exact ? "" : "≈ ") + num(n, 2);
}

const same = (a: number, b: number) => num(a) === num(b);

/** A factor before x: nothing for 1, only the sign for -1. */
const factor = (n: number) => (same(n, 1) ? "" : same(n, -1) ? "−" : num(n));
/** An added number: " + 2", " − 2", nothing for 0. */
const added = (n: number) => (same(n, 0) ? "" : n < 0 ? ` − ${num(-n)}` : ` + ${num(n)}`);

/** The curve's right side as plain text: "−0,5(x − 2)² + 1". */
export function formula(c: Curve): string {
  if (c.kind === "line") return same(c.m, 0) ? num(c.b) : `${factor(c.m)}x${added(c.b)}`;
  if (same(c.a, 0)) return num(c.e);
  const base = same(c.d, 0) ? "x²" : `(x${added(-c.d)})²`;
  return `${factor(c.a)}${base}${added(c.e)}`;
}

/** The same for KaTeX; {,} keeps it from putting a space after the comma. */
export function formulaTex(c: Curve): string {
  return formula(c).replace(/,/g, "{,}").replace(/−/g, "-").replace(/²/g, "^2");
}
