import { useEffect, useState } from "react";
import { createGroup, getListUse } from "../../api";
import type { ClassCtx } from "./Classroom";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** My groups. What needs following up is in each class's private Follow-up
 *  tab, never here: this screen may be on the projector. */
export default function ClassHome({ ctx }: { ctx: ClassCtx }) {
  const { groups, go } = ctx;
  const [lists, setLists] = useState<{ groupId: number }[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("Maths");
  const [kind, setKind] = useState("class");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getListUse(groups.map((g) => g.id))
      .then((l) => alive && setLists(l))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [groups]);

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
      <p className="cls-muted">Your classes and courses.</p>

      <h2 className="cls-h2">My groups</h2>
      {groups.length === 0 && <p className="sec-empty">No groups yet. Create one for each class or course you teach.</p>}
      <div className="cls-grid">
        {groups.map((g) => {
          const n = lists.filter((l) => l.groupId === g.id).length;
          return (
            <button className="cls-box cls-card" key={g.id} onClick={() => go({ page: "group", groupId: g.id })}>
              <strong>{g.name}</strong>
              <span className="cls-muted">
                {g.subject ? `${g.subject} · ` : ""}
                {g.students} student{g.students === 1 ? "" : "s"} · {n} list{n === 1 ? "" : "s"}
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
