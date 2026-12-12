import { useEffect, useState } from "react";
import type { PartFeedback, Task } from "../../types";
import { getMyFeedback, getTask, submitAnswers } from "../../api";
import QuestionPlayer from "./QuestionPlayer";
import { Unavailable } from "./BackBar";
import { dayTimeLabel, isClosed, KIND_LABEL, whenLabel } from "./format";
import { errText } from "../../errors";

interface Props {
  taskId: number;
  onClose: () => void;
}

/** A student works through an exercise list. "Check" sends a question's answers;
 *  the database grades them and sends back the verdict and solution. Paper is
 *  for the working; the answer fields are the evidence. Past the due date the
 *  list is read-only: what was sent, nothing more. */
export default function TaskPlayer({ taskId, onClose }: Props) {
  const [task, setTask] = useState<Task | null | undefined>(undefined);
  const [feedback, setFeedback] = useState<Record<number, PartFeedback> | null>(null);
  // The database refused an answer: the list closed while it was open here.
  const [refused, setRefused] = useState(false);
  // Loading failed (no connection, …): say so instead of loading forever.
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getTask(taskId), getMyFeedback(taskId).catch(() => [])]).then(
      ([t, fb]) => {
        if (!alive) return;
        setTask(t);
        setFeedback(byPart(fb));
      },
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, [taskId]);

  if (failed)
    return <Unavailable backLabel="← Home" onBack={onClose} message="Could not load this exercise list. Check the connection and try again." />;
  if (task === undefined || feedback === null) return <div className="splash">Loading…</div>;
  if (task === null) return <Unavailable backLabel="← Home" onBack={onClose} message="This exercise list is not available." />;

  const t = task;
  const closed = refused || isClosed(t.dueAt);

  return (
    <QuestionPlayer
      title={t.title}
      sub={`${KIND_LABEL[t.kind]}${t.dueAt ? ` · ${closed ? `closed ${dayTimeLabel(t.dueAt)}` : whenLabel(t.dueAt)}` : ""}`}
      questions={t.questions}
      totalPoints={t.totalPoints}
      feedback={feedback}
      closed={closed}
      closedNote={
        closed && (
          <p className="tp-closed">
            {t.dueAt ? `This list closed on ${dayTimeLabel(t.dueAt)}.` : "This list is closed."} You can still look at
            your answers.
          </p>
        )
      }
      summaryNote={closed && <p className="cls-muted">This list is closed.</p>}
      hint="Work it out on paper, then type the result."
      draftKey={`ms_task_draft_${taskId}`}
      onCheck={async (answers) => {
        try {
          // the server answers with all feedback for this list
          setFeedback(byPart(await submitAnswers(t.id, answers)));
        } catch (e) {
          const msg = errText(e, "");
          if (msg.includes("closed")) {
            setRefused(true);
            // the due date was moved while the list was open: show the real one
            getTask(taskId).then((x) => x && setTask(x), () => {});
            throw new Error(""); // nothing to add: the list now shows as closed
          }
          throw new Error(msg || "Could not send. Check the connection and try again.");
        }
      }}
      onClose={onClose}
      backLabel="← Home"
      closeLabel="Back to home"
    />
  );
}

function byPart(fb: PartFeedback[]): Record<number, PartFeedback> {
  const map: Record<number, PartFeedback> = {};
  for (const f of fb) map[f.partId] = f;
  return map;
}
