import { useEffect, useState } from "react";
import type { ClassGroup, GroupPerson, Task } from "../../types";
import { archiveGroup, getGroupPeople, getGroupTasks, groupLabel, newSchoolYear, renameGroup, setMySubjects } from "../../api";
import type { ClassCtx } from "./Classroom";
import Dialog from "./Dialog";
import TagsInput from "./TagsInput";
import { KIND_LABEL, toggled } from "./format";
import { errText } from "../../errors";

function Buttons(props: { busy: boolean; label: string; onSave: () => void; onClose: () => void; disabled?: boolean }) {
  return (
    <div className="author-actions">
      <button className="btn-primary" disabled={props.busy || props.disabled} onClick={props.onSave}>
        {props.busy ? "Saving…" : props.label}
      </button>
      <button className="btn-ghost" onClick={props.onClose}>
        Cancel
      </button>
    </div>
  );
}

function NameFields(props: { name: string; period: string; onName: (v: string) => void; onPeriod: (v: string) => void }) {
  return (
    <div className="fld-row">
      <label className="fld">
        <span>Name</span>
        <input autoFocus value={props.name} onChange={(e) => props.onName(e.target.value)} />
      </label>
      <label className="fld">
        <span>Period (optional)</span>
        <input value={props.period} placeholder="2026/27" maxLength={40} onChange={(e) => props.onPeriod(e.target.value)} />
      </label>
    </div>
  );
}

interface Props {
  ctx: ClassCtx;
  group: ClassGroup;
  onClose: () => void;
}

/** Rename a group or set its period. */
export function RenameDialog({ ctx, group, onClose }: Props) {
  const [name, setName] = useState(group.name);
  const [period, setPeriod] = useState(group.period ?? "");
  const [subjects, setSubjects] = useState(group.subjects);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    try {
      await renameGroup(group.id, name, period);
      if (subjects.join("\n") !== group.subjects.join("\n")) await setMySubjects(group.id, subjects);
      await ctx.reloadGroups();
      onClose();
    } catch (e) {
      setError(errText(e, "Could not rename the group."));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Name, period and subjects" onClose={onClose}>
      <NameFields name={name} period={period} onName={setName} onPeriod={setPeriod} />
      <p className="cls-muted">The period is any label you like: a school year, a term, a course round.</p>
      <div className="fld">
        <span>Your subjects in this class</span>
        <TagsInput tags={subjects} onChange={setSubjects} placeholder="Mathe, Chemie …" label="Add a subject" />
      </div>
      <p className="cls-muted">
        Only yours; each teacher sets their own. You see the lists of these subjects and the ones you handed out.
      </p>
      {error && <p className="form-error">{error}</p>}
      <Buttons busy={busy} label="Save" disabled={!name.trim()} onSave={save} onClose={onClose} />
    </Dialog>
  );
}

/** Archive a group; students may keep looking at its lists. */
export function ArchiveDialog({ ctx, group, onClose }: Props) {
  const [readable, setReadable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    try {
      await archiveGroup(group.id, readable);
      await ctx.reloadGroups();
      onClose();
    } catch (e) {
      setError(errText(e, "Could not archive the group."));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Archive" onClose={onClose}>
      <p className="cls-muted">
        {groupLabel(group)} leaves My groups and takes no more answers. Its lists, answers and members stay; you can
        restore it.
      </p>
      <Readable checked={readable} onChange={setReadable} />
      {error && <p className="form-error">{error}</p>}
      <Buttons busy={busy} label="Archive" onSave={save} onClose={onClose} />
    </Dialog>
  );
}

function Readable(props: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="cls-check">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      Students can still look at its lists and what they answered
    </label>
  );
}

/** The group's next school year: a new group with the chosen students and
 *  copies of the chosen lists (not handed out). This one is archived. */
export function NewYearDialog({ ctx, group, onClose }: Props) {
  const [name, setName] = useState(group.name);
  const [period, setPeriod] = useState(group.period ?? "");
  const [people, setPeople] = useState<GroupPerson[] | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [students, setStudents] = useState<Set<string>>(new Set());
  const [lists, setLists] = useState<Set<number>>(new Set());
  const [readable, setReadable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([getGroupPeople(group.id), getGroupTasks([group.id])])
      .then(([p, t]) => {
        if (!alive) return;
        const current = t.filter((x) => !x.archivedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        setPeople(p);
        setTasks(current);
        setStudents(new Set(p.filter((x) => x.role === "student").map((x) => x.userId)));
        setLists(new Set(current.map((x) => x.id)));
      })
      .catch((e) => alive && setError(errText(e, "Could not load the group.")));
    return () => {
      alive = false;
    };
  }, [group.id]);

  const same = name.trim() === group.name && period.trim() === (group.period ?? "");
  const studentList = people?.filter((p) => p.role === "student") ?? [];
  const teachers = people?.filter((p) => p.role !== "student") ?? [];

  async function save() {
    setBusy(true);
    try {
      const id = await newSchoolYear(group.id, { name, period, students: [...students], tasks: [...lists], readable });
      await ctx.reloadGroups();
      onClose();
      ctx.go({ page: "group", groupId: id });
    } catch (e) {
      setError(errText(e, "Could not start the new school year."));
      setBusy(false);
    }
  }

  return (
    <Dialog title="New school year" onClose={onClose} wide>
      <p className="cls-muted">
        A new group continues {groupLabel(group)}. This one is archived with its lists and answers as they are.
      </p>
      <NameFields name={name} period={period} onName={setName} onPeriod={setPeriod} />
      {same && <p className="cls-warn">Type the new name or period, e.g. 8A and 2027/28.</p>}

      {people === null || tasks === null ? (
        <p className="sec-empty">Loading…</p>
      ) : (
        <div className="cls-year-cols">
          <fieldset className="cls-checklist">
            <legend>
              Students ({students.size} of {studentList.length})
            </legend>
            {studentList.length === 0 && <p className="cls-muted">No students.</p>}
            {studentList.map((p) => (
              <label key={p.userId} className="cls-check">
                <input type="checkbox" checked={students.has(p.userId)} onChange={() => setStudents((s) => toggled(s, p.userId))} />
                {p.name}
              </label>
            ))}
          </fieldset>
          <fieldset className="cls-checklist">
            <legend>
              Lists to copy ({lists.size} of {tasks.length})
            </legend>
            {tasks.length === 0 && <p className="cls-muted">No lists.</p>}
            {tasks.map((t) => (
              <label key={t.id} className="cls-check">
                <input type="checkbox" checked={lists.has(t.id)} onChange={() => setLists((s) => toggled(s, t.id))} />
                {t.title} <span className="cls-muted">· {KIND_LABEL[t.kind]}</span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
      <p className="cls-muted">
        {teachers.length ? `Teachers come along: ${teachers.map((t) => t.name).join(", ")}. ` : ""}
        Copied lists keep your edits but no dates or answers; hand each out when you need it.
      </p>
      <Readable checked={readable} onChange={setReadable} />
      {error && <p className="form-error">{error}</p>}
      <Buttons busy={busy} label="Create" disabled={same || !name.trim() || people === null} onSave={save} onClose={onClose} />
    </Dialog>
  );
}
