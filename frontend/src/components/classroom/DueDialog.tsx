import { useState } from "react";
import type { Task } from "../../types";
import { setTaskDue } from "../../api";
import { useEscape } from "./useEscape";
import { errText, toLocalInput } from "./format";

interface Props {
  task: Task;
  onClose: () => void;
  onDone: () => void;
}

/** Move a list's due date. Students cannot answer after it, so a later date
 *  reopens a closed list. */
export default function DueDialog({ task, onClose, onDone }: Props) {
  const [due, setDue] = useState(toLocalInput(new Date(task.dueAt ?? Date.now())));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEscape(onClose);

  const closed = task.dueAt != null && Date.parse(task.dueAt) <= Date.now();

  async function save() {
    const d = new Date(due);
    if (isNaN(d.getTime())) return setError("Pick a date.");
    if (d.getTime() <= Date.parse(task.startsAt)) return setError("The due date must be after the start.");
    setBusy(true);
    setError(null);
    try {
      await setTaskDue(task.id, d.toISOString());
      onDone();
    } catch (e) {
      setError(errText(e, "Could not change the due date."));
      setBusy(false);
    }
  }

  return (
    <div className="tool-scrim" onClick={onClose}>
      <div className="tool-modal cls-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Due date">
        <h2>Due date</h2>
        <p className="cls-muted">
          {task.title}
          {closed ? " is closed: students can no longer answer it. A later date opens it again." : ""}
        </p>
        <label className="fld">
          <span>Due</span>
          <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} autoFocus />
        </label>
        <p className="cls-muted">Students cannot answer after this.</p>
        {error && <p className="form-error">{error}</p>}
        <div className="author-actions">
          <button className="btn-primary" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
