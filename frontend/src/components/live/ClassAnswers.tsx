import { useState, type ReactNode } from "react";
import type { PlayerPart } from "../../types";
import RichText from "../RichText";
import { LETTERS } from "../classroom/format";

export interface BarRow {
  key: string;
  label: ReactNode;
  count: number;
  right: boolean;
  /** The teacher keeps it off the students' devices. */
  hidden?: boolean;
  /** Teacher only: hide it from students, or show it again. */
  onHide?: () => void;
}

interface Props {
  /** Shown at once, in this order. */
  rows: BarRow[];
  /** Behind "+ n others"; without it, only counted. */
  rest?: BarRow[];
  /** Answers not among `rows`. */
  others?: number;
  /** How many gave an answer, of how many. */
  answered: number;
  students: number;
  /** Several right choices: how many ticked exactly those. */
  allRight?: number;
}

/** "A (0 | 1)": a choice by its letter. */
export function ChoiceLabel({ part, i }: { part: PlayerPart; i: number }) {
  return (
    <span>
      <span className="cls-res-letter">{LETTERS[i]}</span>
      <RichText text={part.choices[i].text} compact />
    </span>
  );
}

/** What the class answered to one part: a bar and a count per answer, the
 *  right one marked. On the teacher's page and on the students' devices. */
export default function ClassAnswers({ rows, rest = [], others = 0, answered, students, allRight }: Props) {
  const [all, setAll] = useState(false);
  const blank = students - answered;
  return (
    <div className="ca">
      <ul>
        {[...rows, ...(all ? rest : [])].map((r) => (
          <li key={r.key} className={`ca-row ${r.right ? "right" : ""} ${r.hidden ? "off" : ""}`}>
            <span className="ca-label">
              {r.label}
              {r.right && <span className="ca-ok"> ✓ right</span>}
            </span>
            <span className="ca-n">{r.count}</span>
            <span className="ca-track" aria-hidden="true">
              <span style={{ width: `${answered ? (r.count / answered) * 100 : 0}%` }} />
            </span>
            {r.onHide && (
              <button className="link ca-hide" onClick={r.onHide}>
                {r.hidden ? "hidden from students · show" : "hide from students"}
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="cls-muted">
        {others > 0 &&
          (rest.length > 0 ? (
            <button className="link" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "show fewer" : `+ ${others} other${others === 1 ? "" : "s"}`}
            </button>
          ) : (
            <span>
              + {others} other{others === 1 ? "" : "s"}
            </span>
          ))}
        {allRight != null && <span>All right: {allRight}</span>}
        {blank > 0 && <span>No answer: {blank}</span>}
      </p>
    </div>
  );
}
