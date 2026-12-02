import { useEffect, useMemo, useState } from "react";
import type { PartFeedback, PartResponse, Task } from "../../types";
import { getMyFeedback, getTask, partCount, submitAnswers } from "../../api";
import { hasResponse } from "../../answers";
import QuestionView from "./QuestionView";
import { dayTimeLabel, isClosed, KIND_LABEL, whenLabel } from "./format";

interface Props {
  taskId: number;
  onClose: () => void;
}

/** A student works through an exercise list one question at a time. "Check" sends the
 *  question's answers; the database grades them and sends back the verdict and
 *  solution. Paper is for the working; the answer fields are the evidence.
 *  Past the due date the list is read-only: what was sent, nothing more. */
export default function TaskPlayer({ taskId, onClose }: Props) {
  const [task, setTask] = useState<Task | null | undefined>(undefined);
  const [feedback, setFeedback] = useState<Record<number, PartFeedback>>({});
  const [drafts, setDrafts] = useState<Record<number, PartResponse>>({});
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The database refused an answer: the list closed while it was open here.
  const [refused, setRefused] = useState(false);

  // Unsent answers survive a reload or a lost connection on this device.
  const draftKey = `ms_task_draft_${taskId}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) setDrafts(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, [draftKey]);
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(drafts));
    } catch {
      /* ignore */
    }
  }, [draftKey, drafts]);

  useEffect(() => {
    let alive = true;
    Promise.all([getTask(taskId), getMyFeedback(taskId).catch(() => [])]).then(([t, fb]) => {
      if (!alive) return;
      setTask(t);
      const map: Record<number, PartFeedback> = {};
      for (const f of fb) map[f.partId] = f;
      setFeedback(map);
      // start at the first question that still has open parts
      if (t) {
        const first = t.questions.findIndex((q) => q.parts.some((p) => !map[p.id]));
        setIndex(first < 0 ? t.questions.length : first);
      }
    });
    return () => {
      alive = false;
    };
  }, [taskId]);

  const totals = useMemo(() => {
    const fbs = Object.values(feedback);
    return {
      earned: fbs.reduce((n, f) => n + f.earned, 0),
      answered: fbs.length,
      parts: task ? partCount(task.questions) : 0,
    };
  }, [feedback, task]);

  if (task === undefined) return <div className="splash">Loading…</div>;
  if (task === null)
    return (
      <div className="cls">
        <header className="cls-top">
          <button className="back" onClick={onClose}>
            ← Home
          </button>
        </header>
        <div className="cls-body">
          <p className="sec-empty">This exercise list is not available.</p>
        </div>
      </div>
    );

  const closed = refused || isClosed(task.dueAt);
  const q = task.questions[index];
  const done = index >= task.questions.length;
  const open = q && !closed ? q.parts.filter((p) => !feedback[p.id]) : [];
  const ready = open.filter((p) => hasResponse(p.type, drafts[p.id]));

  async function check() {
    if (!q || ready.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const fb = await submitAnswers(
        task!.id,
        ready.map((p) => ({ partId: p.id, response: drafts[p.id] }))
      );
      const map: Record<number, PartFeedback> = {};
      for (const f of fb) map[f.partId] = f;
      setFeedback(map);
      setDrafts((d) => {
        const next = { ...d };
        for (const p of ready) delete next[p.id];
        return next;
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("closed")) {
        setRefused(true);
        // the due date was moved while the list was open: show the real one
        getTask(taskId).then((t) => t && setTask(t), () => {});
      }
      else setError(msg || "Could not send. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cls">
      <header className="cls-top">
        <button className="back" onClick={onClose}>
          ← Home
        </button>
        <span className="cls-title">{task.title}</span>
        <span className="cls-sub">
          {KIND_LABEL[task.kind]}
          {task.dueAt ? ` · ${closed ? `closed ${dayTimeLabel(task.dueAt)}` : whenLabel(task.dueAt)}` : ""}
        </span>
      </header>

      <nav className="tp-dots" aria-label="Questions">
        {task.questions.map((qq, i) => {
          const fbs = qq.parts.map((p) => feedback[p.id]);
          const state = fbs.every(Boolean) ? (fbs.every((f) => f!.correct) ? "right" : "mixed") : fbs.some(Boolean) ? "part" : "";
          return (
            <button
              key={qq.id}
              className={`tp-dot ${state} ${i === index ? "on" : ""}`}
              onClick={() => setIndex(i)}
              aria-label={`Question ${qq.no}`}
            >
              {qq.no}
            </button>
          );
        })}
        <button className={`tp-dot ${done ? "on" : ""}`} onClick={() => setIndex(task.questions.length)} aria-label="Summary">
          ✓
        </button>
      </nav>

      <div className="cls-body tp-body">
        {done ? (
          <div className="tp-summary">
            <h2>
              {totals.answered === totals.parts ? "All done" : `${totals.answered} of ${totals.parts} parts answered`}
            </h2>
            <p className="tp-score">
              {totals.earned} of {task.totalPoints} points
            </p>
            {closed && <p className="cls-muted">This list is closed.</p>}
            {!closed && totals.answered < totals.parts && (
              <button className="btn-primary" onClick={() => setIndex(task.questions.findIndex((qq) => qq.parts.some((p) => !feedback[p.id])))}>
                Continue
              </button>
            )}
            <button className="btn-ghost" onClick={onClose}>
              Back to home
            </button>
          </div>
        ) : (
          <>
            {closed && (
              <p className="tp-closed">
                {task.dueAt ? `This list closed on ${dayTimeLabel(task.dueAt)}.` : "This list is closed."} You can still
                look at your answers.
              </p>
            )}
            <QuestionView
              question={q}
              responses={closed ? {} : drafts}
              feedback={feedback}
              onChange={closed ? undefined : (pid, r) => setDrafts((d) => ({ ...d, [pid]: r }))}
            />
            {!closed && <p className="tp-paper">Work it out on paper, then type the result.</p>}
            {error && <p className="form-error">{error}</p>}
            <div className="tp-actions">
              <button className="btn-ghost" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                ← Back
              </button>
              {closed ? (
                <button className="btn-primary" onClick={() => setIndex(index + 1)}>
                  Next →
                </button>
              ) : open.length > 0 ? (
                <button className="btn-primary" disabled={busy || ready.length === 0} onClick={check}>
                  {busy ? "Checking…" : ready.length < open.length && ready.length > 0 ? `Check ${ready.length} of ${open.length}` : "Check"}
                </button>
              ) : (
                <button className="btn-primary" onClick={() => setIndex(index + 1)}>
                  Next →
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
