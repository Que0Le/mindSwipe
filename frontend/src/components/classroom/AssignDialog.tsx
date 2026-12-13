import { useEffect, useMemo, useState } from "react";
import { useLoad } from "../useLoad";
import type { QSet, TaskKind } from "../../types";
import { createTask, getLibrary, getListUse, groupLabel } from "../../api";
import type { ClassCtx } from "./Classroom";
import Dialog from "./Dialog";
import { KIND_LABEL, toggled, toLocalInput } from "./format";
import { errText } from "../../errors";

interface Props {
  ctx: ClassCtx;
  sets?: QSet[];
  setId?: number | null;
  /** Hand out to this class only (from its page); no choice of classes. */
  groupId: number | null;
  /** Classes ticked at first, when there is a choice. */
  initial?: number[];
  onClose: () => void;
  /** The classes it went to. */
  onDone: (groupIds: number[]) => void;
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

/** Hand out → what (recently used lists first) → to which classes (one or
 *  several) → type → now or later. Each class gets its own copy. */
export default function AssignDialog({ ctx, sets: given, setId, groupId, initial, onClose, onDone }: Props) {
  const { groups } = ctx;
  const library = useLoad(given ? null : getLibrary, [given], "Could not load your lists.");
  const sets = useMemo(() => given ?? library.data ?? [], [given, library.data]);
  const listUse = useLoad(() => getListUse(groups.map((g) => g.id)), [groups], "Could not load which lists were used recently.");
  const use = useMemo(() => listUse.data ?? [], [listUse.data]);
  // Recently used with any of my groups first, then my lists, then templates.
  const recent = useMemo(() => {
    const m = new Map<number, string>();
    for (const t of use) if (t.setId && (!m.has(t.setId) || m.get(t.setId)! < t.createdAt)) m.set(t.setId, t.createdAt);
    return m;
  }, [use]);
  const [to, setTo] = useState<Set<number>>(
    new Set(groupId != null ? [groupId] : initial ?? (groups.length === 1 ? [groups[0].id] : []))
  );
  const [pick, setPick] = useState<number | null>(setId ?? null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<TaskKind>("homework");
  const [later, setLater] = useState(false);
  const [startsAt, setStartsAt] = useState(toLocalInput(tomorrowAt(8)));
  const [dueAt, setDueAt] = useState(toLocalInput(tomorrowAt(8)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  const targets = groups.filter((g) => to.has(g.id));
  const has = (gid: number) => use.some((u) => u.groupId === gid && u.setId === pick);

  async function send() {
    if (!chosen || targets.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const starts = later ? new Date(startsAt) : null;
      const due = kind === "homework" ? new Date(dueAt) : null;
      if (kind === "homework" && (!due || isNaN(due.getTime()))) throw new Error("Homework needs a due date.");
      if (due && due.getTime() <= (starts ?? new Date()).getTime()) throw new Error("The due date must be after the start.");
      for (const g of targets)
        await createTask({
          setId: chosen.id,
          groupId: g.id,
          kind,
          title: title.trim() || chosen.title,
          startsAt: starts ? starts.toISOString() : null,
          dueAt: kind === "homework" && due ? due.toISOString() : null,
        });
      onDone(targets.map((g) => g.id));
    } catch (e) {
      setError(errText(e, "Could not assign."));
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Hand out${groupId != null && targets.length === 1 ? ` to ${groupLabel(targets[0])}` : ""}`} onClose={onClose}>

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
      {groupId == null && (
        <div className="fld">
          <span>To</span>
          {groups.length === 0 && <p className="cls-muted">No classes yet.</p>}
          <div className="cls-to">
            {groups.map((g) => (
              <label key={g.id} className={`cls-check cls-to-chip ${to.has(g.id) ? "on" : ""}`}>
                <input
                  type="checkbox"
                  checked={to.has(g.id)}
                  onChange={() => setTo((s) => toggled(s, g.id))}
                />
                {groupLabel(g)}
                {has(g.id) && <small className="cls-muted">has it</small>}
              </label>
            ))}
          </div>
        </div>
      )}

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

      {(error ?? library.error) && <p className="form-error">{error ?? library.error}</p>}
      {listUse.error && <p className="cls-muted">{listUse.error}</p>}
      <div className="author-actions">
        <button className="btn-primary" disabled={busy || !chosen || targets.length === 0} onClick={send}>
          {busy ? "Handing out…" : targets.length > 1 ? `Hand out to ${targets.length} classes` : "Hand out"}
        </button>
        <button className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
