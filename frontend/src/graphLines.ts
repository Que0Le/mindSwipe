// Several functions in one graph (the Lines tab of /graph): their names, the
// window, where they meet, where their labels go, and the link.
import { startCurve, readCurve, writeCurve } from "./graphLink.ts";
import { clean, zeros, type Form } from "./graphForms.ts";
import { inside, tableStarts, toPx, unitOf, valueAt, type Point } from "./graphMath.ts";
import type { Curve, CurveKind, GraphSpec } from "./graphSpec.ts";

export type View = Pick<GraphSpec, "x" | "y">;

export interface Func {
  /** Its id is its name. */
  curve: Curve;
  form: Form;
  /** Its card is open: sliders, and points to drag on the graph. */
  open: boolean;
  hidden: boolean;
}

export interface LinesSettings {
  funcs: Func[];
  /** The window goes from -zoom to zoom on both axes. */
  zoom: number;
  points: boolean;
  /** Formulas at the curves instead of only names. */
  formulas: boolean;
  /** The first x of the table of values; null: no table. */
  table: number | null;
}

// ---------- names and colours ----------

/** Not the letters of numbers and points (a, b, c, d, e, m, x, y). */
export const NAMES: string[] = [..."fghkpqrs", ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`)];
export const MAX_FUNCS = NAMES.length;
/** So many colours can be told apart; then they come again, dashed. */
const COLOURS = 8;

/** The colour belongs to the name, so it stays when another function goes. */
export const lookOf = (id: string): string => {
  const i = Math.max(0, NAMES.indexOf(id));
  return `gv-n${i % COLOURS} gv-dash${Math.floor(i / COLOURS)}`;
};

/** f1 as f₁. */
export const nameText = (id: string) => id.replace(/\d/g, (n) => "₀₁₂₃₄₅₆₇₈₉"[Number(n)]);

const freeName = (funcs: Func[]) => NAMES.find((n) => !funcs.some((f) => f.curve.id === n));

/** One more function, with its card open; the others stay as they are. */
export function addFunc(funcs: Func[], what: CurveKind | Func): Func[] {
  const id = freeName(funcs);
  if (!id) return funcs;
  const from = typeof what === "string" ? { curve: startCurve(what), form: "vertex" as Form } : what;
  return [...funcs, { curve: { ...from.curve, id }, form: from.form, open: true, hidden: false }];
}

// ---------- the window ----------

export const ZOOMS = [3, 6, 12, 24];
export const viewOf = (zoom: number): View => ({ x: [-zoom, zoom], y: [-zoom, zoom] });

/** The table's first x, still inside the window. */
export function tableFirst(first: number, view: View): number {
  const [from, to] = tableStarts(view.x);
  return Math.max(from, Math.min(to, first));
}

/** The closest zoom that shows what matters: vertices, zeros, where lines
 *  cross the y-axis and where the functions meet. */
export function fitZoom(curves: Curve[]): number {
  if (curves.length === 0) return 6;
  const pts: Point[] = [];
  curves.forEach((c, i) => {
    pts.push(c.kind === "line" ? { x: 0, y: c.b } : { x: c.d, y: c.e });
    const z = zeros(c);
    if (z !== "all") pts.push(...z.map((x) => ({ x, y: 0 })));
    for (const other of curves.slice(0, i)) {
      const { at } = meet(c, other);
      if (at !== "all") pts.push(...at);
    }
  });
  const far = Math.max(...pts.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
  return ZOOMS.find((z) => far <= z * 0.9) ?? ZOOMS[ZOOMS.length - 1];
}

// ---------- where two functions meet ----------

/** ax² + bx + c. */
const poly = (c: Curve): [number, number, number] =>
  c.kind === "line" ? [0, c.m, c.b] : [c.a, -2 * c.a * c.d, c.a * c.d ** 2 + c.e];

export interface Meeting {
  /** Left to right; "all": the same graph. */
  at: Point[] | "all";
  /** They touch in one point and do not cross. */
  touch: boolean;
}

export function meet(p: Curve, q: Curve): Meeting {
  const other = poly(q);
  const [a, b, c] = poly(p).map((n, i) => clean(n - other[i]));
  const point = (x: number) => ({ x: clean(x), y: valueAt(p.kind === "line" ? p : q, x) });
  if (a === 0) {
    if (b === 0) return { at: c === 0 ? "all" : [], touch: false };
    return { at: [point(-c / b)], touch: false };
  }
  const D = clean(b * b - 4 * a * c);
  if (D < 0) return { at: [], touch: false };
  if (D === 0) return { at: [point(-b / (2 * a))], touch: true };
  const xs = [-1, 1].map((s) => (-b + s * Math.sqrt(D)) / (2 * a)).sort((x, y) => x - y);
  return { at: xs.map(point), touch: false };
}

// ---------- labels at the curves ----------

export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  anchor: "start" | "end";
}
interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** Places each curve's label beside it, near the edge of the picture, where it
 *  covers no other label and, if there is room, no curve. A text without room
 *  is replaced by the name. `size` is the height of the letters, `keepOff` are
 *  the points to drag. */
export function placeLabels(view: View, curves: Curve[], textOf: (c: Curve) => string, size: number, keepOff: Point[] = []): Label[] {
  const w = (view.x[1] - view.x[0]) * unitOf(view);
  const h = (view.y[1] - view.y[0]) * unitOf(view);
  const placed: Box[] = keepOff.map((p) => {
    const { x, y } = toPx(view, p);
    return { l: x - 12, r: x + 12, t: y - 14, b: y + 14 };
  });
  const onCurve = (b: Box) =>
    curves.some((c) => {
      // steep curves pass between two samples: then they change sides
      let before: number | null = null;
      for (let x = b.l; x <= b.r; x += 6) {
        const y = toPx(view, { x: 0, y: valueAt(c, x / unitOf(view) + view.x[0]) }).y;
        const side = y < b.t ? -1 : y > b.b ? 1 : 0;
        if (side === 0 || (before !== null && side !== before)) return true;
        before = side;
      }
      return false;
    });

  const find = (c: Curve, text: string): Label | null => {
    const width = text.length * size * 0.56;
    let second: { label: Label; box: Box } | null = null;
    for (const side of [1, -1]) {
      for (let i = 4; i <= 50; i++) {
        const px = side > 0 ? w - (i * w) / 100 : (i * w) / 100;
        const p = toPx(view, { x: 0, y: valueAt(c, px / unitOf(view) + view.x[0]) });
        if (p.y < 4 || p.y > h - 4) continue;
        for (const to of [side, -side]) {
          for (const dy of [size * 0.35, -size * 0.45, size * 1.15]) {
            const x = px + to * 14;
            const y = p.y + dy;
            const box = { l: to > 0 ? x : x - width, r: to > 0 ? x + width : x, t: y - size * 0.85, b: y + size * 0.3 };
            if (box.l < 4 || box.r > w - 4 || box.t < 4 || box.b > h - 4) continue;
            if (placed.some((o) => box.l < o.r + 6 && box.r > o.l - 6 && box.t < o.b && box.b > o.t)) continue;
            const label: Label = { id: c.id, text, x, y, anchor: to > 0 ? "start" : "end" };
            if (!onCurve(box)) {
              placed.push(box);
              return label;
            }
            second ??= { label, box };
          }
        }
      }
    }
    if (second && text === nameText(c.id)) placed.push(second.box);
    return second && text === nameText(c.id) ? second.label : null;
  };
  return curves.flatMap((c) => find(c, textOf(c)) ?? find(c, nameText(c.id)) ?? []);
}

// ---------- the link ----------

const START: LinesSettings = {
  funcs: addFunc(addFunc([], "parabola"), "line").map((f) => (f.curve.kind === "line" ? { ...f, curve: { ...f.curve, b: 2 } } : f)),
  zoom: 6,
  points: false,
  formulas: false,
  table: null,
};
export const startLines = (): LinesSettings => START;

export const isLinesLink = (search: string) => new URLSearchParams(search).get("tab") === "lines";

/** /graph?tab=lines&fn=f:parabola,1,0,4:open&fn=g:line,1,4&zoom=12
 *  A function that cannot be read is left out. */
export function readLines(search: string): LinesSettings {
  const q = new URLSearchParams(search);
  const funcs: Func[] = [];
  for (const text of q.getAll("fn")) {
    const [id, curveText, ...flags] = text.split(":");
    if (!NAMES.includes(id) || funcs.some((f) => f.curve.id === id)) continue;
    const curve = readCurve(curveText, id, viewOf(ZOOMS[ZOOMS.length - 1]));
    if (!curve) continue;
    const form: Form = curveText.startsWith("general,") ? "general" : flags.includes("zeros") && curve.kind === "parabola" ? "zeros" : "vertex";
    funcs.push({ curve, form, open: flags.includes("open"), hidden: flags.includes("hidden") });
  }
  const zoom = Number(q.get("zoom") ?? 6);
  const table = q.get("table") ?? "";
  const view = viewOf(ZOOMS.includes(zoom) ? zoom : 6);
  return {
    funcs: funcs.length ? funcs : START.funcs,
    zoom: view.x[1],
    points: q.get("points") === "1",
    formulas: q.get("formulas") === "1",
    table: /^-?\d+$/.test(table) && inside(Number(table), tableStarts(view.x)) ? Number(table) : null,
  };
}

export function writeLines(s: LinesSettings): string {
  const fns = s.funcs.map((f) => {
    const flags = `${f.form === "zeros" ? ":zeros" : ""}${f.open ? ":open" : ""}${f.hidden ? ":hidden" : ""}`;
    return `&fn=${f.curve.id}:${writeCurve(f.curve, f.form)}${flags}`;
  });
  return `?tab=lines${fns.join("")}${s.zoom === 6 ? "" : `&zoom=${s.zoom}`}${s.points ? "&points=1" : ""}${s.formulas ? "&formulas=1" : ""}${s.table === null ? "" : `&table=${s.table}`}`;
}
