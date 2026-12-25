import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Curve, GraphSpec } from "../../graphSpec";
import { formula, type Form } from "../../graphForms";
import { curvePath, handleForm, handles, inside, labelPoint, moveHandle, nudgeHandle, toPx, valueAt, type Handle, type HandleId } from "../../graphMath";
import { AxisText, Dots, GraphGrid, Grip, keyPoints, sizeOf, useSurface } from "./GraphFrame";
import { useGlide } from "./useGlide";

interface Props {
  spec: GraphSpec;
  /** Called with the new curve while a handle is moved. Left out: a still picture. */
  onMove?: (next: Curve) => void;
  /** How a parabola is written; decides which points can be dragged. */
  form?: Form;
  /** A curve to compare with, drawn faint and dashed. */
  copy?: Curve | null;
  /** Leaves the curves of the spec out (the copy stays). */
  hidden?: boolean;
  /** Marks zeros, the vertex and where the curve meets the y-axis. */
  points?: boolean;
  /** Dots on the first curve at these x (its table of values). */
  marks?: number[];
}

/** A graph: grid, axes, curves, and handles to drag (docs/GRAPH.md). Sizes are
 *  in picture units, so text and handles grow with the picture. */
export default function GraphView({ spec, onMove, form = "vertex", copy, hidden = false, points = false, marks = [] }: Props) {
  const clip = useId();
  const { svg, pointer } = useSurface(spec);
  // the handle being dragged, and how far from its middle it was caught
  const drag = useRef<{ id: HandleId; dx: number; dy: number } | null>(null);
  const { w, h } = sizeOf(spec);
  const curve = spec.curves[0];
  // what is drawn follows the values a moment later
  const { shown, trail } = useGlide(curve, form, hidden);
  const drawn = [shown, ...spec.curves.slice(1)];
  const grips = onMove && !hidden ? handles(spec, form) : [];
  const gripsDrawn = handles({ ...spec, curves: drawn }, form);

  const onDown = (e: PointerEvent) => {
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
    const next = moveHandle(spec, id, handleForm(id), { x: at.x + dx, y: at.y + dy });
    drag.current.id = next.id;
    onMove(next.curve);
  };
  const onDrop = () => {
    drag.current = null;
  };

  const onKey = (e: KeyboardEvent, g: Handle) => {
    const next = nudgeHandle(spec, g, e.key);
    if (!next) return;
    e.preventDefault();
    onMove?.(next);
  };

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
    ...(hidden ? [] : spec.curves.map((c) => `${c.id}(x) = ${formula(c, form)}`)),
    ...(copy ? [`for comparison ${copy.id}(x) = ${formula(copy, form)}`] : []),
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
      <GraphGrid view={spec} />

      <g clipPath={`url(#${clip})`}>
        {copy && <path className="gv-curve gv-copy" d={curvePath(spec, copy)} />}
        {trail && !hidden && <path className={`gv-curve gv-trail ${trail.fading ? "fading" : ""}`} d={curvePath(spec, trail.curve)} />}
        {!hidden && drawn.map((c, i) => <path key={`${c.id} ${c.kind}`} className={`gv-curve gv-c${i}`} d={curvePath(spec, c)} />)}
      </g>

      <g className="gv-text" aria-hidden="true">
        <AxisText view={spec} />
        {copy && name(copy, "left")}
        {!hidden && drawn.map((c) => <g key={c.id}>{name(c, "right")}</g>)}
      </g>

      {!hidden && (
        <g className="gv-marks" aria-hidden="true">
          <Dots view={spec} r={6} at={marks.map((x) => ({ x, y: valueAt(shown, x) })).filter((p) => inside(p.x, spec.x) && inside(p.y, spec.y))} />
        </g>
      )}
      {points && !hidden && (
        <g className="gv-points" aria-hidden="true">
          <Dots view={spec} r={7} at={keyPoints(spec, shown)} />
        </g>
      )}

      {grips.map((g) => (
        <Grip key={g.id} view={spec} curve={curve} handle={g} drawn={gripsDrawn.find((d) => d.id === g.id) ?? g} onDown={onDown} onKey={(e) => onKey(e, g)} />
      ))}
    </svg>
  );
}
