import { useState } from "react";
import type { PartFeedback } from "../../types";
import { getMyFeedback, getTask, getTaskCredit, submitAnswers } from "../../api";
import QuestionPlayer from "./QuestionPlayer";
import { Unavailable } from "./BackBar";
import { dayTimeLabel, isClosed, KIND_LABEL, whenLabel } from "./format";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";

interface Props {
  taskId: number;
  onClose: () => void;
}

/** A student works through an exercise list. "Check" sends a question's answers;
 *  the database grades them and sends back the verdict and solution. Paper is
 *  for the working; the answer fields are the evidence. Past the due date the
 *  list is read-only: what was sent, nothing more. */
export default function TaskPlayer({ taskId, onClose }: Props) {
  const loaded = useLoad(
    () => Promise.all([getTask(taskId), getMyFeedback(taskId).catch(() => [])]).then(([task, fb]) => ({ task, feedback: byPart(fb) })),
    [taskId]
  );
  // Bought material: who made it ("© P1 · used and adapted by T1 under licence")
  const credit = useLoad(() => getTaskCredit(taskId).catch(() => null), [taskId]).data ?? null;
  // The database refused an answer: the list closed while it was open here.
  const [refused, setRefused] = useState(false);

  // Loading failed (no connection, …): say so instead of loading forever.
  if (loaded.error)
    return <Unavailable backLabel="← Home" onBack={onClose} message="Could not load this exercise list. Check the connection and try again." />;
  if (!loaded.data) return <div className="splash">Loading…</div>;
  const { task, feedback } = loaded.data;
  if (task === null) return <Unavailable backLabel="← Home" onBack={onClose} message="This exercise list is not available." />;

  const t = task;
  const setFeedback = (f: Record<number, PartFeedback>) => loaded.setData((d) => d && { ...d, feedback: f });
  const closed = refused || isClosed(t.dueAt);

  return (
    <QuestionPlayer
      title={t.title}
      sub={`${KIND_LABEL[t.kind]}${t.dueAt ? ` · ${closed ? `closed ${dayTimeLabel(t.dueAt)}` : whenLabel(t.dueAt)}` : ""}${
        credit ? ` · ${/^(© [^,]+)/.exec(credit)?.[1] ?? "©"}` : ""
      }`}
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
      summaryNote={
        <>
          {closed && <p className="cls-muted">This list is closed.</p>}
          {credit && <p className="cls-muted tp-credit">{credit}</p>}
        </>
      }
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
            getTask(taskId).then((x) => x && loaded.setData((d) => d && { ...d, task: x }), () => {});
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
