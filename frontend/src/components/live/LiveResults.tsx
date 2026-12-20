import { useMemo, useState } from "react";
import type { AnswerType, LiveAnswer, LiveSet, LiveView, PartKey, PlayerPart } from "../../types";
import { hideLiveAnswer } from "../../api";
import { byPart, countChoices } from "../../answerStats";
import { boardRows, gradedParts, typedRows, type AnswerRow } from "../../liveGroup";
import RichText from "../RichText";
import { partKeyText, toggled } from "../classroom/format";
import { AnswersButton, QuestionFrame } from "../classroom/QuestionResults";
import ClassAnswers, { ChoiceLabel, type BarRow } from "./ClassAnswers";

type GradedPart = PlayerPart & { type: AnswerType };

interface Props {
  view: LiveView;
  set: LiveSet;
  keys: Map<number, { key: PartKey }>;
  /** Students in the group, for "12 of 27". */
  students: number;
  presenting: boolean;
  act: (change: () => Promise<unknown>) => Promise<void>;
}

/** Every question of the list on now; "12 of 27" opens what the class
 *  answered. On the projector that stays shut until the answers are checked. */
export default function LiveResults({ view, set, keys, students, presenting, act }: Props) {
  const [shown, setShown] = useState<Set<number>>(new Set());
  // Presenting switched on: every answer hidden again, before it is painted
  const [was, setWas] = useState(presenting);
  if (was !== presenting) {
    setWas(presenting);
    if (presenting) setShown(new Set());
  }
  const answers = useMemo(() => byPart(view.answers), [view.answers]);
  const shut = presenting && !view.released;

  const head = (p: GradedPart, qid: number) => {
    const count = answers.get(p.id)?.length ?? 0;
    if (shut)
      return (
        <span className="cls-muted jn-shut" title="The answers can be opened here after the check">
          {count} of {students}
        </span>
      );
    return (
      <AnswersButton
        count={count}
        students={students}
        shown={shown.has(qid)}
        keyText={partKeyText(p, keys)}
        onClick={() => setShown((s) => toggled(s, qid))}
      />
    );
  };

  return (
    <>
      <h2 className="cls-h2">{set.title}</h2>
      {set.questions.map((q) => {
        const parts = gradedParts(q.parts); // cards to reveal have no answers to count
        if (parts.length === 0) return null;
        const open = shown.has(q.id) && !shut;
        return (
          <QuestionFrame key={q.id} question={q} parts={parts} shown={open} button={(p) => head(p, q.id)}>
            {(p) =>
              open ? (
                <PartAnswers part={p} answers={answers.get(p.id) ?? []} keys={keys} students={students} presenting={presenting} act={act} />
              ) : (
                p.type === "choice" && <Choices part={p} />
              )
            }
          </QuestionFrame>
        );
      })}
    </>
  );
}

/** The choices as students see them, nothing given away. */
function Choices({ part }: { part: PlayerPart }) {
  return (
    <div className="cls-res-rows">
      {part.choices.map((c, i) => (
        <div className="cls-res-row" key={c.id}>
          <ChoiceLabel part={part} i={i} />
        </div>
      ))}
    </div>
  );
}

function PartAnswers(props: {
  part: GradedPart;
  answers: LiveAnswer[];
  keys: Props["keys"];
  students: number;
  presenting: boolean;
  act: Props["act"];
}) {
  const { part, answers, keys, students, presenting, act } = props;
  const key = keys.get(part.id)?.key ?? {};
  const counts = { answered: answers.length, students };

  if (part.type === "choice") {
    const right = key.correct ?? [];
    const c = countChoices(part.choices, answers);
    const rows = part.choices.map(
      (x, i): BarRow => ({ key: x.id, label: <ChoiceLabel part={part} i={i} />, count: c.choices[i].count, right: right.includes(x.id) })
    );
    return <ClassAnswers {...counts} rows={rows} allRight={right.length > 1 ? c.allCorrect : undefined} />;
  }

  const bar = (r: AnswerRow): BarRow => ({
    key: r.correct ? "right" : r.text,
    label: <RichText text={r.text} compact />,
    count: r.count,
    right: r.correct,
    hidden: r.hidden,
    onHide:
      presenting || r.correct || r.studentId == null
        ? undefined
        : () => void act(() => hideLiveAnswer(part.id, r.studentId!, !r.hidden)),
  });
  const { top, rest, others } = boardRows(
    typedRows(part.type, partKeyText(part, keys), answers),
    presenting
  );
  return <ClassAnswers {...counts} rows={top.map(bar)} rest={rest.map(bar)} others={others} />;
}
