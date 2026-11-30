import { useEffect, useMemo, useState } from "react";
import type { QSet, TaskKind } from "../../types";
import { createTask, getLibrary, getListUse } from "../../api";
import type { ClassCtx } from "./Classroom";
import { KIND_LABEL, toLocalInput } from "./format";

interface Props {
  ctx: ClassCtx;
  sets?: QSet[];
  setId?: number | null;
  groupId: number | null;
  onClose: () => void;
  onDone: (groupId: number) => void;
}

const KIND_NOTE: Record<TaskKind, string> = {
  in_class: "For this lesson. Solutions are shown after each question.",
  homework: "Until the due date. Solutions are shown after each question.",
  extra: "Open, no date. Solutions are shown after each question.",
};

function tomorrowAt(hour: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d;
}

/** Assign → what (recently used lists first) → type → now or later. */
export default function AssignDialog({ ctx, sets: given, setId, groupId, onClose, onDone }: Props) {
  const { groups } = ctx;
  const [sets, setSets] = useState<QSet[]>(given ?? []);
  const [recent, setRecent] = useState<Map<number, string>>(new Map());
  const [group, setGroup] = useState<number | null>(groupId ?? groups[0]?.id ?? null);
  const [pick, setPick] = useState<number | null>(setId ?? null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<TaskKind>("homework");
  const [later, setLater] = useState(false);
  const [startsAt, setStartsAt] = useState(toLocalInput(tomorrowAt(8)));
  const [dueAt, setDueAt] = useState(toLocalInput(tomorrowAt(8)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!given) getLibrary().then(setSets).catch(() => {});
  }, [given]);

  // Recently used with any of my groups first, then my lists, then templates.
  useEffect(() => {
    getListUse(groups.map((g) => g.id))
      .then((tasks) => {
        const m = new Map<number, string>();
        for (const t of tasks) if (t.setId && (!m.has(t.setId) || m.get(t.setId)! < t.createdAt)) m.set(t.setId, t.createdAt);
        setRecent(m);
      })
      .catch(() => {});
  }, [groups]);

  const ordered = useMemo(
    () =>
      [...sets]
        .filter((s) => s.questionCount > 0)
        .sort((a, b) => {
          const ra = recent.get(a.id) ?? "";
          const rb = recent.get(b.id) ?? "";
          if (ra !== rb) return rb.localeCompare(ra);
          if (a.mine !== b.mine) return a.mine ? -1 : 1;
          return a.mine ? b.updatedAt.localeCompare(a.updatedAt) : a.title.localeCompare(b.title);
        }),
    [sets, recent]
  );

  useEffect(() => {
    if (pick == null && ordered.length) setPick(ordered[0].id);
  }, [pick, ordered]);

  const chosen = sets.find((s) => s.id === pick) ?? null;
  const g = groups.find((x) => x.id === group) ?? null;

  async function send() {
    if (!chosen || !g) return;
    setBusy(true);
    setError(null);
    try {
      const starts = later ? new Date(startsAt) : null;
      const due = kind === "homework" ? new Date(dueAt) : null;
      if (kind === "homework" && (!due || isNaN(due.getTime()))) throw new Error("Homework needs a due date.");
      if (due && due.getTime() <= (starts ?? new Date()).getTime()) throw new Error("The due date must be after the start.");
      await createTask({
        setId: chosen.id,
        groupId: g.id,
        kind,
        title: title.trim() || chosen.title,
        startsAt: starts ? starts.toISOString() : null,
        dueAt: kind === "homework" && due ? due.toISOString() : null,
      });
      onDone(g.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not assign.");
      setBusy(false);
    }
  }

  return (
    <div className="tool-scrim" onClick={onClose}>
      <div className="tool-modal cls-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Assign">
        <h2>Assign{g ? ` to ${g.name}` : ""}</h2>

        {groupId == null && groups.length > 1 && (
          <label className="fld">
            <span>Group</span>
            <select value={group ?? ""} onChange={(e) => setGroup(Number(e.target.value))}>
              {groups.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="fld">
          <span>What</span>
          <select value={pick ?? ""} onChange={(e) => setPick(Number(e.target.value))}>
            {ordered.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
                {s.packId ? ` (template, ${s.packTitle})` : ""}
                {recent.has(s.id) ? " · used recently" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="fld">
          <span>Title for students</span>
          <input value={title} placeholder={chosen?.title ?? ""} onChange={(e) => setTitle(e.target.value)} />
        </label>

        <div className="fld">
          <span>Type</span>
          <div className="cls-chips">
            {(Object.keys(KIND_LABEL) as TaskKind[]).map((k) => (
              <button key={k} className={`seg-chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
          <p className="cls-muted">{KIND_NOTE[kind]}</p>
        </div>

        <div className="fld">
          <span>When</span>
          <div className="cls-chips">
            <button className={`seg-chip ${!later ? "on" : ""}`} onClick={() => setLater(false)}>
              Now
            </button>
            <button className={`seg-chip ${later ? "on" : ""}`} onClick={() => setLater(true)}>
              Later
            </button>
          </div>
          {later && (
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} aria-label="Starts at" />
          )}
          {later && <p className="cls-muted">Students see it from then on.</p>}
        </div>

        {kind === "homework" && (
          <label className="fld">
            <span>Due</span>
            <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </label>
        )}

        {error && <p className="form-error">{error}</p>}
        <div className="author-actions">
          <button className="btn-primary" disabled={busy || !chosen || !g} onClick={send}>
            {busy ? "Assigning…" : "Assign"}
          </button>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
