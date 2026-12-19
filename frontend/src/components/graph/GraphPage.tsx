import { useEffect, useRef, useState } from "react";
import { navigate } from "../../nav";
import TopBar from "../TopBar";
import GraphView from "./GraphView";
import { usePresenting } from "../classroom/usePresenting";
import { renderMath } from "../../math";
import { approx, limits, num, PARAMS, stepOf, type Curve, type CurveKind, type GraphSpec } from "../../graphSpec";
import { TABLE_COLUMNS, tableStarts, tableXs, valueAt } from "../../graphMath";
import { change, equationTex, formFor, FORMS, valuesOf, zeros, type Form, type FormParam } from "../../graphForms";
import { readLink, startCurve, writeLink, type GraphSettings } from "../../graphLink";

const VIEW = { x: [-6, 6], y: [-6, 6] } satisfies Pick<GraphSpec, "x" | "y">;
const KINDS: CurveKind[] = ["line", "parabola"];
const KIND_NAME: Record<CurveKind, string> = { line: "Line", parabola: "Parabola" };
/** The forms by their school names, and what each one shows at a glance. */
const FORM: Record<Form, { name: string; general: string; hint: string }> = {
  general: { name: "Allgemeine Form", general: "y = ax^2 + bx + c", hint: "c is where the graph meets the y-axis. Zeros: pq or abc formula." },
  vertex: { name: "Scheitelpunktform", general: "y = a(x - x_s)^2 + y_s", hint: "Vertex S(xₛ | yₛ). Mind the opposite sign in the bracket." },
  zeros: { name: "Nullstellenform", general: "y = a(x - x_1)(x - x_2)", hint: "Zeros x₁ and x₂. Mind the opposite signs in the brackets." },
};
/** A slider's name and what it does. */
const SLIDER: Record<FormParam, { tex: string; what: string }> = {
  m: { tex: "m", what: "slope" },
  b: { tex: "b", what: "up and down" },
  a: { tex: "a", what: "wide, narrow, upside down" },
  d: { tex: "x_s", what: "vertex left and right" },
  e: { tex: "y_s", what: "vertex up and down" },
  c: { tex: "c", what: "up and down" },
  x1: { tex: "x_1", what: "left zero" },
  x2: { tex: "x_2", what: "right zero" },
};
const B_OF_PARABOLA = "slope where it meets the y-axis";
/** The address follows this long after the last change: browsers limit how
 *  often it may change. */
const LINK_MS = 300;

function Tex({ tex }: { tex: string }) {
  return <span dangerouslySetInnerHTML={{ __html: renderMath(tex, false) }} />;
}

const point = (x: number, y: number) => `(${approx(x)} | ${approx(y)})`;

/** Zeros, vertex and y-intercept in words, as they are written in class. */
function KeyPoints({ c }: { c: Curve }) {
  const z = zeros(c);
  return (
    <dl className="gp-points">
      {c.kind === "parabola" && c.a !== 0 && (
        <div>
          <dt>Vertex</dt>
          <dd>{point(c.d, c.e)}</dd>
        </div>
      )}
      <div>
        <dt>Zeros</dt>
        <dd>{z === "all" ? "every x" : z.length === 0 ? "none" : z.map(approx).join(" and ")}</dd>
      </div>
      <div>
        <dt>Meets the y-axis at</dt>
        <dd>{point(0, valueAt(c, 0))}</dd>
      </div>
    </dl>
  );
}

/** The table of values. The arrows move it along the x-axis; a hidden graph's
 *  values are question marks. */
function ValueTable(props: { f: Curve; g: Curve | null; hidden: boolean; first: number; onFirst: (first: number) => void }) {
  const { f, g, hidden, first, onFirst } = props;
  const [min, max] = tableStarts(VIEW.x);
  const xs = tableXs(first);
  // said once below: the cells have no room for an ≈
  const rounded = [...(hidden ? [] : [f]), ...(g ? [g] : [])].some((c) => xs.some((x) => approx(valueAt(c, x)).startsWith("≈")));
  const row = (c: Curve, off: boolean) => (
    <tr className={c.id === "g" ? "gp-faint" : undefined}>
      <th scope="row">
        <Tex tex={`${c.id}(x)`} />
      </th>
      {xs.map((x) => {
        const text = off ? "?" : num(valueAt(c, x), 2);
        return (
          <td key={x}>
            <Changed text={text} />
          </td>
        );
      })}
    </tr>
  );
  return (
    <div className="gp-table">
      <button className="btn-ghost btn-sm" aria-label="Smaller x" disabled={first <= min} onClick={() => onFirst(first - 1)}>
        ‹
      </button>
      <div className="gp-table-scroll">
        <table aria-label={`Table of values, x from ${num(first)} to ${num(first + TABLE_COLUMNS - 1)}`}>
          <tbody>
            <tr>
              <th scope="row">
                <Tex tex="x" />
              </th>
              {xs.map((x) => (
                <th key={x} scope="col">
                  {num(x)}
                </th>
              ))}
            </tr>
            {row(f, hidden)}
            {g && row(g, false)}
          </tbody>
        </table>
      </div>
      <button className="btn-ghost btn-sm" aria-label="Larger x" disabled={first >= max} onClick={() => onFirst(first + 1)}>
        ›
      </button>
      {rounded && <small className="cls-muted">Rounded to 2 decimals</small>}
    </div>
  );
}

