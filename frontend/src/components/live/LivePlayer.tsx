import { useEffect } from "react";
import type { LiveSeat, PartFeedback, PartStats, PlayerPart, PlayerQuestion } from "../../types";
import { getLiveStats, openLiveTask, submitLive } from "../../api";
import { liveDraftKey, shownRows, twoWrong } from "../../liveGroup";
import { errText } from "../../errors";
import RichText from "../RichText";
import { useLoad } from "../useLoad";
import { Unavailable } from "../classroom/BackBar";
import QuestionPlayer from "../classroom/QuestionPlayer";
import ClassAnswers, { ChoiceLabel, type BarRow } from "./ClassAnswers";
import { usePoll } from "./usePoll";

const STATS_MS = 10_000;

interface Props {
  taskId: number;
  me: LiveSeat;
  /** Someone else is on this device. */
  onNotYou: () => void;
  /** The server refused an answer: look again where this device stands. */
  onRefused: () => void;
  onClose: () => void;
}

/** The group's exercise list on a student's device. Either each answer is
 *  checked at once and the first one counts, or answers are only sent, can be
 *  changed, and the teacher checks for everyone. After the end it stays to read. */
export default function LivePlayer({ taskId, me, onNotYou, onRefused, onClose }: Props) {
  // loaded again when the results come out
  const loaded = useLoad(() => openLiveTask(taskId), [taskId, me.released]);
  const stats = usePoll(me.shown && me.released ? () => getLiveStats(taskId) : null, STATS_MS, () => false);
  const answered = loaded.data?.feedback.length;
  const { refresh } = stats;
  useEffect(() => {
    if (answered) void refresh(); // one more question whose answers may be seen
  }, [answered, refresh]);

  const ended = me.state === "ended";
  if (loaded.error) return <Unavailable backLabel="← Home" onBack={onClose} message={`${loaded.error} Reload the page to try again.`} />;
  if (!loaded.data) return <div className="splash">Loading…</div>;
  const { set, together, released, feedback, submitted } = loaded.data;
  const graded = feedback.filter((f) => f.points > 0);
  const checked = together && released;

  return (
    <QuestionPlayer
      key={String(released)} // the results open on the score
      title={set.title}
      sub={
        <button className="jn-me" title={`Not ${me.name}?`} onClick={onNotYou}>
          {me.name}
        </button>
      }
      questions={set.questions}
      totalPoints={set.totalPoints}
      feedback={Object.fromEntries(feedback.map((f): [number, PartFeedback] => [f.partId, f]))}
      submitted={released ? undefined : Object.fromEntries(submitted.map((s) => [s.partId, s.response]))}
      closed={ended || checked}
      closedNote={ended && !checked && <p className="tp-closed">This live practice has ended. You can still look at your answers.</p>}
      summaryNote={
        <p className="cls-muted">
          {checked
            ? "Your teacher has checked the answers. Tap a number above to see each question."
            : together && !released
              ? "You can change your answers until your teacher checks them. Stay on this page."
              : !ended && "Stay on this page: your teacher may start another list."}
        </p>
      }
      hint={
        !released
          ? "You see the result when your teacher checks for everyone."
          : twoWrong(graded)
            ? "Stuck? Ask your neighbour or your teacher."
            : "Work it out on paper, then type the result."
      }
      after={me.shown && stats.data ? (q) => <Shown question={q} stats={stats.data!} feedback={feedback} /> : undefined}
      draftKey={liveDraftKey(taskId)}
      onCheck={async (answers) => {
        try {
          const now = await submitLive(taskId, answers);
          loaded.setData((d) => d && { ...d, ...now });
        } catch (e) {
          onRefused();
          throw new Error(errText(e, "Could not send. Check the connection and try again."));
        }
      }}
      onClose={onClose}
      backLabel="← Home"
      closeLabel="Back to home"
    />
  );
}

/** Under a question: what the class answered, once the teacher shows it. */
function Shown({ question, stats, feedback }: { question: PlayerQuestion; stats: PartStats[]; feedback: PartFeedback[] }) {
  const parts = question.parts.flatMap((p) => {
    const s = stats.find((x) => x.partId === p.id);
    const fb = feedback.find((f) => f.partId === p.id);
    return s && fb ? [{ p, s, fb }] : [];
  });
  if (parts.length === 0) return null;
  return (
    <section className="jn-shown" aria-label="What the class answered">
      <h3>The class</h3>
      {parts.map(({ p, s, fb }) => (
        <div key={p.id}>
          {question.parts.length > 1 && <span className="cls-muted">{p.label})</span>}
          {s.few ? <p className="cls-muted">Shown once 5 have answered.</p> : <PartShown p={p} s={s} fb={fb} />}
        </div>
      ))}
    </section>
  );
}

function PartShown({ p, s, fb }: { p: PlayerPart; s: Extract<PartStats, { few: false }>; fb: PartFeedback }) {
  const key = fb.key == null ? [] : Array.isArray(fb.key) ? fb.key : [fb.key];
  const counts = { answered: s.answered, students: s.students };
  if (p.type === "choice") {
    const rows = p.choices.map(
      (c, i): BarRow => ({ key: c.id, label: <ChoiceLabel part={p} i={i} />, count: s.choices[c.id] ?? 0, right: key.includes(c.id) })
    );
    return <ClassAnswers {...counts} rows={rows} allRight={key.length > 1 ? s.right : undefined} />;
  }
  const bar = (r: { text: string; count: number; correct: boolean }): BarRow => ({
    key: r.correct ? "right" : r.text,
    label: <RichText text={r.text} compact />,
    count: r.count,
    right: r.correct,
  });
  const { top, rest, others } = shownRows(key.join(" / "), s);
  return <ClassAnswers {...counts} rows={top.map(bar)} rest={rest.map(bar)} others={others} />;
}
