import { useEffect, useMemo, useRef, useState } from "react";
import type { AnswerType, QPart, Question, SetDraft } from "../../types";
import { getLibrary, getSetQuestions, saveSet } from "../../api";
import { keyIsComplete, parseNumber, PART_LABELS } from "../../answers";
import { importTex, type ImportResult } from "../../texImport";
import type { ClassCtx } from "./Classroom";
import QuestionView from "./QuestionView";
import AssignDialog from "./AssignDialog";
import { asTaskQuestion, keyLabel } from "./format";

interface Props {
  ctx: ClassCtx;
  setId: number | null;
  groupId: number | null;
}

const TYPE_LABEL: Record<AnswerType, string> = {
  number: "Number",
  single: "One choice",
  multiple: "Several choices",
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

/** The form editor: questions with parts, live preview, LaTeX import. */
export default function SetEditor({ ctx, setId, groupId }: Props) {
  const { go, tenantId } = ctx;
  const [draft, setDraft] = useState<SetDraft | null>(setId == null ? { title: "", folder: "", description: "", questions: [] } : null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assignId, setAssignId] = useState<number | null>(null);
  const [showImport, setShowImport] = useState(setId == null);

  useEffect(() => {
    if (setId == null) return;
    let alive = true;
    Promise.all([getLibrary(), getSetQuestions(setId)])
      .then(([sets, questions]) => {
        if (!alive) return;
        const s = sets.find((x) => x.id === setId);
        if (!s || !s.mine) {
          setError("Only your own sets can be edited. Copy a template to your library first.");
          return;
        }
        setDraft({ id: s.id, title: s.title, folder: s.folder ?? "", description: s.description ?? "", questions });
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Could not load the set."));
    return () => {
      alive = false;
    };
  }, [setId]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const missing = useMemo(() => {
    const out: string[] = [];
    draft?.questions.forEach((q, qi) =>
      q.parts.forEach((p, pi) => {
        if (!keyIsComplete(p.answerType, p.key)) out.push(`${qi + 1}${PART_LABELS[pi]}`);
      })
    );
    return out;
  }, [draft]);

  if (error && !draft) return <p className="form-error">{error}</p>;
  if (!draft) return <p className="sec-empty">Loading…</p>;

  const update = (fn: (d: SetDraft) => SetDraft) => {
    setDraft((d) => (d ? fn(d) : d));
    setDirty(true);
  };
  const setQ = (qi: number, fn: (q: Question) => Question) =>
    update((d) => ({ ...d, questions: d.questions.map((q, i) => (i === qi ? fn(q) : q)) }));
  const setP = (qi: number, pi: number, fn: (p: QPart) => QPart) =>
    setQ(qi, (q) => ({ ...q, parts: q.parts.map((p, i) => (i === pi ? fn(p) : p)) }));
  const moveQ = (qi: number, by: number) =>
    update((d) => {
      const qs = [...d.questions];
      const [q] = qs.splice(qi, 1);
      qs.splice(Math.max(0, Math.min(qs.length, qi + by)), 0, q);
      return { ...d, questions: qs };
    });

  async function save(thenAssign = false) {
    if (!draft) return;
    setError(null);
    if (!draft.title.trim()) return setError("The set needs a title.");
    if (draft.questions.length === 0) return setError("Add at least one question.");
    if (draft.questions.some((q) => q.parts.length === 0)) return setError("Every question needs at least one part.");
    for (const [qi, q] of draft.questions.entries())
      for (const [pi, p] of q.parts.entries())
        if (p.answerType !== "number" && p.choices.length < 2)
          return setError(`${qi + 1}${PART_LABELS[pi]}: a choice question needs at least two choices.`);
    setSaving(true);
    try {
      const id = await saveSet(tenantId, draft);
      setDirty(false);
      const fresh = await getSetQuestions(id);
      setDraft({ ...draft, id, questions: fresh });
      if (thenAssign) setAssignId(id);
      else go({ page: "library", groupId }, draft.id == null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="cls-page">
      <div className="cls-row">
        <h1 className="cls-h1">{draft.id ? "Edit set" : "New set"}</h1>
        <button className="btn-ghost btn-sm" onClick={() => setShowImport((v) => !v)}>
          {showImport ? "Hide import" : "Import LaTeX"}
        </button>
      </div>

      {showImport && (
        <ImportPanel
          onImport={(r) => {
            update((d) => ({
              ...d,
              title: d.title || r.title || "",
              questions: [
                ...d.questions.filter((q) => q.text || q.parts.some((p) => p.prompt || p.key.value)),
                ...r.questions.map((q) => ({
                  text: q.text,
                  topic: d.folder,
                  parts: q.parts.map((p) => ({
                    prompt: p.prompt,
                    answerType: p.answerType,
                    choices: p.choices,
                    key: p.answerType === "number" ? { value: p.key.value ?? "" } : { correct: p.key.correct ?? [] },
                    solution: p.solution,
                    points: p.points,
                  })),
                })),
              ],
            }));
            setShowImport(false);
          }}
        />
      )}

      <div className="cls-box cls-form">
        <label className="fld">
          <span>Title</span>
          <input value={draft.title} placeholder="Linear equations: basics" onChange={(e) => update((d) => ({ ...d, title: e.target.value }))} />
        </label>
        <div className="fld-row">
          <label className="fld">
            <span>Folder (topic)</span>
            <input value={draft.folder} placeholder="Linear equations" onChange={(e) => update((d) => ({ ...d, folder: e.target.value }))} />
          </label>
        </div>
        <label className="fld">
          <span>Note (only you see this)</span>
          <input value={draft.description} onChange={(e) => update((d) => ({ ...d, description: e.target.value }))} />
        </label>
      </div>

      {draft.questions.map((q, qi) => (
        <div className="cls-box cls-qedit" key={q.id ?? `n${qi}`}>
          <div className="cls-row">
            <strong>Question {qi + 1}</strong>
            <span className="cls-actions">
              <button className="btn-ghost btn-sm" disabled={qi === 0} onClick={() => moveQ(qi, -1)} aria-label="Move up">
                ↑
              </button>
              <button className="btn-ghost btn-sm" disabled={qi === draft.questions.length - 1} onClick={() => moveQ(qi, 1)} aria-label="Move down">
                ↓
              </button>
              <button
                className="btn-ghost btn-sm"
                onClick={() => update((d) => ({ ...d, questions: d.questions.filter((_, i) => i !== qi) }))}
              >
                Remove
              </button>
            </span>
          </div>
          <label className="fld">
            <span>Text, shared by all parts</span>
            <textarea
              rows={2}
              value={q.text}
              placeholder="A phone plan costs 5 € a month and 0.10 € a minute.   Maths: $3x + 4 = 19$"
              onChange={(e) => setQ(qi, (x) => ({ ...x, text: e.target.value }))}
            />
          </label>

          {q.parts.map((p, pi) => {
            const label = `${qi + 1}${PART_LABELS[pi]}`;
            const numberBad = p.answerType === "number" && (p.key.value ?? "").trim() !== "" && parseNumber(p.key.value) == null;
            return (
              <div className="cls-pedit" key={p.id ?? `n${pi}`}>
                <div className="cls-pedit-row">
                  <span className="qv-label">{PART_LABELS[pi]})</span>
                  <input
                    className="cls-grow"
                    value={p.prompt}
                    placeholder={q.parts.length === 1 ? "Part text (optional)" : "Cost of 30 minutes in €?"}
                    aria-label={`Part ${label}`}
                    onChange={(e) => setP(qi, pi, (x) => ({ ...x, prompt: e.target.value }))}
                  />
                  <select
                    value={p.answerType}
                    aria-label={`Answer type ${label}`}
                    onChange={(e) => {
                      const t = e.target.value as AnswerType;
                      setP(qi, pi, (x) => ({
                        ...x,
                        answerType: t,
                        key: t === "number" ? { value: x.key.value ?? "" } : { correct: t === "single" ? (x.key.correct ?? []).slice(0, 1) : x.key.correct ?? [] },
                        choices:
                          t !== "number" && x.choices.length === 0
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
                    disabled={q.parts.length === 1}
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
                ) : (
                  <div className="choices-edit">
                    {p.choices.map((c) => {
                      const on = (p.key.correct ?? []).includes(c.id);
                      return (
                        <div className="choice-edit" key={c.id}>
                          <input
                            type={p.answerType === "single" ? "radio" : "checkbox"}
                            checked={on}
                            aria-label="Correct"
                            onChange={() =>
                              setP(qi, pi, (x) => {
                                const cur = x.key.correct ?? [];
                                const next =
                                  x.answerType === "single" ? [c.id] : on ? cur.filter((id) => id !== c.id) : [...cur, c.id];
                                return { ...x, key: { correct: next } };
                              })
                            }
                          />
                          <input
                            className="choice-text"
                            value={c.text}
                            placeholder="Choice"
                            onChange={(e) =>
                              setP(qi, pi, (x) => ({
                                ...x,
                                choices: x.choices.map((y) => (y.id === c.id ? { ...y, text: e.target.value } : y)),
                              }))
                            }
                          />
                          <button
                            className="choice-x"
                            disabled={p.choices.length <= 2}
                            aria-label="Remove choice"
                            onClick={() =>
                              setP(qi, pi, (x) => ({
                                ...x,
                                choices: x.choices.filter((y) => y.id !== c.id),
                                key: { correct: (x.key.correct ?? []).filter((id) => id !== c.id) },
                              }))
                            }
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                    <button
                      className="link"
                      onClick={() => setP(qi, pi, (x) => ({ ...x, choices: [...x.choices, { id: nextChoiceId(x), text: "" }] }))}
                    >
                      + choice
                    </button>
                    {(p.key.correct ?? []).length === 0 && <span className="cls-warn"> mark the correct choice</span>}
                  </div>
                )}

                <input
                  className="cls-solution"
                  value={p.solution}
                  placeholder="Worked solution, shown after answering (optional)"
                  aria-label={`Solution ${label}`}
                  onChange={(e) => setP(qi, pi, (x) => ({ ...x, solution: e.target.value }))}
                />
              </div>
            );
          })}
          <button className="link" onClick={() => setQ(qi, (x) => ({ ...x, parts: [...x.parts, blankPart()] }))}>
            + part
          </button>

          <details className="cls-live" open>
            <summary>Preview</summary>
            <QuestionView
              question={asTaskQuestion(q, qi + 1)}
              responses={{}}
              feedback={{}}
              keys={Object.fromEntries(
                asTaskQuestion(q, qi + 1).parts.map((tp, j) => [tp.id, keyLabel(q.parts[j], q.parts[j].key) || "— missing"])
              )}
            />
          </details>
        </div>
      ))}

      <button className="btn-ghost" onClick={() => update((d) => ({ ...d, questions: [...d.questions, blankQuestion(d.folder)] }))}>
        + Question
      </button>

      {missing.length > 0 && (
        <p className="cls-notice">
          {missing.join(", ")} still need{missing.length === 1 ? "s" : ""} an answer. You can save now, but not assign yet.
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      <div className="author-actions cls-sticky">
        <button className="btn-primary" disabled={saving} onClick={() => save(false)}>
          {saving ? "Saving…" : "Save"}
        </button>
        {ctx.groups.length > 0 && (
          <button className="btn-ghost" disabled={saving || missing.length > 0} onClick={() => save(true)}>
            Save and assign
          </button>
        )}
        <button
          className="btn-ghost"
          onClick={() => {
            if (!dirty || window.confirm("Leave without saving?")) go({ page: "library", groupId });
          }}
        >
          Cancel
        </button>
      </div>

      {assignId != null && (
        <AssignDialog
          ctx={ctx}
          setId={assignId}
          groupId={groupId}
          onClose={() => setAssignId(null)}
          onDone={(gid) => go({ page: "group", groupId: gid })}
        />
      )}
    </div>
  );
}

/** Paste or drop a .tex file, see what will be imported and what was not readable. */
function ImportPanel({ onImport }: { onImport: (r: ImportResult) => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const read = (src: string) => {
    setText(src);
    setResult(src.trim() ? importTex(src) : null);
  };
  const readFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 1_000_000) {
      setResult({ format: "none", title: null, questions: [], issues: [{ line: 1, level: "error", message: "That file is too large for a worksheet." }] });
      return;
    }
    f.text().then(read);
  };

  const parts = result?.questions.reduce((n, q) => n + q.parts.length, 0) ?? 0;

  return (
    <div
      className={`cls-box cls-import ${over ? "over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        readFile(e.dataTransfer.files?.[0]);
      }}
    >
      <div className="cls-row">
        <strong>Import from LaTeX</strong>
        <span className="cls-muted">
          <a href="/latex/mindswipe.sty" download>
            mindswipe.sty
          </a>{" "}
          ·{" "}
          <a href="/latex/beispiel.tex" download>
            example
          </a>{" "}
          · the <code>exam</code> class works too
        </span>
      </div>
      <textarea
        rows={6}
        className="cls-tex"
        value={text}
        spellCheck={false}
        placeholder={"Paste the .tex source here, or drop the file.\n\n\\aufgabe{A phone plan costs 5\\,€ a month and 0.10\\,€ a minute.}\n\\teil{Cost of 30 minutes in €?}   \\loesung{8}"}
        onChange={(e) => read(e.target.value)}
      />
      <div className="cls-row">
        <span>
          <input ref={fileRef} type="file" accept=".tex,text/x-tex,text/plain" hidden onChange={(e) => readFile(e.target.files?.[0])} />
          <button className="btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>
            Choose file…
          </button>
        </span>
        {result && result.questions.length > 0 && (
          <button className="btn-primary btn-sm" onClick={() => onImport(result)}>
            Add {result.questions.length} question{result.questions.length === 1 ? "" : "s"} ({parts} part{parts === 1 ? "" : "s"})
          </button>
        )}
      </div>
      {result && (
        <ul className="cls-issues">
          {result.format !== "none" && (
            <li className="info">
              Read as {result.format === "exam" ? "an exam-class sheet" : "a mindSwipe sheet"}: {result.questions.length} question
              {result.questions.length === 1 ? "" : "s"}
              {result.title ? `, title “${result.title}”` : ""}.
            </li>
          )}
          {result.issues.map((i, n) => (
            <li key={n} className={i.level}>
              Line {i.line}: {i.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
