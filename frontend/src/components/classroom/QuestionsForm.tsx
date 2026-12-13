import { useState } from "react";
import type { PartResponse, QPart, Question, SetDraft } from "../../types";
import { keyIsComplete, PART_LABELS } from "../../answers";
import QuestionView from "./QuestionView";
import MathField from "./MathField";
import PartEditor from "./PartEditor";
import AddMedia from "./AddMedia";
import { asTaskQuestion, keyFeedback } from "./format";


function blankPart(): QPart {
  return { prompt: "", answerType: "number", choices: [], key: { value: "" }, solution: "", points: 1 };
}
function blankQuestion(topic = ""): Question {
  return { text: "", topic, parts: [blankPart()] };
}

/** Labels of parts without a complete answer, such as ["1a", "3b"]. */
export function missingAnswers(questions: Question[]): string[] {
  return questions.flatMap((q, qi) =>
    q.parts.flatMap((p, pi) => (keyIsComplete(p.answerType, p.key) ? [] : [`${qi + 1}${PART_LABELS[pi]}`]))
  );
}

/** What stops a list from being saved, or null. */
export function draftProblem(d: SetDraft): string | null {
  if (!d.title.trim()) return "The list needs a title.";
  if (d.questions.length === 0) return "Add at least one question.";
  for (const [qi, q] of d.questions.entries()) {
    if (q.parts.length === 0) return `Question ${qi + 1} needs at least one part.`;
    for (const [pi, p] of q.parts.entries())
      if (p.answerType === "choice" && p.choices.length < 2)
        return `${qi + 1}${PART_LABELS[pi]}: a choice question needs at least two choices.`;
  }
  return null;
}

interface Props {
  questions: Question[];
  onChange: (fn: (questions: Question[]) => Question[]) => void;
  /** Topic for new questions. */
  topic?: string;
  /** Students have answered: no questions, parts, types or choices added or removed. */
  locked?: boolean;
  /** The school uploads go to; without it there is no "Add audio". */
  tenantId?: number;
}

/** The questions of a list with their parts a, b, c and answers on the left;
 *  on the right the question being edited, exactly as a student gets it.
 *  Every text field takes maths. Used by the library editor and for a class's
 *  copy of a list. */
