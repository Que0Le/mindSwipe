import type { ClassResult } from "../../classResults";
import { pct, plural } from "./format";

/** Under a card: how each class did on this question, overall and per part. */
export default function ClassStats({ rows, labels, loading }: { rows: ClassResult[]; labels: string[]; loading: boolean }) {
  const many = labels.length > 1;
  return (
    <div className="lib-stats">
      <div className="lib-stats-head">How your classes did</div>
      {rows.length === 0 && (loading ? "Loading…" : "Not handed out to any of your classes yet.")}
      {rows.map((r) => {
        const share = pct(r.earned, r.possible);
        const answers = Math.max(0, ...r.parts.map((p) => p?.n ?? 0));
        return (
          <div className="lib-stat" key={r.groupId} title={r.modified ? "Edited for this class after handing out: parts may differ" : undefined}>
            <span className="lib-stat-name">
              {r.name}
              {r.modified && " *"}
            </span>
            <span className="lib-bar">
              <i style={{ width: `${share ?? 0}%` }} />
            </span>
            <span className="lib-stat-pct">{share == null ? "—" : `${share} %`}</span>
            <span className="lib-stat-parts">
              {share == null
                ? "no answers yet"
                : [
                    many &&
                      labels
                        .map((l, i) => {
                          const p = r.parts[i];
                          return `${l} ${pct(p?.right ?? 0, p?.n ?? 0) ?? "–"}`;
                        })
                        .join(" · "),
                    plural(answers, "answer"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </span>
          </div>
        );
      })}
    </div>
  );
}
