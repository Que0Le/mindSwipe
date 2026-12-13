import { useEffect, useState } from "react";
import { useLoad } from "../useLoad";
import type { SetDraft } from "../../types";
import { editTask, getTaskDraft } from "../../api";
import type { ClassCtx } from "./Classroom";
import QuestionsForm, { draftProblem, missingAnswers } from "./QuestionsForm";
import { LIST_CHANNEL, useUnsavedWarning } from "./format";
import { errText } from "../../errors";
import EditTips from "./EditTips";
import { ask } from "../Ask";

interface Props {
  ctx: ClassCtx;
  taskId: number;
  /** The class it belongs to, for the way back. */
  groupId: number | null;
}

/** Edit one class's copy of a handed-out list (opened in a new tab). Once
 *  students have answered, only wording, answers, solutions and points can
 *  change; the database checks that too. */
export default function TaskEditor({ ctx, taskId, groupId }: Props) {
  const [draft, setDraft] = useState<SetDraft | null>(null);
  const [locked, setLocked] = useState(false);
  const [classId, setClassId] = useState<number | null>(groupId);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stored = useLoad(
    async () => {
      const r = await getTaskDraft(taskId);
      if (!r) throw new Error("This list is not in one of your classes.");
      return r;
    },
    [taskId],
    "Could not load the list."
  );
  useEffect(() => {
    const r = stored.data;
    if (!r) return;
    setDraft(r.draft);
    setLocked(r.answered);
    setClassId(r.task.groupId);
    ctx.go({ page: "task", taskId, groupId: r.task.groupId, title: r.draft.title }, true); // the saved title in the URL
  }, [stored.data]); // eslint-disable-line react-hooks/exhaustive-deps

  useUnsavedWarning(dirty);

  if (stored.error && !draft) return <p className="form-error">{stored.error}</p>;
  if (!draft) return <p className="sec-empty">Loading…</p>;

  const update = (fn: (d: SetDraft) => SetDraft) => {
    setDraft((d) => (d ? fn(d) : d));
    setDirty(true);
    setSaved(false);
  };

  async function save() {
    if (!draft) return;
    const missing = missingAnswers(draft.questions);
    const problem =
      draftProblem(draft) ?? (missing.length ? `${missing.join(", ")} still need${missing.length === 1 ? "s" : ""} an answer.` : null);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      await editTask(taskId, draft);
      stored.reload();
      setDirty(false);
      setSaved(true);
      // tell the class page in the other tab
      new BroadcastChannel(LIST_CHANNEL).postMessage({ taskId });
    } catch (e) {
      setError(errText(e, "Could not save."));
    } finally {
      setSaving(false);
    }
  }

  const className = (classId != null && ctx.nameOf(classId)) || "the class";

  return (
    <div className="cls-page cls-editor">
      <div className="cls-edhead">
        <input
          className="cls-title-input"
          value={draft.title}
          placeholder="Title for students"
          aria-label="Title for students"
          onChange={(e) => update((d) => ({ ...d, title: e.target.value }))}
        />
      </div>
      <div className="cls-edmeta">
        <span className="cls-muted cls-edmeta-text">
          For <strong>{className}</strong>.{" "}
          {locked
            ? "Students have answered this list: wording, answers, solutions and points can change (everyone is regraded at once); questions, parts and choices can't be added or removed."
            : "Changes apply to this class only. Your own list stays as it is."}
        </span>
        <span className="cls-edtools">
          <EditTips />
        </span>
      </div>

      <QuestionsForm
        questions={draft.questions}
        locked={locked}
        onChange={(fn) => update((d) => ({ ...d, questions: fn(d.questions) }))}
      />

      {error && <p className="form-error">{error}</p>}
      {saved && <p className="cls-notice">Saved. Students see the change now.</p>}
      <div className="author-actions cls-sticky">
        <button className="btn-primary" disabled={saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          className="btn-secondary"
          onClick={async () => {
            if (dirty && !(await ask({ title: "Leave without saving?", message: "Your changes are lost.", confirm: "Leave", danger: true }))) return;
            window.close(); // works when opened with "Edit in new tab"
            ctx.go(classId != null ? { page: "group", groupId: classId } : { page: "home" });
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
