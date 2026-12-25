import { useState } from "react";
import GraphView from "./GraphView";
import { Controls, KeyPoints, Tex, useLink, ValueTable } from "./GraphParts";
import { PARAMS, type Curve, type GraphSpec } from "../../graphSpec";
import { tableXs } from "../../graphMath";
import { equationTex } from "../../graphForms";
import { startCurve, writeLink, type GraphSettings } from "../../graphLink";

export const VIEW = { x: [-6, 6], y: [-6, 6] } satisfies Pick<GraphSpec, "x" | "y">;

/** One line or one parabola to play with. */
export default function SingleGraph({ s, onChange: setS }: { s: GraphSettings; onChange: (s: GraphSettings) => void }) {
  const { curve, copy, form, points, predict, table } = s;
  // Predict first: the graph last shown, from the first change until Show.
  const [before, setBefore] = useState<Curve | null>(null);
  const hidden = before !== null;
  const spec: GraphSpec = { v: 1, ...VIEW, curves: [curve], move: PARAMS[curve.kind] };

  useLink(writeLink(s));

  const move = (next: Curve) => {
    if (predict && !hidden) setBefore({ ...curve, id: "g" });
    setS({ ...s, curve: next });
  };
  const faint = copy ?? before;

  return (
    <>
      <div className="gp-graph">
        <GraphView spec={spec} onMove={move} form={form} copy={faint} hidden={hidden} points={points} marks={table === null ? [] : tableXs(table)} />
      </div>

      <div className="gp-side">
        <div className="gp-formulas">
          <p className="gp-formula" aria-live="polite">
            <i className="gp-key" aria-hidden="true" />
            <Tex tex={equationTex(curve, form)} />
          </p>
          {faint && (
            <p className="gp-formula gp-faint">
              <i className="gp-key gp-key-copy" aria-hidden="true" />
              <Tex tex={equationTex(faint, form)} />
            </p>
          )}
        </div>

        {hidden && (
          <div className="cls-notice gp-predict" role="status">
            <span>Where is the graph of f now?</span>
            <button className="btn-primary" onClick={() => setBefore(null)}>
              Show
            </button>
          </div>
        )}

        <Controls curve={curve} form={form} view={VIEW} onForm={(f) => setS({ ...s, form: f })} onMove={move} />

        <div className="cls-actions">
          {copy ? (
            <button className="btn-secondary btn-sm" onClick={() => setS({ ...s, copy: null })}>
              Remove copy
            </button>
          ) : (
            <button className="btn-secondary btn-sm" disabled={hidden} onClick={() => setS({ ...s, copy: { ...curve, id: "g" } })}>
              Keep a copy
            </button>
          )}
          <button
            className="btn-secondary btn-sm"
            aria-pressed={predict}
            title="Hides the graph while you change it, until you press Show"
            onClick={() => {
              setBefore(null);
              setS({ ...s, predict: !predict });
            }}
          >
            Predict first
          </button>
          <button className="btn-secondary btn-sm" aria-pressed={points} onClick={() => setS({ ...s, points: !points })}>
            Key points
          </button>
          <button
            className="btn-secondary btn-sm"
            aria-pressed={table !== null}
            onClick={() => setS({ ...s, table: table === null ? -3 : null })}
          >
            Table
          </button>
          <button
            className="btn-ghost btn-sm"
            onClick={() => {
              setBefore(null);
              setS({ ...s, curve: startCurve(curve.kind) });
            }}
          >
            Reset
          </button>
        </div>
        {table !== null && (
          <ValueTable
            rows={[{ curve, hidden }, ...(faint ? [{ curve: faint, faint: true }] : [])]}
            range={VIEW.x}
            first={table}
            onFirst={(first) => setS({ ...s, table: first })}
          />
        )}
        {points && !hidden && <KeyPoints c={curve} />}
      </div>
    </>
  );
}
