import { useEffect, useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { formula, getParam, limits, num, stepOf, type Curve, type GraphSpec, type Param } from "../../graphSpec";
import {
  curvePath,
  dragTo,
  fromPx,
  handles,
  inside,
  labelPoint,
  snap,
  ticks,
  toPx,
  UNIT,
  valueAt,
  zeros,
  type Handle,
  type HandleId,
  type Point,
} from "../../graphMath";
import { useGlide } from "./useGlide";

interface Props {
  spec: GraphSpec;
  /** Called with the new values while a handle is moved. Left out: a still picture. */
  onMove?: (patch: Partial<Record<Param, number>>) => void;
  /** A curve to compare with, drawn faint and dashed. */
  copy?: Curve | null;
  /** Leaves the curves of the spec out (the copy stays). */
  hidden?: boolean;
  /** Marks zeros, the vertex and where the curve meets the y-axis. */
  points?: boolean;
  /** Dots on the first curve at these x (its table of values). */
  marks?: number[];
}

/** The half of a finger a handle catches, in picture units. */
const GRAB = 38;

function keyPoints(spec: GraphSpec, c: Curve): Point[] {
  const z = zeros(c);
  const all: Point[] = [{ x: 0, y: valueAt(c, 0) }, ...(z === "all" ? [] : z.map((x) => ({ x, y: 0 })))];
  if (c.kind === "parabola" && c.a !== 0) all.push({ x: c.d, y: c.e });
  return all.filter((p) => inside(p.x, spec.x) && inside(p.y, spec.y));
}

/** A graph: grid, axes, curves, and handles to drag (docs/GRAPH.md). Sizes are
 *  in picture units, so text and handles grow with the picture. */
export default function GraphView({ spec, onMove, copy, hidden = false, points = false, marks = [] }: Props) {
  const clip = useId();
  const svg = useRef<SVGSVGElement>(null);
  // the handle being dragged, and how far from its middle it was caught
  const drag = useRef<{ id: HandleId; dx: number; dy: number } | null>(null);
  const w = (spec.x[1] - spec.x[0]) * UNIT;
  const h = (spec.y[1] - spec.y[0]) * UNIT;
  const curve = spec.curves[0];
  // what is drawn follows the values a moment later
  const { shown, trail } = useGlide(curve, hidden);
  const drawn = [shown, ...spec.curves.slice(1)];
  const grips = onMove && !hidden ? handles(spec) : [];
  const gripsDrawn = handles({ ...spec, curves: drawn });

  // Only the handles hold the page still; everywhere else a finger scrolls.
  // (touch-action alone is not enough inside an SVG in every browser.)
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
    return fromPx(spec, { x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h });
  };

  const onDown = (e: PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || drag.current) return;
    const at = pointer(e);
    // the two can overlap: the nearer one is meant
    const far = (g: Handle) => Math.hypot(g.x - at.x, g.y - at.y);
    const grip = grips.reduce((a, b) => (far(b) < far(a) ? b : a));
    drag.current = { id: grip.id, dx: grip.x - at.x, dy: grip.y - at.y };
    svg.current!.setPointerCapture(e.pointerId);
  };
  const onDrag = (e: PointerEvent) => {
    if (!drag.current || !onMove) return;
    const at = pointer(e);
    const { id, dx, dy } = drag.current;
    onMove(dragTo(spec, id, { x: at.x + dx, y: at.y + dy }));
  };
  const onDrop = () => {
    drag.current = null;
  };

  const onKey = (e: KeyboardEvent, g: Handle) => {
    const across = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const up = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (!across && !up) return;
    e.preventDefault();
    // left and right move the vertex; any other handle only goes up and down
    const p = g.params.includes("d") && across ? "d" : g.params.find((q) => q !== "d");
    if (p) onMove?.({ [p]: snap(spec, p, getParam(curve, p) + (across || up) * stepOf(spec, p)) });
  };

  // the axes; at the edge when 0 is not in the picture
  const zero = toPx(spec, {
    x: Math.min(spec.x[1], Math.max(spec.x[0], 0)),
    y: Math.min(spec.y[1], Math.max(spec.y[0], 0)),
  });
  const xs = ticks(spec.x);
  const ys = ticks(spec.y);
  const name = (c: Curve, side: "left" | "right") => {
    const at = labelPoint(spec, c, side);
    if (!at) return null;
    const p = toPx(spec, at);
    // outside the curve; the copy's name on the side with more room next to f
    const room = (x: number) => Math.abs(valueAt(shown, x) - at.y);
    const right = side === "right" || (!hidden && room(at.x + 0.5) > room(at.x - 0.5));
    // below a curve that rises on that side, above one that falls
    const rises = valueAt(c, at.x + (right ? 0.5 : -0.5)) > at.y;
    return (
      <text className="gv-name" x={p.x + (right ? 16 : -16)} y={p.y + (rises ? 22 : -8)} textAnchor={right ? "start" : "end"}>
        {c.id}
      </text>
    );
  };

  const says = [
    ...(hidden ? [] : spec.curves.map((c) => `${c.id}(x) = ${formula(c)}`)),
    ...(copy ? [`for comparison ${copy.id}(x) = ${formula(copy)}`] : []),
  ].join("; ");

  return (
    <svg
      ref={svg}
      className="gv"
      viewBox={`0 0 ${w} ${h}`}
      role={grips.length ? "group" : "img"}
      aria-label={`Graph${says ? `: ${says}` : ", hidden"}`}
      onPointerMove={onDrag}
      onPointerUp={onDrop}
      onPointerCancel={onDrop}
      onLostPointerCapture={onDrop}
    >
      <clipPath id={clip}>
        <rect width={w} height={h} />
      </clipPath>
      <g className="gv-grid">
        {xs.map((n) => (
          <line key={n} x1={toPx(spec, { x: n, y: 0 }).x} x2={toPx(spec, { x: n, y: 0 }).x} y1={0} y2={h} />
        ))}
        {ys.map((n) => (
          <line key={n} y1={toPx(spec, { x: 0, y: n }).y} y2={toPx(spec, { x: 0, y: n }).y} x1={0} x2={w} />
        ))}
      </g>
      <g className="gv-axes">
        <path d={`M0 ${zero.y}H${w}M${w - 12} ${zero.y - 7}l12 7l-12 7`} />
        <path d={`M${zero.x} ${h}V0M${zero.x - 7} 12l7 -12l7 12`} />
      </g>

      <g clipPath={`url(#${clip})`}>
        {copy && <path className="gv-curve gv-copy" d={curvePath(spec, copy)} />}
        {trail && !hidden && <path className={`gv-curve gv-trail ${trail.fading ? "fading" : ""}`} d={curvePath(spec, trail.curve)} />}
        {!hidden && drawn.map((c, i) => <path key={`${c.id} ${c.kind}`} className={`gv-curve gv-c${i}`} d={curvePath(spec, c)} />)}
      </g>

      <g className="gv-text" aria-hidden="true">
        {xs.map((n) =>
          // not 0, and not under the arrow
          n === 0 || n > spec.x[1] - 0.5 || n < spec.x[0] + 0.3 ? null : (
            <text key={n} x={toPx(spec, { x: n, y: 0 }).x} y={Math.min(zero.y + 24, h - 6)} textAnchor="middle">
              {num(n)}
            </text>
          )
        )}
        {ys.map((n) =>
          n === 0 || n > spec.y[1] - 0.5 || n < spec.y[0] + 0.3 ? null : (
            <text key={n} x={Math.max(zero.x - 10, 28)} y={toPx(spec, { x: 0, y: n }).y + 7} textAnchor="end">
              {num(n)}
            </text>
          )
        )}
        <text className="gv-axis" x={w - 10} y={zero.y - 16} textAnchor="end">
          x
        </text>
        <text className="gv-axis" x={zero.x + 16} y={20}>
          y
        </text>
        {copy && name(copy, "left")}
        {!hidden && drawn.map((c) => <g key={c.id}>{name(c, "right")}</g>)}
      </g>

      {!hidden && (
        <g className="gv-marks" aria-hidden="true">
          {marks
            .map((x) => ({ x, y: valueAt(shown, x) }))
            .filter((p) => inside(p.x, spec.x) && inside(p.y, spec.y))
            .map((p) => {
              const at = toPx(spec, p);
              return <circle key={p.x} cx={at.x} cy={at.y} r={6} />;
            })}
        </g>
      )}
      {points && !hidden && (
        <g className="gv-points" aria-hidden="true">
          {keyPoints(spec, shown).map((p, i) => {
            const at = toPx(spec, p);
            return <circle key={i} cx={at.x} cy={at.y} r={7} />;
          })}
        </g>
      )}

      {grips.map((g) => {
        const at = toPx(spec, gripsDrawn.find((d) => d.id === g.id) ?? g);
        const p = g.params[g.params.length - 1];
        const [min, max] = limits(spec, p);
        const label =
          g.id === "shape" ? (curve.kind === "line" ? "Slope" : "Width") : curve.kind === "line" ? "Where the line meets the y-axis" : "Vertex";
        return (
          <g
            key={g.id}
            className={`gv-handle gv-${g.id}`}
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={getParam(curve, p)}
            aria-valuetext={g.params.map((q) => `${q} = ${num(getParam(curve, q))}`).join(", ")}
            onPointerDown={onDown}
            onKeyDown={(e) => onKey(e, g)}
          >
            <circle className="gv-grab" cx={at.x} cy={at.y} r={GRAB} />
            {g.id === "place" ? (
              <circle className="gv-dot" cx={at.x} cy={at.y} r={12} />
            ) : (
              <rect className="gv-dot" x={at.x - 10} y={at.y - 10} width={20} height={20} rx={3} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
