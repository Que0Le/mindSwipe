import { useState } from "react";
import type { Task } from "../../types";
import { handOutTask, setTaskDue } from "../../api";
import Dialog from "./Dialog";
import { KIND_LABEL, toLocalInput } from "./format";
import { errText } from "../../errors";

interface Props {
  task: Task;
  onClose: () => void;
  onDone: () => void;
}

/** Move a list's due date (students cannot answer after it, so a later date
 *  reopens a closed list), or hand out a list that was copied into a new
 *  group: a start, and a due date where the kind needs one. */
export default function DueDialog({ task, onClose, onDone }: Props) {
  const handOut = task.startsAt == null;
  const needsDue = task.kind === "homework";
  const [start, setStart] = useState(toLocalInput(new Date()));
  const [due, setDue] = useState(task.dueAt ? toLocalInput(new Date(task.dueAt)) : handOut ? "" : toLocalInput(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const closed = task.dueAt != null && Date.parse(task.dueAt) <= Date.now();

  async function save() {
    const s = handOut ? new Date(start) : task.startsAt ? new Date(task.startsAt) : null;
    const d = due ? new Date(due) : null;
    if (handOut && (!s || isNaN(s.getTime()))) return setError("Pick a start.");
    if ((needsDue || !handOut) && !d) return setError(needsDue ? "Homework needs a due date." : "Pick a date.");
    if (d && isNaN(d.getTime())) return setError("Pick a date.");
    if (d && s && d.getTime() <= s.getTime()) return setError("The due date must be after the start.");
    setBusy(true);
    setError(null);
    try {
      if (handOut) await handOutTask(task.id, s!.toISOString(), d ? d.toISOString() : null);
      else await setTaskDue(task.id, d!.toISOString());
      onDone();
    } catch (e) {
      setError(errText(e, handOut ? "Could not hand out the list." : "Could not change the due date."));
      setBusy(false);
    }
  }

  return (
    <Dialog title={handOut ? "Hand out" : "Due date"} onClose={onClose}>
      <p className="cls-muted">
        {task.title}
        {handOut ? ` · ${KIND_LABEL[task.kind]}` : ""}
        {closed ? " is closed: students can no longer answer it. A later date opens it again." : ""}
      </p>
      {handOut && (
        <label className="fld">
          <span>Starts</span>
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} autoFocus />
        </label>
      )}
      <label className="fld">
        <span>{handOut && !needsDue ? "Due (optional)" : "Due"}</span>
        <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} autoFocus={!handOut} />
      </label>
      <p className="cls-muted">
        {handOut ? "Students see it from the start." : ""} {due || !handOut ? "Students cannot answer after the due date." : ""}
      </p>
      {error && <p className="form-error">{error}</p>}
      <div className="author-actions">
        <button className="btn-primary" disabled={busy} onClick={save}>
          {busy ? "Saving…" : handOut ? "Hand out" : "Save"}
        </button>
        <button className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
