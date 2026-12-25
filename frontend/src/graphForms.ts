// The three ways to write a parabola, and a curve's formula as text. A
// parabola is always kept as a, d, e (graphSpec.ts); a form only reads and
// changes it through other numbers, so switching the form never moves it.
import { getParam, num, PARAMS, stepOf, withParams, type Curve, type GraphSpec, type Param } from "./graphSpec.ts";

/** vertex: a(x - d)² + e. general: ax² + bx + c. zeros: a(x - x1)(x - x2). */
export type Form = "vertex" | "general" | "zeros";
export const FORMS: Form[] = ["general", "vertex", "zeros"];

export type FormParam = Param | "c" | "x1" | "x2";
export type Values = Partial<Record<FormParam, number>>;

/** Without floating point dust (0.1 + 0.2) and without -0. */
export const clean = (n: number) => Math.round(n * 1e6) / 1e6 + 0;

/** Where the curve meets the x-axis, left to right; "all" when it is the axis. */
export function zeros(c: Curve): number[] | "all" {
  if (c.kind === "line") {
    if (c.m === 0) return c.b === 0 ? "all" : [];
    return [clean(-c.b / c.m)];
  }
  if (c.a === 0) return c.e === 0 ? "all" : [];
  const q = clean(-c.e / c.a);
  if (q < 0) return [];
  if (q === 0) return [clean(c.d)];
  const r = Math.sqrt(q);
  return [clean(c.d - r), clean(c.d + r)];
}

/** The form a curve can really be written in: without zeros there is no
 *  factored form, and a line has only its own. */
export function formFor(c: Curve, wanted: Form): Form {
  if (c.kind === "line") return "vertex";
  return wanted === "zeros" && (c.a === 0 || zeros(c).length === 0) ? "vertex" : wanted;
}

/** The numbers of a form, in the order they are written. */
export function valuesOf(c: Curve, wanted: Form): Values {
  const form = formFor(c, wanted);
  if (c.kind === "line" || form === "vertex") return Object.fromEntries(PARAMS[c.kind].map((p) => [p, getParam(c, p)]));
  if (form === "general") return { a: c.a, b: clean(-2 * c.a * c.d), c: clean(c.a * c.d ** 2 + c.e) };
  const z = zeros(c) as number[];
  return { a: c.a, x1: z[0], x2: z[z.length - 1] };
}

/** The curve with some of a form's numbers changed, the others of that form
 *  kept. Where a = 0 would end the parabola, a goes on to the other side. */
export function change(c: Curve, wanted: Form, patch: Values, step: Pick<GraphSpec, "step"> = {}): Curve {
  const form = formFor(c, wanted);
  if (c.kind === "line" || form === "vertex") return withParams(c, patch);
  const v = { ...valuesOf(c, form), ...patch } as Record<FormParam, number>;
  const a = v.a !== 0 ? v.a : c.a === 0 ? 0 : -Math.sign(c.a) * stepOf(step, "a");
  if (form === "general") {
    if (a === 0) return { ...c, e: v.c };
    const d = -v.b / (2 * a) + 0;
    return { ...c, a, d, e: clean(v.c - a * d ** 2) };
  }
  // x1 stays the left one: neither zero is pushed past the other
  const x1 = patch.x1 === undefined ? v.x1 : Math.min(v.x1, v.x2);
  const x2 = patch.x2 === undefined ? v.x2 : Math.max(v.x2, v.x1);
  return { ...c, a, d: (x1 + x2) / 2, e: -a * ((x2 - x1) / 2) ** 2 + 0 };
}

// ---------- gliding ----------

/** A change covers about two thirds of its way in this time, then slows down. */
const GLIDE_MS = 130;

/** The curve `ms` later on its way to another of its kind; null: it is there.
 *  It moves through the form's numbers, so what the form keeps (c, or a zero)
 *  stays put on the way too. */
export function glide(from: Curve, to: Curve, ms: number, wanted: Form = "vertex"): Curve | null {
  const form = formFor(from, wanted) === formFor(to, wanted) ? formFor(to, wanted) : "vertex";
  const k = 1 - Math.exp(-ms / GLIDE_MS);
  const a = valuesOf(from, form);
  const b = valuesOf(to, form);
  const next: Values = {};
  let there = true;
  for (const p of Object.keys(b) as FormParam[]) {
    const left = (b[p]! - a[p]!) * (1 - k);
    if (Math.abs(left) > 0.005) there = false;
    next[p] = b[p]! - left;
  }
  if (there) return null;
  // on the way through a = 0 the vertex is nowhere: step just beside it
  if (form !== "vertex" && Math.abs(next.a!) < 1e-3) next.a = 1e-3 * (Math.sign(b.a!) || 1);
  return change(to, form, next);
}

// ---------- the formula ----------

const exact = (n: number) => Math.abs(n * 1e4 - Math.round(n * 1e4)) < 0.05;
const same = (a: number, b: number) => num(a) === num(b);

/** A factor before x: nothing for 1, only the sign for -1. */
const factor = (n: number) => (same(n, 1) ? "" : same(n, -1) ? "−" : num(n));
/** An added number: " + 2", " − 2", nothing for 0. */
const added = (n: number) => (same(n, 0) ? "" : n < 0 ? ` − ${num(-n)}` : ` + ${num(n)}`);
/** x minus a number; brackets only where they are needed. */
const shifted = (d: number) => (same(d, 0) ? "x" : `(x${added(-d)})`);

/** The curve's right side as plain text: "−0,5(x − 2)² + 1". */
export function formula(c: Curve, wanted: Form = "vertex"): string {
  if (c.kind === "line") return same(c.m, 0) ? num(c.b) : `${factor(c.m)}x${added(c.b)}`;
  if (same(c.a, 0)) return num(c.e);
  const form = formFor(c, wanted);
  const v = valuesOf(c, form) as Record<FormParam, number>;
  if (form === "general") {
    const bx = same(v.b, 0) ? "" : ` ${v.b < 0 ? "−" : "+"} ${factor(Math.abs(v.b))}x`;
    return `${factor(c.a)}x²${bx}${added(v.c)}`;
  }
  if (form === "zeros") {
    if (same(v.x1, v.x2)) return `${factor(c.a)}${shifted(v.x1)}²`;
    // x(x − 3), not (x − 3)x
    const [first, second] = same(v.x2, 0) ? [v.x2, v.x1] : [v.x1, v.x2];
    return `${factor(c.a)}${shifted(first)}${shifted(second)}`;
  }
  return `${factor(c.a)}${shifted(c.d)}²${added(c.e)}`;
}

/** Is a number of the formula shown rounded? Then "=" would be wrong. */
export const isRounded = (c: Curve, form: Form): boolean => !Object.values(valuesOf(c, form)).every(exact);

/** A curve's name for KaTeX: f1 as f with a small 1. */
export const nameTex = (id: string): string => id.replace(/\d+/, "_{$&}");

/** The whole line for KaTeX, with ≈ when a number had to be rounded.
 *  {,} keeps KaTeX from putting a space after the comma. */
export function equationTex(c: Curve, form: Form = "vertex"): string {
  const right = formula(c, form).replace(/,/g, "{,}").replace(/−/g, "-").replace(/²/g, "^2");
  return `${nameTex(c.id)}(x) ${isRounded(c, form) ? "\\approx" : "="} ${right}`;
}
