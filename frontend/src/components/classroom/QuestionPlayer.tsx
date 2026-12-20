import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { PartFeedback, PartResponse, PlayerPart, PlayerQuestion, ReactionKind } from "../../types";
import { partCount } from "../../api";
import { hasResponse } from "../../answers";
import QuestionView from "./QuestionView";
import BackBar from "./BackBar";
import { useStoredChoice } from "./useStored";
import { readJson, writeJson } from "../../storage";
import { errText } from "../../errors";

/** How the learner goes through the questions. A question is a post: on a
 *  phone they swipe from one to the next like short videos; on a desktop they
 *  page with Back / Next. Kept per device; later a choice per user, with more
 *  ways (one long page, …). */
export type PlayerMode = "swipe" | "pages";
/** Where the choice is kept on this device (also set on the Settings page). */
export const PLAYER_MODE_KEY = "ms_player_mode";
export const MODES: readonly PlayerMode[] = ["swipe", "pages"];
/** Until the learner picks one: swipe on phones and touch screens. */
export const deviceMode = (): PlayerMode =>
  window.matchMedia("(pointer: coarse), (max-width: 720px)").matches ? "swipe" : "pages";

export interface PlayerProps {
  title: string;
  /** Under the title: kind and due date, or subject and author. */
  sub: ReactNode;
  questions: PlayerQuestion[];
  totalPoints: number;
  /** What the server said about answered parts, by part id. */
  feedback: Record<number, PartFeedback>;
  /** Answers are only sent, not checked (live practice, check together): what was
   *  sent, by part id. It can still be changed; the button says Submit. */
  submitted?: Record<number, PartResponse>;
  /** Under a question, e.g. what the class answered. */
  after?: (q: PlayerQuestion) => ReactNode;
  /** Read-only: answers can no longer be sent. */
  closed?: boolean;
  /** Shown above the first question (e.g. why it is closed). */
  closedNote?: ReactNode;
  /** In the summary, under the score. */
  summaryNote?: ReactNode;
  /** Extra buttons in the summary, before the one that leaves. */
  summaryActions?: ReactNode;
  /** A line under each open question ("Work it out on paper …"). */
  hint?: string;
  /** Unsent answers are kept on this device under this key. */
  draftKey?: string;
  /** Send these parts. Updates `feedback` in the parent; throws to show a message. */
  onCheck: (answers: { partId: number; response: PartResponse }[]) => Promise<void>;
  /** Reveal parts: react to what was revealed. Without it, no reaction buttons. */
  onReact?: (partId: number, kind: ReactionKind | null) => void;
  onClose: () => void;
  backLabel: string;
  closeLabel: string;
}

/** The player shared by exercise lists and public sets: one question per
 *  screen (swipe) or per page (Back / Next), "Check" per question, the
 *  verdict and solution from the server, a summary at the end. */
