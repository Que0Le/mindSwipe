import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { limits, num, type Curve, type GraphSpec } from "../../graphSpec";
import { valuesOf, zeros } from "../../graphForms";
import { fromPx, handleForm, inside, scaleOf, ticks, toPx, unitOf, valueAt, WIDTH, type Handle, type HandleId, type Point } from "../../graphMath";

// What every graph is made of: the grid, the numbers, the handles.

type View = Pick<GraphSpec, "x" | "y">;

export const sizeOf = (view: View) => ({ w: WIDTH, h: (view.y[1] - view.y[0]) * unitOf(view) });

/** The axes; at the edge when 0 is not in the picture. */
const zeroOf = (view: View) =>
  toPx(view, {
    x: Math.min(view.x[1], Math.max(view.x[0], 0)),
    y: Math.min(view.y[1], Math.max(view.y[0], 0)),
  });

/** Grid and axes, under the curves. */
export function GraphGrid({ view }: { view: View }) {
  const { w, h } = sizeOf(view);
  const zero = zeroOf(view);
  return (
    <>
      <g className="gv-grid">
        {ticks(view.x).map((n) => (
          <line key={n} x1={toPx(view, { x: n, y: 0 }).x} x2={toPx(view, { x: n, y: 0 }).x} y1={0} y2={h} />
        ))}
        {ticks(view.y).map((n) => (
          <line key={n} y1={toPx(view, { x: 0, y: n }).y} y2={toPx(view, { x: 0, y: n }).y} x1={0} x2={w} />
        ))}
      </g>
      <g className="gv-axes">
        <path d={`M0 ${zero.y}H${w}M${w - 12} ${zero.y - 7}l12 7l-12 7`} />
        <path d={`M${zero.x} ${h}V0M${zero.x - 7} 12l7 -12l7 12`} />
      </g>
    </>
  );
}

/** The numbers and names of the axes; inside a <g className="gv-text">. */
export function AxisText({ view }: { view: View }) {
  const { w, h } = sizeOf(view);
  const zero = zeroOf(view);
  const s = scaleOf(view);
  // not 0, and not under the arrow
  const shown = ([from, to]: [number, number]) => ticks([from, to]).filter((n) => n !== 0 && n <= to - 0.5 * s && n >= from + 0.3 * s);
  return (
    <>
      {shown(view.x).map((n) => (
        <text key={n} x={toPx(view, { x: n, y: 0 }).x} y={Math.min(zero.y + 24, h - 6)} textAnchor="middle">
          {num(n)}
        </text>
      ))}
      {shown(view.y).map((n) => (
        <text key={n} x={Math.max(zero.x - 10, 28)} y={toPx(view, { x: 0, y: n }).y + 7} textAnchor="end">
          {num(n)}
        </text>
      ))}
      <text className="gv-axis" x={w - 10} y={zero.y - 16} textAnchor="end">
        x
      </text>
      <text className="gv-axis" x={zero.x + 16} y={20}>
        y
      </text>
    </>
  );
}

/** Zeros, the vertex and where the curve meets the y-axis, in the picture. */
export function keyPoints(view: View, c: Curve): Point[] {
  const z = zeros(c);
  const all: Point[] = [{ x: 0, y: valueAt(c, 0) }, ...(z === "all" ? [] : z.map((x) => ({ x, y: 0 })))];
  if (c.kind === "parabola" && c.a !== 0) all.push({ x: c.d, y: c.e });
  return all.filter((p) => inside(p.x, view.x) && inside(p.y, view.y));
}

export function Dots({ view, at, r }: { view: View; at: Point[]; r: number }) {
  return (
    <>
      {at.map((p, i) => {
        const { x, y } = toPx(view, p);
        return <circle key={i} cx={x} cy={y} r={r} />;
      })}
    </>
  );
}

/** Where a pointer is on the graph. Only the handles hold the page still;
 *  everywhere else a finger scrolls. (touch-action alone is not enough inside
 *  an SVG in every browser.) */
export function useSurface(view: View): { svg: RefObject<SVGSVGElement>; pointer: (e: PointerEvent) => Point } {
  const svg = useRef<SVGSVGElement>(null);
  const { w, h } = sizeOf(view);
  useEffect(() => {
    const el = svg.current;
    const hold = (e: TouchEvent) => {
      if ((e.target as Element).closest(".gv-handle")) e.preventDefault();
    };
    el?.addEventListener("touchstart", hold, { passive: false });
    return () => el?.removeEventListener("touchstart", hold);
  }, []);
  const pointer = (e: PointerEvent): Point => {
    const r = svg.current!.getBoundingClientRect();
    return fromPx(view, { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h });
  };
  return { svg, pointer };
}

/** A handle's name for screen readers. */
function handleLabel(id: HandleId, c: Curve): string {
  if (id === "x1") return "Left zero";
  if (id === "x2") return "Right zero";
  if (id === "c") return "Where the graph meets the y-axis";
  if (id === "shape") return c.kind === "line" ? "Slope" : "Width";
  return c.kind === "line" ? "Where the line meets the y-axis" : "Vertex";
}

/** The half of a finger a handle catches, in picture units. */
const GRAB = 38;

/** A point to drag. `drawn`: where it is on the way there. */
export function Grip(props: {
  view: View;
  curve: Curve;
  handle: Handle;
  drawn: Point;
  /** The function's name, when there are several. */
  of?: string;
  onDown: (e: PointerEvent) => void;
  onKey: (e: KeyboardEvent) => void;
}) {
  const { view, curve, handle: g, drawn, of, onDown, onKey } = props;
  const at = toPx(view, drawn);
  const p = g.params[g.params.length - 1];
  const [min, max] = limits(view, p);
  const v = valuesOf(curve, handleForm(g.id));
  return (
    <g
      className={`gv-handle gv-${g.id}`}
      role="slider"
      tabIndex={0}
      aria-label={`${handleLabel(g.id, curve)}${of ? ` of ${of}` : ""}`}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={v[p]}
      aria-valuetext={g.params.map((q) => num(v[q]!)).join(", ")}
      onPointerDown={onDown}
      onKeyDown={onKey}
    >
      <circle className="gv-grab" cx={at.x} cy={at.y} r={GRAB} />
      {g.id !== "shape" ? (
        <circle className="gv-dot" cx={at.x} cy={at.y} r={12} />
      ) : (
        <rect className="gv-dot" x={at.x - 10} y={at.y - 10} width={20} height={20} rx={3} />
      )}
    </g>
  );
}
