import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PartFeedback, PartResponse, Task, TaskQuestion } from "../../types";
import { getMyFeedback, getTask, partCount, submitAnswers } from "../../api";
import { hasResponse } from "../../answers";
import QuestionView from "./QuestionView";
import { dayTimeLabel, isClosed, KIND_LABEL, whenLabel } from "./format";

interface Props {
  taskId: number;
  onClose: () => void;
}

/** How the student goes through the questions. A question is a post: on a
 *  phone they swipe from one to the next like short videos; on a desktop they
 *  page with Back / Next. Kept per device; later a choice per user, with more
 *  ways (one long page, …). */
export type PlayerMode = "swipe" | "pages";
const MODE_KEY = "ms_player_mode";
function initialMode(): PlayerMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === "swipe" || saved === "pages") return saved;
  } catch {
    /* ignore */
  }
  return window.matchMedia("(pointer: coarse), (max-width: 720px)").matches ? "swipe" : "pages";
}

/** A student works through an exercise list. "Check" sends a question's answers;
 *  the database grades them and sends back the verdict and solution. Paper is
 *  for the working; the answer fields are the evidence. Past the due date the
 *  list is read-only: what was sent, nothing more. */
export default function TaskPlayer({ taskId, onClose }: Props) {
  const [task, setTask] = useState<Task | null | undefined>(undefined);
  const [feedback, setFeedback] = useState<Record<number, PartFeedback>>({});
  const [drafts, setDrafts] = useState<Record<number, PartResponse>>({});
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ q: number; text: string } | null>(null);
  // The database refused an answer: the list closed while it was open here.
  const [refused, setRefused] = useState(false);
  const [mode, setMode] = useState<PlayerMode>(initialMode);
  const scroller = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);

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

  // Swipe: open on the current question (the first open one, or after a mode switch).
  const loaded = Boolean(task);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (mode === "swipe" && el) el.scrollTo({ top: index * el.clientHeight });
    // only when the swipe view appears (index left out on purpose: scrolling sets it)
  }, [mode, loaded]);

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

  const t = task;
  const n = t.questions.length;
  const closed = refused || isClosed(t.dueAt);
  const openParts = (q: TaskQuestion) => (closed ? [] : q.parts.filter((p) => !feedback[p.id]));
  const readyParts = (q: TaskQuestion) => openParts(q).filter((p) => hasResponse(p.type, drafts[p.id]));
  const firstOpen = () => t.questions.findIndex((qq) => qq.parts.some((p) => !feedback[p.id]));

  /** Show question `i` (n: the summary). */
  function goTo(i: number) {
    setIndex(i);
    const el = scroller.current;
    if (mode === "swipe" && el) el.scrollTo({ top: i * el.clientHeight, behavior: "smooth" });
  }

  function switchMode(m: PlayerMode) {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* ignore */
    }
  }

  async function check(q: TaskQuestion) {
    const ready = readyParts(q);
    if (ready.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const fb = await submitAnswers(
        t.id,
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
      // the phone keyboard goes away, so the verdict and solution are in view
      (document.activeElement as HTMLElement | null)?.blur();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("closed")) {
        setRefused(true);
        // the due date was moved while the list was open: show the real one
        getTask(taskId).then((x) => x && setTask(x), () => {});
      } else setError({ q: q.id, text: msg || "Could not send. Check the connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const closedNote = closed && (
    <p className="tp-closed">
      {t.dueAt ? `This list closed on ${dayTimeLabel(t.dueAt)}.` : "This list is closed."} You can still look at your
      answers.
    </p>
  );

  /** One question with its answer fields and its Check button. */
  const questionBlock = (q: TaskQuestion) => {
    const open = openParts(q);
    const ready = readyParts(q);
    return (
      <>
        <QuestionView
          question={q}
          responses={closed ? {} : drafts}
          feedback={feedback}
          onChange={closed ? undefined : (pid, r) => setDrafts((d) => ({ ...d, [pid]: r }))}
        />
        {open.length > 0 && <p className="tp-paper">Work it out on paper, then type the result.</p>}
        {error?.q === q.id && <p className="form-error">{error.text}</p>}
        {open.length > 0 && mode === "swipe" && (
          <button className="btn-primary tp-check" disabled={busy || ready.length === 0} onClick={() => check(q)}>
            {checkLabel(busy, ready.length, open.length)}
          </button>
        )}
      </>
    );
  };

  const summary = (
    <div className="tp-summary">
      <h2>{totals.answered === totals.parts ? "All done" : `${totals.answered} of ${totals.parts} parts answered`}</h2>
      <p className="tp-score">
        {totals.earned} of {t.totalPoints} points
      </p>
      {closed && <p className="cls-muted">This list is closed.</p>}
      {!closed && totals.answered < totals.parts && (
        <button className="btn-primary" onClick={() => goTo(firstOpen())}>
          Continue
        </button>
      )}
      <button className="btn-ghost" onClick={onClose}>
        Back to home
      </button>
    </div>
  );

  const dots = (
    <nav className="tp-dots" aria-label="Questions">
      {t.questions.map((qq, i) => {
        const fbs = qq.parts.map((p) => feedback[p.id]);
        const state = fbs.every(Boolean) ? (fbs.every((f) => f!.correct) ? "right" : "mixed") : fbs.some(Boolean) ? "part" : "";
        return (
          <button key={qq.id} className={`tp-dot ${state} ${i === index ? "on" : ""}`} onClick={() => goTo(i)} aria-label={`Question ${qq.no}`}>
            {qq.no}
          </button>
        );
      })}
      <button className={`tp-dot ${index >= n ? "on" : ""}`} onClick={() => goTo(n)} aria-label="Summary">
        ✓
      </button>
    </nav>
  );

  return (
    <div className="cls">
      <header className="cls-top">
        <button className="back" onClick={onClose}>
          ← Home
        </button>
        <span className="cls-title">{t.title}</span>
        <span className="cls-sub">
          {KIND_LABEL[t.kind]}
          {t.dueAt ? ` · ${closed ? `closed ${dayTimeLabel(t.dueAt)}` : whenLabel(t.dueAt)}` : ""}
        </span>
        <button
          className="tp-mode"
          onClick={() => switchMode(mode === "swipe" ? "pages" : "swipe")}
          title={mode === "swipe" ? "Show one question per page, with Back and Next" : "Swipe from question to question"}
        >
          {mode === "swipe" ? "Pages" : "Swipe"}
        </button>
      </header>
      {dots}

      {mode === "swipe" ? (
        // One question per screen; swipe up for the next. While typing, snapping
        // pauses, so the phone keyboard cannot jump to another question.
        <div
          className={`tp-swipe ${typing ? "typing" : ""}`}
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            const i = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
            if (i !== index) setIndex(i);
          }}
          onFocus={(e) => e.target instanceof HTMLInputElement && setTyping(true)}
          onBlur={() => setTyping(false)}
        >
          {t.questions.map((qq, i) => (
            <section className="tp-slot" key={qq.id} aria-label={`Question ${qq.no} of ${n}`}>
              <div className="tp-card">
                {i === 0 && closedNote}
                {questionBlock(qq)}
              </div>
            </section>
          ))}
          <section className="tp-slot" aria-label="Result">
            <div className="tp-card">{summary}</div>
          </section>
        </div>
      ) : (
        <div className="cls-body tp-body">
          {index >= n ? (
            summary
          ) : (
            <>
              {closedNote}
              {questionBlock(t.questions[index])}
              <div className="tp-actions">
                <button className="btn-ghost" disabled={index === 0} onClick={() => goTo(index - 1)}>
                  ← Back
                </button>
                {openParts(t.questions[index]).length > 0 ? (
                  <button
                    className="btn-primary"
                    disabled={busy || readyParts(t.questions[index]).length === 0}
                    onClick={() => check(t.questions[index])}
                  >
                    {checkLabel(busy, readyParts(t.questions[index]).length, openParts(t.questions[index]).length)}
                  </button>
                ) : (
                  <button className="btn-primary" onClick={() => goTo(index + 1)}>
                    Next →
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function checkLabel(busy: boolean, ready: number, open: number): string {
  if (busy) return "Checking…";
  return ready < open && ready > 0 ? `Check ${ready} of ${open}` : "Check";
}