export default function QuestionPlayer(props: PlayerProps) {
  const { questions, feedback, submitted, closed = false, draftKey } = props;
  const [drafts, setDrafts] = useState<Record<number, PartResponse>>(() =>
    draftKey ? readJson<Record<number, PartResponse>>(draftKey, {}) : {}
  );
  const firstOpen = () => questions.findIndex((qq) => qq.parts.some((p) => !feedback[p.id] && !submitted?.[p.id]));
  // start at the first question that still has open parts
  const [index, setIndex] = useState(() => {
    const i = firstOpen();
    return i < 0 ? questions.length : i;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ q: number; text: string } | null>(null);
  const [mode, switchMode] = useStoredChoice<PlayerMode>(PLAYER_MODE_KEY, MODES, deviceMode);
  const scroller = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);

  // Unsent answers survive a reload or a lost connection on this device.
  useEffect(() => {
    if (draftKey) writeJson(draftKey, drafts);
  }, [draftKey, drafts]);

  const totals = useMemo(() => {
    const fbs = Object.values(feedback).filter((f) => !f.blank);
    return {
      earned: fbs.reduce((n, f) => n + f.earned, 0),
      answered: submitted ? Object.keys(submitted).length : fbs.length,
      parts: partCount(questions),
    };
  }, [feedback, submitted, questions]);

  // Swipe: open on the current question (the first open one, or after a mode switch).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (mode === "swipe" && el) el.scrollTo({ top: index * el.clientHeight });
    // only when the swipe view appears (index left out on purpose: scrolling sets it)
  }, [mode]);

  const n = questions.length;
  const openParts = (q: PlayerQuestion) => (closed ? [] : q.parts.filter((p) => !feedback[p.id]));
  // a reveal part is always ready: there is nothing to fill in
  const readyParts = (q: PlayerQuestion) =>
    openParts(q).filter((p) => p.type === "reveal" || hasResponse(p.type, drafts[p.id]));
  // everything sent and nothing changed since: on to the next question
  const allSent = (q: PlayerQuestion) => readyParts(q).length === 0 && openParts(q).every((p) => submitted?.[p.id]);
  const allReveal = useMemo(() => questions.every((qq) => qq.parts.every((p) => p.type === "reveal")), [questions]);

  /** Show question `i` (n: the summary). */
  function goTo(i: number) {
    setIndex(i);
    const el = scroller.current;
    if (mode === "swipe" && el) el.scrollTo({ top: i * el.clientHeight, behavior: "smooth" });
  }

  async function check(q: PlayerQuestion) {
    const ready = readyParts(q);
    if (ready.length === 0) return;
    setBusy(true);
    setError(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // a hanging connection must not leave the button on "Checking…"; an
      // answer that arrives later still shows (the parent updates feedback)
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Could not send. Try again.")), CHECK_TIMEOUT_MS);
      });
      await Promise.race([props.onCheck(ready.map((p) => ({ partId: p.id, response: drafts[p.id] ?? {} }))), timeout]);
      setDrafts((d) => {
        const next = { ...d };
        for (const p of ready) delete next[p.id];
        return next;
      });
      // the phone keyboard goes away, so the verdict and solution are in view
      (document.activeElement as HTMLElement | null)?.blur();
    } catch (e) {
      const msg = errText(e, "");
      if (msg) setError({ q: q.id, text: msg });
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  /** Enter in an answer field: on to the next empty field of the question, or
   *  Check when there is none. Enter on a choice checks too (Space still ticks
   *  it), so a click and then Enter sends the answer instead of unticking it. */
  function onEnter(e: KeyboardEvent<HTMLDivElement>, q: PlayerQuestion) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    if (!t.matches(".qv-input, .qv-choice")) return;
    e.preventDefault();
    if (t.matches(".qv-input")) {
      const fields = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>(".qv-input:not(:disabled)"));
      const next = fields.slice(fields.indexOf(t as HTMLInputElement) + 1).find((f) => f.value.trim() === "");
      if (next) {
        next.focus();
        return;
      }
    }
    if (!busy && readyParts(q).length > 0) void check(q);
  }

  // Enter with nothing focused checks (or reveals) the question in view, or
  // goes on to the next one once it is answered. Both views: a desktop can be
  // in Swipe too.
  const enterRef = useRef<() => void>(() => {});
  enterRef.current = () => {
    if (busy || index >= n) return;
    const q = questions[index];
    if (allSent(q)) goTo(index + 1);
    else if (readyParts(q).length > 0) void check(q);
  };
  useEffect(() => {
    // Was the focus last moved by a click or by the keyboard (Tab)?
    let byPointer = false;
    const onPointer = () => (byPointer = true);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Tab") byPointer = false;
      if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      // a field, or a button reached with Tab, keeps its own Enter; a button
      // just clicked with the mouse (a question number) does not
      const a = document.activeElement;
      if (a && a !== document.body && a.matches("input, textarea, select, [contenteditable]")) return;
      if (a && a.matches("button, a") && !byPointer) return;
      e.preventDefault();
      enterRef.current();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  /** Check, Reveal or Submit for a question; nothing once it is answered. */
  const checkButton = (q: PlayerQuestion) => {
    const open = openParts(q);
    if (open.length === 0) return null;
    const ready = readyParts(q).length;
    const swipe = mode === "swipe";
    return (
      <button
        className={`btn-primary ${swipe ? "tp-check" : ""} ${swipe && isReveal(open) ? "tp-reveal" : ""}`}
        disabled={busy || ready === 0}
        onClick={() => check(q)}
      >
        {submitted ? submitLabel(busy, allSent(q)) : checkLabel(busy, ready, open, q.parts.length, swipe ? "Tap to reveal" : "Reveal")}
      </button>
    );
  };

  /** One question with its answer fields. */
  const questionBlock = (q: PlayerQuestion) => {
    const open = openParts(q);
    return (
      <div className="tp-q" onKeyDown={(e) => onEnter(e, q)}>
        <QuestionView
          question={q}
          responses={closed ? {} : { ...submitted, ...drafts }}
          feedback={feedback}
          onChange={closed ? undefined : (pid, r) => setDrafts((d) => ({ ...d, [pid]: r }))}
          onReact={props.onReact}
        />
        {props.after?.(q)}
        {open.length > 0 && props.hint && <p className="tp-paper">{props.hint}</p>}
        {error?.q === q.id && <p className="form-error">{error.text}</p>}
        {mode === "swipe" && checkButton(q)}
      </div>
    );
  };

  const summary = (
    <div className="tp-summary">
      <h2>
        {totals.answered === totals.parts
          ? submitted
            ? "All submitted"
            : "All done"
          : `${totals.answered} of ${totals.parts} ${submitted ? "parts submitted" : allReveal ? "revealed" : "parts answered"}`}
      </h2>
      {props.totalPoints > 0 && !submitted && (
        <p className="tp-score">
          {totals.earned} of {props.totalPoints} points
        </p>
      )}
      {props.summaryNote}
      {!closed && totals.answered < totals.parts && (
        <button className="btn-primary" onClick={() => goTo(firstOpen())}>
          Continue
        </button>
      )}
      {props.summaryActions}
      <button className="btn-secondary" onClick={props.onClose}>
        {props.closeLabel}
      </button>
    </div>
  );

  const dots = (
    <nav className="tp-dots" aria-label="Questions">
      {questions.map((qq, i) => (
        <button
          key={qq.id}
          className={`tp-dot ${dotState(qq, feedback, submitted)} ${i === index ? "on" : ""}`}
          onClick={() => goTo(i)}
          aria-label={`Question ${qq.no}`}
        >
          {qq.no}
        </button>
      ))}
      <button className={`tp-dot ${index >= n ? "on" : ""}`} onClick={() => goTo(n)} aria-label="Summary">
        ✓
      </button>
    </nav>
  );

  return (
    <div className="cls">
      <BackBar backLabel={props.backLabel} onBack={props.onClose}>
        <span className="cls-title">{props.title}</span>
        <span className="cls-sub">{props.sub}</span>
        <button
          className="tp-mode"
          onClick={() => switchMode(mode === "swipe" ? "pages" : "swipe")}
          title={mode === "swipe" ? "Show one question per page, with Back and Next" : "Swipe from question to question"}
        >
          {mode === "swipe" ? "Pages" : "Swipe"}
        </button>
      </BackBar>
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
          {questions.map((qq, i) => (
            <section className="tp-slot" key={qq.id} aria-label={`Question ${qq.no} of ${n}`}>
              <div className="tp-card">
                {i === 0 && props.closedNote}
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
              {props.closedNote}
              {questionBlock(questions[index])}
              <div className="tp-actions">
                <button className="btn-secondary" disabled={index === 0} onClick={() => goTo(index - 1)}>
                  ← Back
                </button>
                {checkButton(questions[index])}
                {/* always there: a question can be skipped or left half done */}
                <button
                  className={allSent(questions[index]) ? "btn-primary" : "btn-secondary"}
                  onClick={() => goTo(index + 1)}
                >
                  Next →
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Only reveal parts are open: the button reveals instead of checking. */
const isReveal = (open: PlayerPart[]) => open.length > 0 && open.every((p) => p.type === "reveal");

/** How long a Check may take before the player gives up waiting. */
const CHECK_TIMEOUT_MS = 15_000;

/** The colour of a question's number: all answered (and right, or not), or begun. */
function dotState(q: PlayerQuestion, feedback: PlayerProps["feedback"], submitted: PlayerProps["submitted"]): string {
  const fbs = q.parts.map((p) => feedback[p.id]);
  if (fbs.every(Boolean)) return fbs.every((f) => f.correct) ? "right" : "mixed";
  return fbs.some(Boolean) || q.parts.every((p) => submitted?.[p.id]) ? "part" : "";
}

const submitLabel = (busy: boolean, sent: boolean) => (busy ? "Submitting…" : sent ? "Submitted ✓" : "Submit");

/** The Check button's text. With several parts and none filled in, it names
 *  the parts still to answer ("Answer b to check"), so a disabled button says why. */
function checkLabel(busy: boolean, ready: number, open: PlayerPart[], partsInQuestion: number, reveal: string): string {
  if (isReveal(open)) return busy ? "Revealing…" : reveal;
  if (busy) return "Checking…";
  if (ready === 0 && partsInQuestion > 1) {
    const labels = open.filter((p) => p.type !== "reveal").map((p) => p.label);
    if (labels.length > 0) return `Answer ${joinLabels(labels)} to check`;
  }
  return ready < open.length && ready > 0 ? `Check ${ready} of ${open.length}` : "Check";
}

/** a · a and b · a, b and c */
const joinLabels = (l: string[]) => (l.length === 1 ? l[0] : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
