import { useEffect, useRef } from "react";
import { navigate } from "../../nav";
import { renderMath } from "../../math";
import { approx, limits, num, stepOf, type Curve, type GraphSpec, type Range } from "../../graphSpec";
import { TABLE_COLUMNS, tableStarts, tableXs, valueAt } from "../../graphMath";
import { change, formFor, FORMS, nameTex, valuesOf, zeros, type Form, type FormParam } from "../../graphForms";

// What the tabs of the graph page share: sliders, table, key points.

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

/** Keeps the settings in the address. */
export function useLink(link: string) {
  useEffect(() => {
    if (window.location.search === link) return;
    const t = window.setTimeout(() => navigate(`/graph${link}`, true), LINK_MS);
    return () => window.clearTimeout(t);
  }, [link]);
}

export function Tex({ tex }: { tex: string }) {
  return <span dangerouslySetInnerHTML={{ __html: renderMath(tex, false) }} />;
}

export const pointText = (x: number, y: number) => `(${approx(x)} | ${approx(y)})`;

/** Zeros, vertex and y-intercept in words, as they are written in class. */
export function KeyPoints({ c }: { c: Curve }) {
  const z = zeros(c);
  return (
    <dl className="gp-points">
      {c.kind === "parabola" && c.a !== 0 && (
        <div>
          <dt>Vertex</dt>
          <dd>{pointText(c.d, c.e)}</dd>
        </div>
      )}
      <div>
        <dt>Zeros</dt>
        <dd>{z === "all" ? "every x" : z.length === 0 ? "none" : z.map(approx).join(" and ")}</dd>
      </div>
      <div>
        <dt>Meets the y-axis at</dt>
        <dd>{pointText(0, valueAt(c, 0))}</dd>
      </div>
    </dl>
  );
}

export interface TableRow {
  curve: Curve;
  /** Its graph is hidden: question marks. */
  hidden?: boolean;
  /** A copy to compare with. */
  faint?: boolean;
}

/** The table of values. The arrows move it along the x-axis. */
export function ValueTable({ rows, range, first, onFirst }: { rows: TableRow[]; range: Range; first: number; onFirst: (first: number) => void }) {
  const [min, max] = tableStarts(range);
  const xs = tableXs(first);
  // said once below: the cells have no room for an ≈
  const rounded = rows.some((r) => !r.hidden && xs.some((x) => approx(valueAt(r.curve, x)).startsWith("≈")));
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
            {rows.map(({ curve: c, hidden, faint }) => (
              <tr key={c.id} className={faint ? "gp-faint" : undefined}>
                <th scope="row">
                  <Tex tex={`${nameTex(c.id)}(x)`} />
                </th>
                {xs.map((x) => (
                  <td key={x}>
                    <Changed text={hidden ? "?" : num(valueAt(c, x), 2)} />
                  </td>
                ))}
              </tr>
            ))}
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

/** The sliders of one function, and for a parabola the choice of its form.
 *  `stretch`: a value outside the window makes its slider longer. */
export function Controls(props: {
  curve: Curve;
  form: Form;
  view: Pick<GraphSpec, "x" | "y">;
  stretch?: boolean;
  onForm: (form: Form) => void;
  onMove: (next: Curve) => void;
}) {
  const { curve, form, view, stretch, onForm, onMove } = props;
  const isParabola = curve.kind === "parabola";
  // No zeros, no factored form: shown in vertex form, with only the slider that
  // stays when the zeros are back.
  const lost = isParabola && formFor(curve, form) !== form;
  const values = valuesOf(curve, form);
  const sliders = (Object.keys(values) as FormParam[]).filter((p) => !lost || p === "a");
  return (
    <div className="gp-sliders">
      {isParabola && (
        <div className="cls-chips" role="radiogroup" aria-label="Form">
          {FORMS.map((f) => (
            <button key={f} role="radio" aria-checked={form === f} className={`seg-chip ${form === f ? "on" : ""}`} onClick={() => onForm(f)}>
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
        const value = values[p]!;
        const [from, to] = limits(view, p);
        const [min, max] = stretch ? [Math.min(from, Math.floor(value)), Math.max(to, Math.ceil(value))] : [from, to];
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
              step={stepOf({}, p)}
              value={value}
              aria-label={`${tex.replace("_", "")}: ${what}`}
              disabled={p === "b" && isParabola && curve.a === 0}
              aria-valuetext={num(value)}
              onChange={(e) => onMove(change(curve, form, { [p]: Number(e.target.value) }))}
            />
            <output>
              <Changed text={num(value)} />
            </output>
            <small className="cls-muted">{what}</small>
          </label>
        );
      })}
    </div>
  );
}
