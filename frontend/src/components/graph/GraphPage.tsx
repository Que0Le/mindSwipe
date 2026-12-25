import { useState } from "react";
import Switch from "../Switch";
import TopBar from "../TopBar";
import LinesGraph from "./LinesGraph";
import SingleGraph, { VIEW } from "./SingleGraph";
import { usePresenting } from "../classroom/usePresenting";
import { readLink, startCurve } from "../../graphLink";
import { isLinesLink, readLines } from "../../graphLines";

type Tab = "line" | "parabola" | "lines";
const TABS: Record<Tab, { name: string; title: string }> = {
  line: { name: "Line", title: "One line" },
  parabola: { name: "Parabola", title: "One parabola" },
  lines: { name: "Lines", title: "Several lines and parabolas in one graph" },
};

/** Graphs to play with and to show on the projector (docs/GRAPH.md). Needs no
 *  sign-in and saves nothing: the settings are in the address. */
export default function GraphPage({ onClose }: { onClose: () => void }) {
  const [several, setSeveral] = useState(() => isLinesLink(window.location.search));
  const [single, setSingle] = useState(() => readLink(window.location.search, VIEW));
  const [lines, setLines] = useState(() => readLines(window.location.search));
  const [presenting, setPresenting] = usePresenting();
  const tab: Tab = several ? "lines" : single.curve.kind;

  // coming back from Lines, a line or parabola is as it was left
  const open = (next: Tab) => {
    setSeveral(next === "lines");
    if (next !== "lines" && next !== single.curve.kind) setSingle({ ...single, curve: startCurve(next) });
  };

  return (
    <div className="cls gp">
      <TopBar
        onHome={onClose}
        here="graph"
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
              {(Object.keys(TABS) as Tab[]).map((t) => (
                <button key={t} role="radio" aria-checked={tab === t} title={TABS[t].title} className={`seg-chip ${tab === t ? "on" : ""}`} onClick={() => tab !== t && open(t)}>
                  {TABS[t].name}
                </button>
              ))}
            </div>
            <Switch on={presenting} label="Presenting" title="For the projector: light colours, thick lines, large text" onChange={setPresenting} />
          </div>
          {several ? <LinesGraph s={lines} onChange={setLines} presenting={presenting} /> : <SingleGraph key={single.curve.kind} s={single} onChange={setSingle} />}
        </div>
      </main>
    </div>
  );
}
