import { useEffect, useState } from "react";
import type { Task, TaskOverview } from "../../types";
import { createGroup, getGroupTasks, getTaskOverviews } from "../../api";
import type { ClassCtx } from "./Classroom";
import { whenLabel } from "./format";

interface Attention {
  groupId: number;
  text: string;
  key: string;
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** My groups and what needs attention. */
export default function ClassHome({ ctx }: { ctx: ClassCtx }) {
  const { groups, go } = ctx;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [overview, setOverview] = useState<Map<number, TaskOverview>>(new Map());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("Maths");
  const [kind, setKind] = useState("class");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getGroupTasks(groups.map((g) => g.id))
      .then(async (t) => {
        const o = await getTaskOverviews(t.map((x) => x.id));
        if (!alive) return;
        setTasks(t);
        setOverview(o);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [groups]);

  // Open tasks with a due date close by (or just passed) that not everyone finished.
  const attention: Attention[] = [];
  const now = Date.now();
  for (const t of tasks) {
    const o = overview.get(t.id);
    if (!o || !t.dueAt) continue;
    const due = new Date(t.dueAt).getTime();
    if (due < now - 3 * 86_400_000 || due > now + 4 * 86_400_000) continue;
    const missing = o.students - o.finished;
    if (missing <= 0) continue;
    const g = groups.find((x) => x.id === t.groupId);
    attention.push({
      groupId: t.groupId,
      key: `t${t.id}`,
      text: `${g?.name ?? "Group"}: ${missing} student${missing === 1 ? " has" : "s have"} not finished “${t.title}” (${whenLabel(t.dueAt)})`,
    });
  }
  for (const g of groups) {
    if (g.students === 0)
      attention.push({ groupId: g.id, key: `g${g.id}`, text: `${g.name} has no students yet. Add them with their logins.` });
  }

  async function add() {
    setError(null);
    try {
      const id = await createGroup(ctx.tenantId, name, kind, subject);
      await ctx.reloadGroups();
      setAdding(false);
      setName("");
      go({ page: "group", groupId: id });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the group.");
    }
  }

  return (
    <div className="cls-page">
      <h1 className="cls-h1">{greeting()}</h1>
      <p className="cls-muted">Your groups and what needs attention.</p>

      {attention.length > 0 && (
        <>
          <h2 className="cls-h2">Needs attention</h2>
          {attention.map((a) => (
            <div className="cls-box cls-row" key={a.key}>
              <span>{a.text}</span>
              <button className="btn-ghost btn-sm" onClick={() => go({ page: "group", groupId: a.groupId })}>
                Open
              </button>
            </div>
          ))}
        </>
      )}

      <h2 className="cls-h2">My groups</h2>
      {groups.length === 0 && <p className="sec-empty">No groups yet. Create one for each class or course you teach.</p>}
      <div className="cls-grid">
        {groups.map((g) => {
          const n = tasks.filter((t) => t.groupId === g.id).length;
          return (
            <button className="cls-box cls-card" key={g.id} onClick={() => go({ page: "group", groupId: g.id })}>
              <strong>{g.name}</strong>
              <span className="cls-muted">
                {g.subject ? `${g.subject} · ` : ""}
                {g.students} student{g.students === 1 ? "" : "s"} · {n} task{n === 1 ? "" : "s"}
              </span>
            </button>
          );
        })}
        {!adding && (
          <button className="cls-box cls-card cls-card-add" onClick={() => setAdding(true)}>
            + New group
          </button>
        )}
      </div>

      {adding && (
        <div className="cls-box cls-form">
          <label className="fld">
            <span>Name</span>
            <input autoFocus value={name} placeholder="8a" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="fld-row">
            <label className="fld">
              <span>Subject</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <label className="fld">
              <span>Kind</span>
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="class">Class</option>
                <option value="course">Course</option>
                <option value="group">Other group</option>
              </select>
            </label>
          </div>
          {error && <p className="form-error">{error}</p>}
          <div className="author-actions">
            <button className="btn-primary" disabled={!name.trim()} onClick={add}>
              Create
            </button>
            <button className="btn-ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
