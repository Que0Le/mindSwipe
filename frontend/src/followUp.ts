// The private Follow-up tab's figures: which recent lists are not finished by
// whom, and who is falling behind the class. Pure, so it is tested.
import type { GroupPerson, Task } from "./types";
import { pct } from "./numbers.ts";

const DAY = 86_400_000;
/** Lists whose due date (or, without one, start) lies in this window. */
const OPEN_BEFORE = 7 * DAY;
const OPEN_AFTER = 3 * DAY;
/** "Below the class": over the last few lists, under 50% and well below the class. */
export const RECENT_LISTS = 5;
export const LOW_PCT = 50;
export const GAP = 15;

export type Started = Task & { startsAt: string };
export type Result = { taskId: number; userId: string; answered: number; earned: number; possible: number };

export interface Open {
  task: Started;
  parts: number;
  notDone: GroupPerson[];
  started: GroupPerson[]; // started, not finished
}
export interface Low {
  person: GroupPerson;
  mine: number;
  lists: number;
  weakest: { title: string; pct: number } | null;
}
export interface FollowUpData {
  open: Open[];
  low: Low[];
  classPct: number | null;
  students: number;
}

/** Points earned over points possible, as a percentage. */
const pctOf = (rs: Result[]) =>
  pct(
    rs.reduce((n, r) => n + r.earned, 0),
    rs.reduce((n, r) => n + r.possible, 0)
  );

/** The lists to look at (of `subject`, when given): the last few given out,
 *  and those due around now. Their results are what `followUp` needs. */
export function followUpLists(tasks: Task[], subject: string | null, now: number): { recent: Started[]; open: Started[] } {
  const started = tasks.filter(
    (t): t is Started => t.startsAt != null && !t.archivedAt && Date.parse(t.startsAt) <= now && (!subject || t.subject === subject)
  );
  const recent = [...started].sort((a, b) => b.startsAt.localeCompare(a.startsAt)).slice(0, RECENT_LISTS);
  const open = started.filter((t) => {
    const at = Date.parse(t.dueAt ?? t.startsAt);
    return at >= now - OPEN_BEFORE && at <= now + OPEN_AFTER;
  });
  return { recent, open };
}

/** Who hasn't finished the open lists, and who is below the class over the recent ones. */
export function followUp(people: GroupPerson[], lists: { recent: Started[]; open: Started[] }, results: Result[]): FollowUpData {
  const students = people.filter((p) => p.role === "student");
  const byKey = new Map<string, Result>(results.map((r) => [`${r.taskId}:${r.userId}`, r]));

  const open: Open[] = lists.open
    .map((t) => {
      const parts = t.questions.reduce((n, q) => n + q.parts.length, 0);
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

  const recentIds = new Set(lists.recent.map((t) => t.id));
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
        if (!weakest || rp < weakest.pct) weakest = { title: lists.recent.find((t) => t.id === r.taskId)?.title ?? "", pct: rp };
      }
      low.push({ person: s, mine: p, lists: mine.length, weakest });
    }
    low.sort((a, b) => a.mine - b.mine);
  }
  return { open, low, classPct, students: students.length };
}
