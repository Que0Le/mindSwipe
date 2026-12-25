import LinesView from "./LinesView";
import { Controls, KeyPoints, pointText, Tex, useLink, ValueTable } from "./GraphParts";
import { equationTex } from "../../graphForms";
import { addFunc, fitZoom, lookOf, MAX_FUNCS, meet, nameText, startLines, tableFirst, viewOf, writeLines, ZOOMS, type Func, type LinesSettings } from "../../graphLines";
import type { Curve } from "../../graphSpec";

const ICON = {
  shown: "M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10zM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  hidden: "M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10zM3 17L17 3",
  copy: "M7 7h10v10H7zM13 7V3H3v10h4",
  remove: "M5 5l10 10M15 5L5 15",
  chevron: "M6 8l4 4 4-4",
};
function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Where the visible functions meet, in words. With many functions only those
 *  that do. */
function Meetings({ curves }: { curves: Curve[] }) {
  const pairs = curves.flatMap((q, i) => curves.slice(0, i).map((p) => ({ p, q, ...meet(p, q) })));
  const said = pairs.filter((m) => m.at.length > 0 || curves.length <= 3);
  if (said.length === 0) return null;
  return (
    <dl className="gp-points">
      {said.map(({ p, q, at, touch }) => (
        <div key={p.id + q.id}>
          <dt>
            {nameText(p.id)} and {nameText(q.id)} {touch ? "touch at" : "meet at"}
          </dt>
          <dd>{at === "all" ? "every x: the same graph" : at.length === 0 ? "no point" : at.map((s) => pointText(s.x, s.y)).join(" and ")}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Any number of lines and parabolas in one graph, each with its own card of
 *  sliders. Cards open and close one by one, so two can be shown at once. */
export default function LinesGraph({ s, onChange, presenting }: { s: LinesSettings; onChange: (s: LinesSettings) => void; presenting: boolean }) {
  const { funcs, zoom, points, formulas, table } = s;
  const view = viewOf(zoom);
  const visible = funcs.filter((f) => !f.hidden).map((f) => f.curve);
  const full = funcs.length >= MAX_FUNCS;
  useLink(writeLines(s));

  const set = (patch: Partial<LinesSettings>) => onChange({ ...s, ...patch });
  const setFunc = (id: string, patch: Partial<Func>) => set({ funcs: funcs.map((f) => (f.curve.id === id ? { ...f, ...patch } : f)) });
  const setZoom = (z: number) => set({ zoom: z, table: table === null ? null : tableFirst(table, viewOf(z)) });
  const at = ZOOMS.indexOf(zoom);

  return (
    <>
      <div className="gp-graph gl-graph">
        <LinesView view={view} funcs={funcs} points={points} formulas={formulas} table={table} presenting={presenting} onMove={(id, curve) => setFunc(id, { curve })} />
      </div>

      <div className="gp-side">
        <div className="gl-tools">
          <div className="gl-zoom" role="group" aria-label="Zoom">
            <button className="btn-secondary btn-sm" aria-label="Zoom out" disabled={at === ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[at + 1])}>
              −
            </button>
            <output aria-label="Both axes go from minus to plus">±{zoom}</output>
            <button className="btn-secondary btn-sm" aria-label="Zoom in" disabled={at === 0} onClick={() => setZoom(ZOOMS[at - 1])}>
              +
            </button>
          </div>
          <button className="btn-secondary btn-sm" title="The closest zoom with all vertices, zeros and meeting points" onClick={() => setZoom(fitZoom(visible))}>
            Fit
          </button>
          <button className="btn-secondary btn-sm" aria-pressed={formulas} title="Formulas at the curves, not only names" onClick={() => set({ formulas: !formulas })}>
            Formulas
          </button>
        </div>

        <div className="gl-cards">
          {funcs.map((f) => {
            const { id } = f.curve;
            const name = nameText(id);
            return (
              <section key={id} className={`gl-card ${lookOf(id)} ${f.hidden ? "off" : ""}`} aria-label={`Function ${name}`}>
                <div className="gl-head">
                  <button className="gl-toggle" aria-expanded={f.open} onClick={() => setFunc(id, { open: !f.open })}>
                    <Icon d={ICON.chevron} />
                    <svg className="gl-key" viewBox="0 0 26 4" aria-hidden="true">
                      <path className="gv-curve" d="M0 2H26" />
                    </svg>
                    <span className="gl-formula">
                      <Tex tex={equationTex(f.curve, f.form)} />
                    </span>
                  </button>
                  <button className="gl-icon" aria-pressed={f.hidden} aria-label={`Hide ${name}`} title={f.hidden ? "Show" : "Hide"} onClick={() => setFunc(id, { hidden: !f.hidden })}>
                    <Icon d={f.hidden ? ICON.hidden : ICON.shown} />
                  </button>
                  <button className="gl-icon" aria-label={`Duplicate ${name}`} title="Duplicate" disabled={full} onClick={() => set({ funcs: addFunc(funcs, f) })}>
                    <Icon d={ICON.copy} />
                  </button>
                  <button className="gl-icon" aria-label={`Remove ${name}`} title="Remove" onClick={() => set({ funcs: funcs.filter((o) => o !== f) })}>
                    <Icon d={ICON.remove} />
                  </button>
                </div>
                {f.open && (
                  <div className="gl-body">
                    <Controls curve={f.curve} form={f.form} view={view} stretch onForm={(form) => setFunc(id, { form })} onMove={(curve) => setFunc(id, { curve })} />
                  </div>
                )}
              </section>
            );
          })}
          <div className="cls-actions">
            <button className="btn-secondary btn-sm" disabled={full} onClick={() => set({ funcs: addFunc(funcs, "line") })}>
              + Line
            </button>
            <button className="btn-secondary btn-sm" disabled={full} onClick={() => set({ funcs: addFunc(funcs, "parabola") })}>
              + Parabola
            </button>
          </div>
        </div>

        <div className="cls-actions">
          <button className="btn-secondary btn-sm" aria-pressed={points} onClick={() => set({ points: !points })}>
            Key points
          </button>
          <button className="btn-secondary btn-sm" aria-pressed={table !== null} onClick={() => set({ table: table === null ? tableFirst(-3, view) : null })}>
            Table
          </button>
          <button className="btn-ghost btn-sm" onClick={() => onChange(startLines())}>
            Reset
          </button>
        </div>
        {table !== null && <ValueTable rows={funcs.map((f) => ({ curve: f.curve, hidden: f.hidden }))} range={view.x} first={table} onFirst={(first) => set({ table: first })} />}
        {points && (
          <div className="gl-points">
            <Meetings curves={visible} />
            {visible.map((c) => (
              <div key={c.id} className={lookOf(c.id)}>
                <h2 className="gl-name">{nameText(c.id)}</h2>
                <KeyPoints c={c} />
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