/** A value that lights up when it changes, then fades back (graph.css). */
function Changed({ text }: { text: string }) {
  const first = useRef(text);
  const lit = useRef(false);
  if (text !== first.current) lit.current = true;
  return (
    <span key={text} className={lit.current ? "gp-changed" : undefined}>
      {text}
    </span>
  );
}

/** A graph to play with and to show on the projector (docs/GRAPH.md). Needs no
 *  sign-in and saves nothing: the settings are in the address. */
export default function GraphPage({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<GraphSettings>(() => readLink(window.location.search, VIEW));
  const { curve, copy, form, points, predict, table } = s;
  // Predict first: the graph last shown, from the first change until Show.
  const [before, setBefore] = useState<Curve | null>(null);
  const hidden = before !== null;
  const [presenting, setPresenting] = usePresenting();
  const spec: GraphSpec = { v: 1, ...VIEW, curves: [curve], move: PARAMS[curve.kind] };

  const link = writeLink(s);
  useEffect(() => {
    if (window.location.search === link) return;
    const t = window.setTimeout(() => navigate(`/graph${link}`, true), LINK_MS);
    return () => window.clearTimeout(t);
  }, [link]);

  const move = (next: Curve) => {
    if (predict && !hidden) setBefore({ ...curve, id: "g" });
    setS((cur) => ({ ...cur, curve: next }));
  };
  const start = (kind: CurveKind) => {
    setBefore(null);
    setS((cur) => ({ ...cur, curve: startCurve(kind) }));
  };
  const faint = copy ?? before;
  const isParabola = curve.kind === "parabola";
  // No zeros, no factored form: shown in vertex form, with only the slider that
  // stays when the zeros are back.
  const written = formFor(curve, form);
  const lost = isParabola && written !== form;
  const values = valuesOf(curve, form);
  const sliders = (Object.keys(values) as FormParam[]).filter((p) => !lost || p === "a");

  return (
    <div className="cls gp">
      <TopBar
        onHome={onClose}
        onGraphPage
        navLabel="Graph"
        nav={
          <span className="cls-tab on" aria-current="page">
            Graph
          </span>
        }
      />
      <main className="cls-body">
        <div className="gp-page">
          <h1 className="sr-only">Graph of a function</h1>
          <div className="gp-head">
            <div className="cls-chips" role="radiogroup" aria-label="Function">
              {KINDS.map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={curve.kind === k}
                  className={`seg-chip ${curve.kind === k ? "on" : ""}`}
                  onClick={() => curve.kind !== k && start(k)}
                >
                  {KIND_NAME[k]}
                </button>
              ))}
            </div>
            <button
              className={`cls-present ${presenting ? "on" : ""}`}
              role="switch"
              aria-checked={presenting}
              title="For the projector: light colours, thick lines, large text"
              onClick={() => setPresenting(!presenting)}
            >
              <span className="cls-knob" />
              Presenting
            </button>
          </div>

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

            <div className="gp-sliders">
              {isParabola && (
                <div className="cls-chips" role="radiogroup" aria-label="Form">
                  {FORMS.map((f) => (
                    <button
                      key={f}
                      role="radio"
                      aria-checked={form === f}
                      className={`seg-chip ${form === f ? "on" : ""}`}
                      onClick={() => setS({ ...s, form: f })}
                    >
                      {FORM[f].name}
                    </button>
                  ))}
                </div>
              )}
              <p className="cls-muted gp-general">
                <Tex tex={isParabola ? FORM[form].general : "y = mx + b"} />
                {isParabola && <small>{FORM[form].hint}</small>}
              </p>
              {lost && (
                <p className="cls-notice gp-lost" role="status">
                  {curve.a === 0 ? "With a = 0 this is no parabola." : "No zeros, so there is no Nullstellenform. Drag the vertex across the x-axis."}
                </p>
              )}
              {sliders.map((p) => {
                const [min, max] = limits(VIEW, p);
                const value = values[p]!;
                const { tex } = SLIDER[p];
                const what = isParabola && p === "b" ? B_OF_PARABOLA : SLIDER[p].what;
                return (
                  <label key={p} className="gp-slider">
                    <span className="gp-param">
                      <Tex tex={tex} />
                    </span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={stepOf(spec, p)}
                      value={value}
                      aria-label={`${tex.replace("_", "")}: ${what}`}
                      disabled={p === "b" && isParabola && curve.a === 0}
                      aria-valuetext={num(value)}
                      onChange={(e) => move(change(curve, form, { [p]: Number(e.target.value) }))}
                    />
                    <output>
                      <Changed text={num(value)} />
                    </output>
                    <small className="cls-muted">{what}</small>
                  </label>
                );
              })}
            </div>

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
              <button className="btn-ghost btn-sm" onClick={() => start(curve.kind)}>
                Reset
              </button>
            </div>
            {table !== null && <ValueTable f={curve} g={faint} hidden={hidden} first={table} onFirst={(first) => setS({ ...s, table: first })} />}
            {points && !hidden && <KeyPoints c={curve} />}
          </div>
        </div>
      </main>
    </div>
  );
}
