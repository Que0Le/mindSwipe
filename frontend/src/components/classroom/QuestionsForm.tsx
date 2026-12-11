import { useState } from "react";
import type { AnswerType, PartFeedback, PartResponse, QPart, Question, SetDraft } from "../../types";
import { keyIsComplete, parseNumber, PART_LABELS } from "../../answers";
import QuestionView from "./QuestionView";
import MathField from "./MathField";
import AddMedia from "./AddMedia";
import { asTaskQuestion } from "./format";

const TYPE_LABEL: Record<AnswerType, string> = {
  number: "Number",
  text: "Text",
  choice: "Choice",
};

function blankPart(): QPart {
  return { prompt: "", answerType: "number", choices: [], key: { value: "" }, solution: "", points: 1 };
}
function blankQuestion(topic = ""): Question {
  return { text: "", topic, parts: [blankPart()] };
}
function nextChoiceId(p: QPart): string {
  const n = p.choices.reduce((m, c) => Math.max(m, Number(/^c(\d+)$/.exec(c.id)?.[1] ?? 0)), 0);
  return `c${n + 1}`;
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
                  <button className="btn-ghost btn-sm" disabled={qi === 0} onClick={() => moveQ(qi, -1)} aria-label="Move up">
                    ↑
                  </button>
                  <button className="btn-ghost btn-sm" disabled={qi === questions.length - 1} onClick={() => moveQ(qi, 1)} aria-label="Move down">
                    ↓
                  </button>
                  <button className="btn-ghost btn-sm" onClick={() => onChange((qs) => qs.filter((_, i) => i !== qi))}>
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

            {q.parts.map((p, pi) => {
              const label = `${qi + 1}${PART_LABELS[pi]}`;
              const numberBad = p.answerType === "number" && (p.key.value ?? "").trim() !== "" && parseNumber(p.key.value) == null;
              return (
                <div className="cls-pedit" key={p.id ?? `n${pi}`}>
                  <div className="cls-pedit-row">
                    <span className="qv-label">{PART_LABELS[pi]})</span>
                    <MathField
                      className="cls-grow"
                      value={p.prompt}
                      placeholder={q.parts.length === 1 ? "Part text (optional)" : "Cost of 30 minutes in €?"}
                      aria-label={`Part ${label}`}
                      onChange={(v) => setP(qi, pi, (x) => ({ ...x, prompt: v }))}
                    />
                    <select
                      value={p.answerType}
                      disabled={locked}
                      aria-label={`Answer type ${label}`}
                      onChange={(e) => {
                        const t = e.target.value as AnswerType;
                        setP(qi, pi, (x) => ({
                          ...x,
                          answerType: t,
                          // the other types' fields stay, so switching back loses nothing; saving keeps only this type's
                          key: x.key,
                          choices:
                            t === "choice" && x.choices.length === 0
                              ? [
                                  { id: "c1", text: "" },
                                  { id: "c2", text: "" },
                                ]
                              : x.choices,
                        }));
                      }}
                    >
                      {(Object.keys(TYPE_LABEL) as AnswerType[]).map((t) => (
                        <option key={t} value={t}>
                          {TYPE_LABEL[t]}
                        </option>
                      ))}
                    </select>
                    <input
                      className="cls-points"
                      type="number"
                      min={0}
                      max={100}
                      value={p.points}
                      aria-label={`Points ${label}`}
                      onChange={(e) => setP(qi, pi, (x) => ({ ...x, points: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                    />
                    <span className="cls-muted">pt</span>
                    <button
                      className="choice-x"
                      disabled={locked || q.parts.length === 1}
                      aria-label={`Remove part ${label}`}
                      onClick={() => setQ(qi, (x) => ({ ...x, parts: x.parts.filter((_, i) => i !== pi) }))}
                    >
                      ×
                    </button>
                  </div>

                  {p.answerType === "number" ? (
                    <div className="cls-pedit-row">
                      <span className="cls-muted cls-key-label">Answer</span>
                      <input
                        className={`cls-key ${numberBad ? "bad" : ""}`}
                        value={p.key.value ?? ""}
                        placeholder="8   or 7/8   or 0,875"
                        aria-label={`Answer ${label}`}
                        onChange={(e) => setP(qi, pi, (x) => ({ ...x, key: { ...x.key, value: e.target.value } }))}
                      />
                      <span className="cls-muted">±</span>
                      <input
                        className="cls-points"
                        value={p.key.tolerance ?? ""}
                        placeholder="0"
                        aria-label={`Tolerance ${label}`}
                        onChange={(e) => setP(qi, pi, (x) => ({ ...x, key: { ...x.key, tolerance: e.target.value } }))}
                      />
                      {numberBad && <span className="cls-warn">not a number the app can check</span>}
                      {!numberBad && !(p.key.value ?? "").trim() && <span className="cls-warn">missing</span>}
                    </div>
                  ) : p.answerType === "text" ? (
                    <div className="cls-pedit-row cls-text-key">
                      <span className="cls-muted cls-key-label">Answer</span>
                      <textarea
                        className="cls-key cls-grow"
                        rows={Math.max(1, Math.min(4, (p.key.accepted ?? []).length))}
                        value={(p.key.accepted ?? []).join("\n")}
                        placeholder={"ja\nyes   (one accepted answer per line)"}
                        aria-label={`Accepted answers ${label}`}
                        onChange={(e) => setP(qi, pi, (x) => ({ ...x, key: { ...x.key, accepted: e.target.value.split("\n") } }))}
                      />
                      <label className="cls-check">
                        <input
                          type="checkbox"
                          checked={p.key.match_case === true}
                          onChange={(e) => setP(qi, pi, (x) => ({ ...x, key: { ...x.key, match_case: e.target.checked } }))}
                        />
                        Case matters
                      </label>
                      {!keyIsComplete("text", p.key) && <span className="cls-warn">missing</span>}
                    </div>
                  ) : (
                    <div className="choices-edit">
                      {p.choices.map((c) => {
                        const on = (p.key.correct ?? []).includes(c.id);
                        return (
                          <div className="choice-edit" key={c.id}>
                            <input
                              type="checkbox"
                              checked={on}
                              aria-label="Correct"
                              onChange={() =>
                                setP(qi, pi, (x) => {
                                  const cur = x.key.correct ?? [];
                                  const next = on ? cur.filter((id) => id !== c.id) : [...cur, c.id];
                                  return { ...x, key: { ...x.key, correct: next } };
                                })
                              }
                            />
                            <MathField
                              className="cls-grow"
                              value={c.text}
                              placeholder="Choice"
                              aria-label={`Choice ${label}`}
                              onChange={(v) =>
                                setP(qi, pi, (x) => ({
                                  ...x,
                                  choices: x.choices.map((y) => (y.id === c.id ? { ...y, text: v } : y)),
                                }))
                              }
                            />
                            <button
                              className="choice-x"
                              disabled={locked || p.choices.length <= 2}
                              aria-label="Remove choice"
                              onClick={() =>
                                setP(qi, pi, (x) => ({
                                  ...x,
                                  choices: x.choices.filter((y) => y.id !== c.id),
                                  key: { ...x.key, correct: (x.key.correct ?? []).filter((id) => id !== c.id) },
                                }))
                              }
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                      {/* right-aligned, under the choices, so it is not taken for "+ Sub-question" */}
                      <div className="cls-choice-foot">
                        {(p.key.correct ?? []).length === 0 && <span className="cls-warn">tick the correct choice(s)</span>}
                        {!locked && (
                          <button
                            className="link"
                            onClick={() => setP(qi, pi, (x) => ({ ...x, choices: [...x.choices, { id: nextChoiceId(x), text: "" }] }))}
                          >
                            + Choice
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <MathField
                    value={p.solution}
                    placeholder="Worked solution, shown after answering (optional)"
                    aria-label={`Solution ${label}`}
                    onChange={(v) => setP(qi, pi, (x) => ({ ...x, solution: v }))}
                  />
                </div>
              );
            })}
            {!locked && (
              <button className="link" onClick={() => setQ(qi, (x) => ({ ...x, parts: [...x.parts, blankPart()] }))}>
                + Sub-question {PART_LABELS[q.parts.length] ?? ""})
              </button>
            )}

          </div>
        ))}

        {!locked && (
          <button
            className="btn-ghost"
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
  const feedback: Record<number, PartFeedback> = {};
  if (answered)
    tq.parts.forEach((tp, i) => {
      const p = question.parts[i];
      const first = (p.key.accepted ?? []).find((a) => a.trim()) ?? "";
      feedback[tp.id] = {
        partId: tp.id,
        response:
          p.answerType === "number"
            ? { value: p.key.value ?? "" }
            : p.answerType === "text"
              ? { value: first }
              : { choices: p.key.correct ?? [] },
        correct: true,
        earned: p.points,
        points: p.points,
        key:
          p.answerType === "number"
            ? (p.key.value ?? null)
            : p.answerType === "text"
              ? (p.key.accepted ?? []).filter((a) => a.trim())
              : (p.key.correct ?? []),
        solution: p.solution || null,
      };
    });
  return (
    <QuestionView
      question={tq}
      responses={responses}
      feedback={feedback}
      onChange={(pid, r) => setTried({ no, responses: { ...responses, [pid]: r } })}
    />
  );
}