export default function QuestionsForm({ questions, onChange, topic = "", locked = false, tenantId }: Props) {
  const [focused, setFocused] = useState(0);
  const [answered, setAnswered] = useState(false);
  const [narrowView, setNarrowView] = useState<"edit" | "preview">("edit");
  const current = Math.max(0, Math.min(focused, questions.length - 1));
  const setQ = (qi: number, fn: (q: Question) => Question) => onChange((qs) => qs.map((q, i) => (i === qi ? fn(q) : q)));
  const setP = (qi: number, pi: number, fn: (p: QPart) => QPart) =>
    setQ(qi, (q) => ({ ...q, parts: q.parts.map((p, i) => (i === pi ? fn(p) : p)) }));
  const moveQ = (qi: number, by: number) =>
    onChange((qs) => {
      const next = [...qs];
      const [q] = next.splice(qi, 1);
      next.splice(Math.max(0, Math.min(next.length, qi + by)), 0, q);
      return next;
    });

  const tab = (v: "edit" | "preview", label: string) => (
    <button role="tab" aria-selected={narrowView === v} className={narrowView === v ? "on" : ""} onClick={() => setNarrowView(v)}>
      {label}
    </button>
  );

  return (
    <div className={`cls-qsplit cls-show-${narrowView}`}>
      <div className="cls-tabs cls-split-tabs" role="tablist">
        {tab("edit", "Edit")}
        {tab("preview", "Preview")}
      </div>
      <div className="cls-split-edit">
        {questions.map((q, qi) => (
          <div
            className={`cls-box cls-qedit ${qi === current ? "cls-focused" : ""}`}
            key={q.id ?? `n${qi}`}
            onFocusCapture={() => setFocused(qi)}
          >
            <div className="cls-row">
              <strong>Question {qi + 1}</strong>
              {!locked && (
                <span className="cls-actions">
                  <button className="btn-secondary btn-sm" disabled={qi === 0} onClick={() => moveQ(qi, -1)} aria-label="Move up">
                    ↑
                  </button>
                  <button className="btn-secondary btn-sm" disabled={qi === questions.length - 1} onClick={() => moveQ(qi, 1)} aria-label="Move down">
                    ↓
                  </button>
                  <button className="btn-secondary btn-sm" onClick={() => onChange((qs) => qs.filter((_, i) => i !== qi))}>
                    Remove
                  </button>
                </span>
              )}
            </div>
            <MathField
              rows={2}
              value={q.text}
              placeholder="Question text, shared by all parts. Maths: $3x + 4 = 19$"
              aria-label={`Question ${qi + 1} text`}
              onChange={(v) => setQ(qi, (x) => ({ ...x, text: v }))}
            />
            {tenantId !== undefined && (
              <AddMedia
                tenantId={tenantId}
                // on a line of its own, after the text
                onToken={(token) => setQ(qi, (x) => ({ ...x, text: x.text.trim() ? `${x.text.replace(/\s+$/, "")}\n${token}` : token }))}
              />
            )}

            {q.parts.map((p, pi) => (
              <PartEditor
                key={p.id ?? `n${pi}`}
                part={p}
                index={pi}
                questionNo={qi + 1}
                partCount={q.parts.length}
                locked={locked}
                onChange={(fn) => setP(qi, pi, fn)}
                onRemove={() => setQ(qi, (x) => ({ ...x, parts: x.parts.filter((_, i) => i !== pi) }))}
              />
            ))}
            {!locked && (
              <button className="link" onClick={() => setQ(qi, (x) => ({ ...x, parts: [...x.parts, blankPart()] }))}>
                + Sub-question {PART_LABELS[q.parts.length] ?? ""})
              </button>
            )}

          </div>
        ))}

        {!locked && (
          <button
            className="btn-secondary"
            onClick={() => {
              onChange((qs) => [...qs, blankQuestion(topic)]);
              setFocused(questions.length);
            }}
          >
            + Question
          </button>
        )}
      </div>

      <aside className="cls-split-preview" aria-label="Preview">
        <div className="cls-preview-head">
          <span className="cls-muted">
            {questions.length ? `Question ${current + 1} of ${questions.length}, as students see it` : "Preview"}
          </span>
          <span className="cls-chips">
            <button className={`seg-chip ${!answered ? "on" : ""}`} onClick={() => setAnswered(false)}>
              Before answering
            </button>
            <button className={`seg-chip ${answered ? "on" : ""}`} onClick={() => setAnswered(true)}>
              After answering
            </button>
          </span>
        </div>
        <div className="cls-preview-card">
          {questions[current] ? (
            <Preview question={questions[current]} no={current + 1} answered={answered} />
          ) : (
            <p className="cls-muted">Add a question to see it here.</p>
          )}
        </div>
      </aside>
    </div>
  );
}

/** One question through the student's own view. Before answering the fields
 *  work, to try them out (nothing is sent). "After answering" shows it
 *  answered right: the key filled in and the worked solution under it. */
function Preview({ question, no, answered }: { question: Question; no: number; answered: boolean }) {
  const [tried, setTried] = useState<{ no: number; responses: Record<number, PartResponse> }>({ no, responses: {} });
  const responses = tried.no === no ? tried.responses : {};
  const tq = asTaskQuestion(question, no);
  const feedback = answered ? keyFeedback(question, tq) : {};
  return (
    <QuestionView
      question={tq}
      responses={responses}
      feedback={feedback}
      onChange={(pid, r) => setTried({ no, responses: { ...responses, [pid]: r } })}
    />
  );
}
