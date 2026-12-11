import { useEffect, useState } from "react";
import type { ClassGroup, GroupPerson } from "../../types";
import { getGroupPeople, getGroupTasks, getStudentResults, partCount } from "../../api";
import { DAY, isHandedOut, KIND_LABEL, pct, relDay, whenLabel, type HandedOut } from "./format";
import { errText } from "../../errors";

/** Lists whose due date (or, without one, start) lies in this window. */
const OPEN_BEFORE = 7 * DAY;
const OPEN_AFTER = 3 * DAY;
/** "Below the class": over the last few lists, under 50% and well below the class. */
const RECENT_LISTS = 5;
const LOW_PCT = 50;
const GAP = 15;

type Result = { taskId: number; userId: string; answered: number; earned: number; possible: number };

/** Points earned over points possible, as a percentage. */
const pctOf = (rs: Result[]) =>
  pct(
    rs.reduce((n, r) => n + r.earned, 0),
    rs.reduce((n, r) => n + r.possible, 0)
  );

interface Open {
  task: HandedOut;
  parts: number;
  notDone: GroupPerson[];
  started: GroupPerson[]; // started, not finished
}
interface Low {
  person: GroupPerson;
  mine: number;
  lists: number;
  weakest: { title: string; pct: number } | null;
}

/** The private Follow-up tab: who hasn't finished, who is falling behind. */
export default function FollowUp({ group, subject }: { group: ClassGroup; subject: string | null }) {
  const [data, setData] = useState<{ open: Open[]; low: Low[]; classPct: number | null; students: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [people, all] = await Promise.all([getGroupPeople(group.id), getGroupTasks([group.id])]);
      const tasks = subject ? all.filter((t) => t.subject === subject) : all;
      const students = people.filter((p) => p.role === "student");
      const now = Date.now();
      const started = tasks.filter(isHandedOut).filter((t) => !t.archivedAt && Date.parse(t.startsAt) <= now);
      const recent = [...started].sort((a, b) => b.startsAt.localeCompare(a.startsAt)).slice(0, RECENT_LISTS);
      const openTasks = started.filter((t) => {
        const at = new Date(t.dueAt ?? t.startsAt).getTime();
        return at >= now - OPEN_BEFORE && at <= now + OPEN_AFTER;
      });
      const ids = [...new Set([...recent, ...openTasks].map((t) => t.id))];
      const results = await getStudentResults(ids);
      if (!alive) return;

      const byKey = new Map<string, Result>(results.map((r) => [`${r.taskId}:${r.userId}`, r]));

      const open: Open[] = openTasks
        .map((t) => {
          const parts = partCount(t.questions);
          const notDone: GroupPerson[] = [];
          const started: GroupPerson[] = [];
          for (const s of students) {
            const r = byKey.get(`${t.id}:${s.userId}`);
            if (!r) notDone.push(s);
            else if (r.answered < parts) started.push(s);
          }
          return { task: t, parts, notDone, started };
        })
        .filter((o) => o.notDone.length + o.started.length > 0)
        .sort((a, b) => (a.task.dueAt ?? a.task.startsAt).localeCompare(b.task.dueAt ?? b.task.startsAt));

      const recentIds = new Set(recent.map((t) => t.id));
      const recentResults = results.filter((r) => recentIds.has(r.taskId));
      const classPct = pctOf(recentResults);
      const low: Low[] = [];
      if (classPct != null) {
        for (const s of students) {
          const mine = recentResults.filter((r) => r.userId === s.userId);
          const p = pctOf(mine);
          if (p == null || p >= LOW_PCT || classPct - p < GAP) continue;
          let weakest: Low["weakest"] = null;
          for (const r of mine) {
            const rp = pct(r.earned, r.possible) ?? 0;
            if (!weakest || rp < weakest.pct) weakest = { title: recent.find((t) => t.id === r.taskId)?.title ?? "", pct: rp };
          }
          low.push({ person: s, mine: p, lists: mine.length, weakest });
        }
        low.sort((a, b) => a.mine - b.mine);
      }
      setData({ open, low, classPct, students: students.length });
    })().catch((e) => alive && setError(errText(e, "Could not load.")));
    return () => {
      alive = false;
    };
  }, [group.id, subject]);

  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <p className="sec-empty">Loading…</p>;

  const names = (list: GroupPerson[]) => list.map((p) => p.name).join(", ");
  const nothing = data.students > 0 && data.open.length === 0 && data.low.length === 0;

  return (
    <>
      {data.students === 0 && <p className="cls-muted">No students yet. Add them in the Members tab.</p>}
      {nothing && <p className="cls-muted">Nothing to follow up right now.</p>}

      {data.open.length > 0 && (
        <>
          <h2 className="cls-h2">Not finished</h2>
          <div className="cls-members">
            {data.open.map((o) => (
              <div className="cls-fu" key={o.task.id}>
                <div className="cls-fu-head">
                  <strong>
                    {o.task.title}: {KIND_LABEL[o.task.kind]}
                  </strong>
                  <span className="cls-muted">{o.task.dueAt ? whenLabel(o.task.dueAt) : `given ${relDay(o.task.startsAt)}`}</span>
                </div>
                {o.notDone.length > 0 && (
                  <div>
                    <span className="cls-muted">Not started ({o.notDone.length}): </span>
                    {names(o.notDone)}
                  </div>
                )}
                {o.started.length > 0 && (
                  <div>
                    <span className="cls-muted">Started, not finished ({o.started.length}): </span>
                    {names(o.started)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {data.low.length > 0 && (
        <>
          <h2 className="cls-h2">Below the class</h2>
          <p className="cls-muted">
            Last {RECENT_LISTS} lists: under {LOW_PCT}% and at least {GAP} points below the class ({data.classPct}%).
          </p>
          <div className="cls-members">
            {data.low.map((l) => (
              <div className="cls-member" key={l.person.userId}>
                <span className="cls-grow">{l.person.name}</span>
                <span className="cls-muted">
                  {l.weakest ? `weakest: ${l.weakest.title} (${l.weakest.pct}%)` : ""}
                </span>
                <span className="cls-num cls-bad">
                  {l.mine}% <small className="cls-muted">in {l.lists}</small>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
