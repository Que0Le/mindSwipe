import { useEffect, useState } from "react";
import type { ClassGroup } from "../../types";
import { createGroup, getListUse } from "../../api";
import type { ClassCtx } from "./Classroom";
import { slug } from "./routes";
import { plural } from "./format";
import { errText } from "../../errors";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** My groups, archived ones under Past; filtered by period when given (as in
 *  the URL: "2026-27"). What needs following up is in each class's private
 *  Follow-up tab, never here: this screen may be on the projector. */
export default function ClassHome({ ctx, period }: { ctx: ClassCtx; period: string | null }) {
  const { allGroups: groups, go } = ctx;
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
      setError(errText(e, "Could not create the group."));
    }
  }

  // periods, newest label first ("2026/27" before "2025/26")
  const periods = [...new Set(groups.map((g) => g.period).filter((p): p is string => !!p))].sort((a, b) =>
    b.localeCompare(a, undefined, { numeric: true })
  );
  const inPeriod = (g: ClassGroup) => !period || (g.period != null && slug(g.period) === period);
  const active = groups.filter((g) => !g.archivedAt && inPeriod(g));
  const past = groups.filter((g) => g.archivedAt && inPeriod(g));

  const card = (g: ClassGroup) => {
    const n = lists.filter((l) => l.groupId === g.id).length;
    return (
      <button className="cls-box cls-card" key={g.id} onClick={() => go({ page: "group", groupId: g.id })}>
        <strong>
          {g.name}
          {g.period && <span className="cls-muted"> · {g.period}</span>}
        </strong>
        <span className="cls-muted">
          {g.subjects.length ? `${g.subjects.join(", ")} · ` : ""}
          {plural(g.students, "student")} · {plural(n, "list")}
        </span>
      </button>
    );
  };

  return (
    <div className="cls-page">
      <h1 className="cls-h1">{greeting()}</h1>
      <p className="cls-muted">Your classes and courses.</p>

      <div className="cls-row">
        <h2 className="cls-h2">My groups</h2>
        <span className="cls-grow" />
        {periods.length > 0 && (
          <select
            className="cls-period"
            aria-label="Period"
            value={period ?? ""}
            onChange={(e) => go({ page: "home", period: e.target.value || undefined }, true)}
          >
            <option value="">All periods</option>
            {periods.map((p) => (
              <option key={p} value={slug(p)}>
                {p}
              </option>
            ))}
          </select>
        )}
      </div>
      {groups.length === 0 && <p className="sec-empty">No groups yet. Create one for each class or course you teach.</p>}
      {groups.length > 0 && active.length === 0 && <p className="cls-muted">No active groups{period ? " in this period" : ""}.</p>}
      <div className="cls-grid">
        {active.map(card)}
        {!adding && !period && (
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

      {past.length > 0 && (
        <details className="cls-past" open={!!period}>
          <summary className="cls-h2">Past ({past.length})</summary>
          <div className="cls-grid">{past.map(card)}</div>
        </details>
      )}
    </div>
  );
}
