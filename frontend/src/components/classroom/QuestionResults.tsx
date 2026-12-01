import { useState, type ReactNode } from "react";
import type { PartKey, TaskAnswer, TaskPart, TaskQuestion } from "../../types";
import { countChoices, groupAnswers } from "../../answerStats";
import MathText from "../MathText";
import { keyLabel } from "./format";

export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Number answers listed before "+ n more". */
const SHOW_ROWS = 5;

interface Props {
  question: TaskQuestion;
  /** Answers to this question's parts, by part id. */
  answers: Map<number, TaskAnswer[]>;
  keys: Map<number, { key: PartKey }>;
  /** The correct answers are marked (green). */
  shown: boolean;
  onToggle: () => void;
  /** The question's ⋮ menu. */
  menu: ReactNode;
}

/** A question as students see it, with the class's answers under each part:
 *  per choice, or the numbers given from most to least common. Which answer
 *  is right stays hidden until "12 answers" is clicked. No names. */
export default function QuestionResults({ question: q, answers, keys, shown, onToggle, menu }: Props) {
  const single = q.parts.length === 1;
  const button = (p: TaskPart) => (
    <AnswersButton count={answers.get(p.id)?.length ?? 0} keyText={keyText(p, keys)} onClick={onToggle} />
  );
  return (
    <div className={`cls-res ${shown ? "shown" : ""}`}>
      <div className="cls-res-body">
        <div className="cls-res-line">
          <span>
            <span className="cls-qno">{q.no}.</span> <MathText text={q.text} />
          </span>
          {single && button(q.parts[0])}
        </div>
        {q.parts.map((p) => (
          <div className="cls-res-part" key={p.id}>
            {single ? (
              p.prompt && <MathText text={p.prompt} />
            ) : (
              <div className="cls-res-line">
                <span>
                  <span className="cls-muted">{p.label})</span> <MathText text={p.prompt} />
                </span>
                {button(p)}
              </div>
            )}
            {p.type === "number" ? (
              <NumberRows answers={answers.get(p.id) ?? []} />
            ) : (
              <ChoiceRows part={p} answers={answers.get(p.id) ?? []} correct={keys.get(p.id)?.key.correct ?? []} />
            )}
          </div>
        ))}
      </div>
      {menu}
    </div>
  );
}

function keyText(p: TaskPart, keys: Props["keys"]): string {
  return keyLabel({ answerType: p.type, choices: p.choices }, keys.get(p.id)?.key ?? {});
}

/** "12 answers": click to show or hide which answer is right. */
function AnswersButton({ count, keyText, onClick }: { count: number; keyText: string; onClick: () => void }) {
  return (
    <button className="cls-ans" title="Show or hide the answer" onClick={onClick}>
      {count === 0 ? (
        <>
          no answers yet
          <span className="cls-reveal">
            {" "}
            · <MathText text={keyText} />
          </span>
        </>
      ) : (
        `${count} answer${count === 1 ? "" : "s"}`
      )}
    </button>
  );
}

function Row({ correct, children, share, count }: { correct: boolean; children: ReactNode; share: string; count: string }) {
  return (
    <div className={`cls-res-row ${correct ? "is-correct" : ""}`}>
      <span>{children}</span>
      <span className="cls-res-pct">{share}</span>
      <span className="cls-res-n">{count}</span>
    </div>
  );
}

/** The numbers given, equal values together, from most to least common. */
function NumberRows({ answers }: { answers: TaskAnswer[] }) {
  const [all, setAll] = useState(false);
  const groups = groupAnswers("number", [], answers);
  if (groups.length === 0) return null;
  const visible = all ? groups : groups.slice(0, SHOW_ROWS);
  return (
    <div className="cls-res-rows">
      {visible.map((g) => (
        <Row key={g.text} correct={g.correct} share={`${g.share}%`} count={String(g.count)}>
          <MathText text={g.text} />
        </Row>
      ))}
      {groups.length > SHOW_ROWS && (
        <button className="link cls-res-more" onClick={() => setAll((v) => !v)}>
          {all ? "show fewer" : `+ ${groups.length - SHOW_ROWS} more`}
        </button>
      )}
    </div>
  );
}

/** Every choice in the students' order, with how many ticked it. */
function ChoiceRows({ part, answers, correct }: { part: TaskPart; answers: TaskAnswer[]; correct: string[] }) {
  const counts = countChoices(part.choices, answers);
  const none = answers.length === 0;
  const letters = part.choices.flatMap((c, i) => (correct.includes(c.id) ? [LETTERS[i]] : []));
  return (
    <div className="cls-res-rows">
      {part.choices.map((c, i) => (
        <Row
          key={c.id}
          correct={correct.includes(c.id)}
          share={none ? "–" : `${counts.choices[i].share}%`}
          count={none ? "" : String(counts.choices[i].count)}
        >
          <span className="cls-res-letter">{LETTERS[i]}</span>
          <MathText text={c.text} />
        </Row>
      ))}
      {part.type === "multiple" && !none && (
        <div className="cls-res-row cls-res-all">
          <span>
            All correct<span className="cls-reveal"> ({letters.join(" + ")}, nothing else)</span>
          </span>
          <span className="cls-res-pct">{counts.allCorrectShare}%</span>
          <span className="cls-res-n">{counts.allCorrect}</span>
        </div>
      )}
    </div>
  );
}
