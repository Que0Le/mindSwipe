import { useCallback, useEffect, useRef, useState } from "react";
import type { ClassGroup, Task, TaskOverview, TaskPartStat } from "../../types";
import {
  deleteTask,
  getGroupNote,
  getGroupTasks,
  getTaskOverviews,
  getTaskPartStats,
  saveGroupNote,
  updateTaskKey,
} from "../../api";
import { parseNumber } from "../../answers";
import type { ClassCtx } from "./Classroom";
import AssignDialog from "./AssignDialog";
import MathText from "../MathText";
import { KIND_LABEL, pct, relDay, whenLabel } from "./format";

interface Props {
  ctx: ClassCtx;
  group: ClassGroup;
}

/** One group: tasks, topics covered, results, private notes. No student
 *  names here: teachers project this screen. Names are behind 👥. */
export default function GroupPage({ ctx, group }: Props) {
  const { go } = ctx;
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [overview, setOverview] = useState<Map<number, TaskOverview>>(new Map());
  const [open, setOpen] = useState<number | null>(null);
  const [assign, setAssign] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const t = await getGroupTasks([group.id]);
      setOverview(await getTaskOverviews(t.map((x) => x.id)));
      setTasks(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load tasks.");
      setTasks([]);
    }
  }, [group.id]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const now = Date.now();
  const upcoming = (tasks ?? []).filter((t) => new Date(t.startsAt).getTime() > now);
  const current = (tasks ?? []).filter(
    (t) => new Date(t.startsAt).getTime() <= now && (!t.dueAt || new Date(t.dueAt).getTime() > now - 86_400_000)
  );
  const past = (tasks ?? []).filter((t) => !upcoming.includes(t) && !current.includes(t));

  // Topics covered, with the group's result on each (points earned / possible).
  const topics = new Map<string, { earned: number; possible: number; tasks: number }>();
  for (const t of tasks ?? []) {
    if (new Date(t.startsAt).getTime() > now) continue;
    const o = overview.get(t.id);
    for (const name of t.topics) {
      const cur = topics.get(name) ?? { earned: 0, possible: 0, tasks: 0 };
      topics.set(name, {
        earned: cur.earned + (o?.earned ?? 0),
        possible: cur.possible + (o?.possible ?? 0),
        tasks: cur.tasks + 1,
      });
    }
  }

  const row = (t: Task) => (
    <TaskRow
      key={t.id}
      task={t}
      overview={overview.get(t.id)}
      open={open === t.id}
      onToggle={() => setOpen(open === t.id ? null : t.id)}
      onChanged={reload}
    />
  );

  return (
    <div className="cls-page">
      <div className="cls-row">
        <div>
          <h1 className="cls-h1">{group.name}</h1>
          <div className="cls-muted">
            {group.subject ? `${group.subject} · ` : ""}
            {group.students} student{group.students === 1 ? "" : "s"}
          </div>
        </div>
        <div className="cls-actions">
          <button
            className="btn-ghost btn-sm"
            title="Students (shows names)"
            aria-label="Students (shows names)"
            onClick={() => go({ page: "students", groupId: group.id })}
          >
            👥
          </button>
          <button className="btn-ghost btn-sm" onClick={() => go({ page: "library", groupId: group.id })}>
            Library
          </button>
          <button className="btn-primary btn-sm" onClick={() => setAssign(true)}>
            Assign
          </button>
        </div>
      </div>
      {error && <p className="form-error">{error}</p>}

      <h2 className="cls-h2">Tasks</h2>
      {tasks === null && <p className="sec-empty">Loading…</p>}
      {tasks?.length === 0 && <div className="cls-box cls-muted">Nothing assigned yet. Pick a set in the library and assign it.</div>}
      {current.map(row)}
      {upcoming.length > 0 && <h3 className="cls-h3">Upcoming</h3>}
      {upcoming.map(row)}
      {past.length > 0 && <h3 className="cls-h3">Earlier</h3>}
      {past.map(row)}

      <h2 className="cls-h2">Topics covered</h2>
      {topics.size === 0 ? (
        <p className="sec-empty">None yet.</p>
      ) : (
        <div className="cls-box">
          {[...topics.entries()].map(([name, v]) => {
            const p = pct(v.earned, v.possible);
            return (
              <div className="cls-topic" key={name}>
                <span>{name}</span>
                <span className="cls-muted">
                  {v.tasks} task{v.tasks === 1 ? "" : "s"}
                </span>
                <span className={`cls-tag ${p == null ? "" : p < 50 ? "bad" : p >= 80 ? "good" : ""}`}>
                  {p == null ? "no answers" : `${p}% correct`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="cls-h2">My notes</h2>
      <GroupNote groupId={group.id} />

      {assign && (
        <AssignDialog
          ctx={ctx}
          groupId={group.id}
          onClose={() => setAssign(false)}
          onDone={() => {
            setAssign(false);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function TaskRow({
  task,
  overview: o,
  open,
  onToggle,
  onChanged,
}: {
  task: Task;
  overview?: TaskOverview;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const starts = new Date(task.startsAt).getTime();
  const notYet = starts > Date.now();
  const p = o ? pct(o.earned, o.possible) : null;
  const when = notYet
    ? `starts ${relDay(task.startsAt)}`
    : task.dueAt
      ? whenLabel(task.dueAt)
      : relDay(task.startsAt);
  return (
    <div className="cls-box">
      <button className="cls-task-head" onClick={onToggle} aria-expanded={open}>
        <strong>{task.title}</strong>
        <span>
          <span className="cls-tag">{KIND_LABEL[task.kind]}</span> <span className="cls-muted">{when}</span>
        </span>
      </button>
      {o && !notYet && (
        <>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${o.students ? Math.round((o.finished / o.students) * 100) : 0}%` }} />
          </div>
          <div className="cls-muted">
            {o.finished}/{o.students} finished
            {o.started > o.finished ? ` · ${o.started - o.finished} started` : ""} ·{" "}
            {p == null ? "no answers yet" : `${p}% correct`}
          </div>
        </>
      )}
      {open && <TaskDetail task={task} onChanged={onChanged} />}
    </div>
  );
}

/** Per part: how many got it right. Fix a key here and every answer is regraded. */
function TaskDetail({ task, onChanged }: { task: Task; onChanged: () => void }) {
  const [stats, setStats] = useState<TaskPartStat[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => getTaskPartStats(task.id).then(setStats).catch(() => setStats([])), [task.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const partOf = (id: number) => {
    for (const q of task.questions) for (const p of q.parts) if (p.id === id) return { q, p };
    return null;
  };

  async function saveKey(s: TaskPartStat) {
    setError(null);
    if (parseNumber(value) == null) return setError("That is not a number the app can check.");
    try {
      await updateTaskKey(task.id, s.partId, { ...s.key, value: value.trim() });
      setEditing(null);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  }

  async function remove() {
    if (!window.confirm(`Delete “${task.title}” and all answers to it?`)) return;
    try {
      await deleteTask(task.id);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
    }
  }

  if (!stats) return <p className="cls-muted">Loading…</p>;
  return (
    <div className="cls-detail">
      {stats.map((s) => {
        const found = partOf(s.partId);
        const rate = s.answers ? Math.round((s.correct / s.answers) * 100) : null;
        const keyText =
          s.answerType === "number"
            ? s.key.value ?? ""
            : (s.key.correct ?? []).map((id) => found?.p.choices.find((c) => c.id === id)?.text ?? id).join(", ");
        return (
          <div className="cls-stat" key={s.partId}>
            <span className="cls-stat-label">{s.label}</span>
            <span className="cls-stat-text">
              {found && (found.p.prompt ? <MathText text={found.p.prompt} /> : <MathText text={found.q.text} />)}
            </span>
            <span className="cls-stat-key">
              {editing === s.partId ? (
                <>
                  <input className="cls-key" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
                  <button className="link" onClick={() => saveKey(s)}>
                    save
                  </button>
                </>
              ) : (
                <>
                  <MathText text={keyText} />
                  {s.answerType === "number" && (
                    <button
                      className="link"
                      onClick={() => {
                        setEditing(s.partId);
                        setValue(s.key.value ?? "");
                      }}
                    >
                      fix
                    </button>
                  )}
                </>
              )}
            </span>
            <span className={`cls-tag ${rate == null ? "" : rate < 50 ? "bad" : rate >= 80 ? "good" : ""}`}>
              {rate == null ? "—" : `${rate}%`} <small>of {s.answers}</small>
            </span>
          </div>
        );
      })}
      {error && <p className="form-error">{error}</p>}
      <p className="cls-muted">
        Fixing an answer regrades everyone at once. The task doesn't change when you edit the set.{" "}
        <button className="link danger" onClick={remove}>
          Delete task
        </button>
      </p>
    </div>
  );
}

function GroupNote({ groupId }: { groupId: number }) {
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<"" | "saving" | "saved" | "error">("");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    getGroupNote(groupId).then(setText).catch(() => setText(""));
  }, [groupId]);

  const change = (v: string) => {
    setText(v);
    setState("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveGroupNote(groupId, v)
        .then(() => setState("saved"))
        .catch(() => setState("error"));
    }, 700);
  };

  if (text === null) return null;
  return (
    <div className="fld">
      <textarea rows={4} value={text} placeholder="Only you see this." onChange={(e) => change(e.target.value)} />
      <span className="cls-muted">{state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? "Not saved, try again" : ""}</span>
    </div>
  );
}
