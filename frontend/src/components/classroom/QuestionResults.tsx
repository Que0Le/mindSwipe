import { useState, type ReactNode } from "react";
import type { AnswerType, PartKey, PlayerPart, TaskAnswer, TaskPart, TaskQuestion } from "../../types";
import { countChoices, groupAnswers } from "../../answerStats";
import RichText from "../RichText";
import { LETTERS, partKeyText } from "./format";

/** Number answers listed before "+ n more". */
const SHOW_ROWS = 5;

interface Props {
  question: TaskQuestion;
  /** Answers to this question's parts, by part id. */
  answers: Map<number, TaskAnswer[]>;
  keys: Map<number, { key: PartKey }>;
  /** Students in the class, for "12 of 27". */
  students: number;
  /** The answers given are shown, the correct ones marked (green). Until
   *  then only the question: typed answers and choice counts give the
   *  solution away as much as a green mark. */
  shown: boolean;
  onToggle: () => void;
  /** The question's ⋮ menu. */
  menu: ReactNode;
}

/** A question as students see it. After "12 of 27" (or *Show all answers*):
 *  the class's answers under each part, per choice or the numbers and words
 *  given in the order they came in, the right ones marked. No names. */
export default function QuestionResults({ question: q, answers, keys, students, shown, onToggle, menu }: Props) {
  const button = (p: TaskPart) => (
    <AnswersButton
      count={answers.get(p.id)?.length ?? 0}
      students={students}
      shown={shown}
      keyText={partKeyText(p, keys)}
      onClick={onToggle}
    />
  );
  return (
    <QuestionFrame question={q} parts={q.parts} shown={shown} menu={menu} button={button}>
      {(p) =>
        p.type !== "choice" ? (
          shown && <TypedRows type={p.type} answers={answers.get(p.id) ?? []} />
        ) : (
          <ChoiceRows part={p} answers={answers.get(p.id) ?? []} correct={keys.get(p.id)?.key.correct ?? []} shown={shown} />
        )
      }
    </QuestionFrame>
  );
}

/** A question and its parts as the teacher's pages lay them out: the button at
 *  the right of each part (of the question, when it has just one), the part's
 *  answers below it. */
export function QuestionFrame<P extends PlayerPart>(props: {
  question: { no: number; text: string };
  parts: P[];
  shown: boolean;
  menu?: ReactNode;
  button: (p: P) => ReactNode;
  children: (p: P) => ReactNode;
}) {
  const { question: q, parts, shown, menu, button, children } = props;
  const single = parts.length === 1;
  return (
    <div className={`cls-res ${shown ? "shown" : ""}`}>
      <div className="cls-res-body">
        <div className="cls-res-line">
          <span>
            <span className="cls-qno">{q.no}.</span> <RichText text={q.text} />
          </span>
          {single && button(parts[0])}
        </div>
        {parts.map((p) => (
          <div className="cls-res-part" key={p.id}>
            {single ? (
              p.prompt && <RichText text={p.prompt} />
            ) : (
              <div className="cls-res-line">
                <span>
                  <span className="cls-muted">{p.label})</span> <RichText text={p.prompt} />
                </span>
                {button(p)}
              </div>
            )}
            {children(p)}
          </div>
        ))}
      </div>
      {menu}
    </div>
  );
}

/** "12 of 27" with an eye: click to show or hide which answer is right. */
export function AnswersButton(props: { count: number; students: number; shown: boolean; keyText: string; onClick: () => void }) {
  const { count, students, shown, keyText, onClick } = props;
  return (
    <button
      className="cls-ans"
      title={`${count} of ${students} students answered this part (right or wrong). Click to ${shown ? "hide" : "show"} their answers and the correct one.`}
      aria-pressed={shown}
      onClick={onClick}
    >
      {count === 0 ? "no answers yet" : `${count} of ${students}`}
      {count === 0 && (
        <span className="cls-reveal">
          {" "}
          · <RichText text={keyText} />
        </span>
      )}
      <Eye />
    </button>
  );
}

function Eye() {
  return (
    <svg className="cls-eye" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" fill="currentColor" />
    </svg>
  );
}

function Row({ correct, children, count }: { correct: boolean; children: ReactNode; count?: number }) {
  return (
    <div className={`cls-res-row ${correct ? "is-correct" : ""}`}>
      <span>{children}</span>
      <span className="cls-res-n">{count ?? ""}</span>
    </div>
  );
}

/** The numbers or words given, equal ones together, in the order they came in. */
function TypedRows({ type, answers }: { type: AnswerType; answers: TaskAnswer[] }) {
  const [all, setAll] = useState(false);
  const groups = groupAnswers(type, [], answers);
  if (groups.length === 0) return null;
  const visible = all ? groups : groups.slice(0, SHOW_ROWS);
  return (
    <div className="cls-res-rows">
      {visible.map((g) => (
        <Row key={g.text} correct={g.correct} count={g.count}>
          <RichText text={g.text} compact />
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

/** Every choice in the students' order; once shown, with how many ticked it. */
function ChoiceRows(props: { part: TaskPart; answers: TaskAnswer[]; correct: string[]; shown: boolean }) {
  const { part, answers, correct } = props;
  const counts = countChoices(part.choices, answers);
  const none = answers.length === 0 || !props.shown;
  const letters = part.choices.flatMap((c, i) => (correct.includes(c.id) ? [LETTERS[i]] : []));
  return (
    <div className="cls-res-rows">
      {part.choices.map((c, i) => (
        <Row key={c.id} correct={correct.includes(c.id)} count={none ? undefined : counts.choices[i].count}>
          <span className="cls-res-letter">{LETTERS[i]}</span>
          <RichText text={c.text} compact />
        </Row>
      ))}
      {!none && (
        <div className="cls-res-row cls-res-all">
          <span>
            All correct<span className="cls-reveal"> ({letters.join(" + ")}, nothing else)</span>
          </span>
          <span className="cls-res-n">{counts.allCorrect}</span>
        </div>
      )}
    </div>
  );
}
