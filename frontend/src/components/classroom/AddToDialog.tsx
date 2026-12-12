import { useState } from "react";
import type { QSet } from "../../types";
import Dialog from "./Dialog";
import { plural } from "./format";

/** Which of my lists the picked questions go to (at the end). */
export default function AddToDialog(props: {
  lists: QSet[];
  initial: number | null;
  count: number;
  onAdd: (setId: number) => void;
  onClose: () => void;
}) {
  const ordered = [...props.lists].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [to, setTo] = useState<number | null>(props.initial ?? ordered[0]?.id ?? null);
  return (
    <Dialog title="Add to list" onClose={props.onClose}>
      <p className="cls-muted">
        {plural(props.count, "question")} go to the end of the list, as copies you can edit.
      </p>
      <label className="fld">
        <span>List</span>
        <select value={to ?? ""} onChange={(e) => setTo(Number(e.target.value))} autoFocus>
          {ordered.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
              {s.folder ? ` · ${s.folder}` : ""} ({s.questionCount})
            </option>
          ))}
        </select>
      </label>
      <div className="author-actions">
        <button className="btn-primary" disabled={to == null} onClick={() => to != null && props.onAdd(to)}>
          Add
        </button>
        <button className="btn-secondary" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
