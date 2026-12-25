import { useId, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { PARAMS, type Curve, type GraphSpec } from "../../graphSpec";
import { formula, isRounded } from "../../graphForms";
import { curvePath, handleForm, handles, inside, moveHandle, nudgeHandle, tableXs, valueAt, type Handle, type HandleId, type Point } from "../../graphMath";
import { lookOf, meet, nameText, placeLabels, type Func, type View } from "../../graphLines";
import { AxisText, Dots, GraphGrid, Grip, keyPoints, sizeOf, useSurface } from "./GraphFrame";
import { useGlide } from "./useGlide";

const specOf = (view: View, c: Curve): GraphSpec => ({ v: 1, ...view, curves: [c], move: PARAMS[c.kind] });

/** One function as it is drawn: a moment behind its values. */
function Gliding({ f, children }: { f: Func; children: (shown: Curve, trail: ReturnType<typeof useGlide>["trail"]) => ReactNode }) {
  const { shown, trail } = useGlide(f.curve, f.form, f.hidden);
  return f.hidden ? null : <g className={lookOf(f.curve.id)}>{children(shown, trail)}</g>;
}

/** Any number of functions in one graph. Those with an open card can be
 *  dragged. */
export default function LinesView(props: {
  view: View;
  funcs: Func[];
  points: boolean;
  formulas: boolean;
  /** The table's first x; its values are dots on the curves. */
  table: number | null;
  /** Larger letters need more room. */
  presenting: boolean;
  onMove: (id: string, next: Curve) => void;
}) {
  const { view, funcs, points, formulas, table, presenting, onMove } = props;
  const clip = useId();
  const { svg, pointer } = useSurface(view);
  // the handle being dragged, and how far from its middle it was caught
  const drag = useRef<{ name: string; id: HandleId; dx: number; dy: number } | null>(null);
  const { w, h } = sizeOf(view);
  const visible = funcs.filter((f) => !f.hidden);
  const curves = visible.map((f) => f.curve);
  const seen = (p: Point) => inside(p.x, view.x) && inside(p.y, view.y);

  const grips = visible.filter((f) => f.open).flatMap((f) => handles(specOf(view, f.curve), f.form).map((g) => ({ name: f.curve.id, g })));

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || drag.current) return;
    const at = pointer(e);
    // they can overlap, also those of two functions: the nearest one is meant
    const far = (g: Handle) => Math.hypot(g.x - at.x, g.y - at.y);
    const { name, g } = grips.reduce((a, b) => (far(b.g) < far(a.g) ? b : a));
    drag.current = { name, id: g.id, dx: g.x - at.x, dy: g.y - at.y };
    svg.current!.setPointerCapture(e.pointerId);
  };
  const onDrag = (e: PointerEvent) => {
    const f = funcs.find((f) => f.curve.id === drag.current?.name);
    if (!drag.current || !f) return;
    const at = pointer(e);
    const { id, dx, dy } = drag.current;
    const next = moveHandle(specOf(view, f.curve), id, handleForm(id), { x: at.x + dx, y: at.y + dy });
    drag.current.id = next.id;
    onMove(f.curve.id, next.curve);
  };
  const onDrop = () => {
    drag.current = null;
  };
  const onKey = (e: KeyboardEvent, c: Curve, g: Handle) => {
    const next = nudgeHandle(specOf(view, c), g, e.key);
    if (!next) return;
    e.preventDefault();
    onMove(c.id, next);
  };

  const text = (c: Curve) => {
    const { form } = funcs.find((f) => f.curve.id === c.id)!;
    return `${nameText(c.id)}(x) ${isRounded(c, form) ? "≈" : "="} ${formula(c, form)}`;
  };
  const size = presenting ? 26 : formulas ? 20 : 26;
  const labels = placeLabels(view, curves, formulas ? text : (c) => nameText(c.id), size, grips.map((g) => g.g));
  const meetings = !points
    ? []
    : curves.flatMap((c, i) =>
        curves.slice(0, i).flatMap((d) => {
          const { at } = meet(d, c);
          return at === "all" ? [] : at;
        })
      );

  return (
    <svg
      ref={svg}
      className="gv gl"
      viewBox={`0 0 ${w} ${h}`}
      role="group"
      aria-label={`Graph: ${curves.length ? curves.map(text).join("; ") : "empty"}`}
      onPointerMove={onDrag}
      onPointerUp={onDrop}
      onPointerCancel={onDrop}
      onLostPointerCapture={onDrop}
    >
      <clipPath id={clip}>
        <rect width={w} height={h} />
      </clipPath>
      <GraphGrid view={view} />
      <g className="gv-text" aria-hidden="true">
        <AxisText view={view} />
      </g>
      {funcs.map((f) => (
        <Gliding key={f.curve.id} f={f}>
          {(shown, trail) => (
            <g clipPath={`url(#${clip})`}>
              {trail && <path className={`gv-curve gv-trail ${trail.fading ? "fading" : ""}`} d={curvePath(view, trail.curve)} />}
              <path className="gv-curve" d={curvePath(view, shown)} />
            </g>
          )}
        </Gliding>
      ))}
      {/* all points above all curves */}
      {funcs.map((f) => (
        <Gliding key={f.curve.id} f={f}>
          {(shown) => {
            const drawn = handles(specOf(view, shown), f.form);
            return (
              <>
                {table !== null && (
                  <g className="gv-marks" aria-hidden="true">
                    <Dots view={view} r={6} at={tableXs(table).map((x) => ({ x, y: valueAt(shown, x) })).filter(seen)} />
                  </g>
                )}
                {points && (
                  <g className="gv-points" aria-hidden="true">
                    <Dots view={view} r={7} at={keyPoints(view, shown)} />
                  </g>
                )}
                {grips
                  .filter((o) => o.name === f.curve.id)
                  .map(({ g }) => (
                    <Grip
                      key={g.id}
                      view={view}
                      curve={f.curve}
                      handle={g}
                      drawn={drawn.find((d) => d.id === g.id) ?? g}
                      of={nameText(f.curve.id)}
                      onDown={onDown}
                      onKey={(e) => onKey(e, f.curve, g)}
                    />
                  ))}
              </>
            );
          }}
        </Gliding>
      ))}
      <g className="gl-meet" aria-hidden="true">
        <Dots view={view} r={9} at={meetings.filter(seen)} />
      </g>
      <g aria-hidden="true">
        {labels.map((l) => (
          <text key={l.id} className={`gl-label ${l.text === nameText(l.id) ? "name" : ""} ${lookOf(l.id)}`} fontSize={size} textAnchor={l.anchor} x={l.x} y={l.y}>
            {l.text}
          </text>
        ))}
      </g>
    </svg>
  );
}
