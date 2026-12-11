// A class's handed-out lists in sections (not handed out, current, upcoming,
// past, archived) and how each section is ordered.
import type { Task, TaskOverview } from "./types";

const DAY = 86_400_000;
/** A list stays under Current this long after its due date, or, without one,
 *  after it was given. */
const CURRENT_AFTER_DUE = 2 * DAY;
const CURRENT_AFTER_START = 7 * DAY;

export type Section = "notyet" | "current" | "upcoming" | "past" | "archived";

export const SECTIONS: { id: Section; title: string; open: boolean }[] = [
  { id: "notyet", title: "Not handed out", open: true },
  { id: "current", title: "Current", open: true },
  { id: "upcoming", title: "Upcoming", open: true },
  { id: "past", title: "Past", open: false },
  { id: "archived", title: "Archived", open: false },
];

// How the lists are ordered inside each section; kept on the device.
export type ListSort = "new" | "due" | "title" | "average";
export const SORTS: readonly ListSort[] = ["new", "due", "title", "average"];
export const SORT_LABEL: Record<ListSort, string> = { new: "newest", due: "due date", title: "title", average: "average, lowest first" };

export function sectionOf(t: Task, now: number): Section {
  if (t.archivedAt) return "archived";
  if (!t.startsAt) return "notyet";
  const start = Date.parse(t.startsAt);
  if (start > now) return "upcoming";
  if (t.dueAt) return Date.parse(t.dueAt) > now - CURRENT_AFTER_DUE ? "current" : "past";
  return start > now - CURRENT_AFTER_START ? "current" : "past";
}

/** The lists by section, keeping those whose `text` has every word of the
 *  filter. Newest: handed out last first (upcoming: soonest first); due date:
 *  soonest first, none last; title: A to Z; average: lowest first, none yet last. */
export function bySection(
  tasks: readonly Task[],
  filter: string,
  text: (t: Task) => string,
  sort: ListSort,
  overview: ReadonlyMap<number, TaskOverview>,
  now: number
): Map<Section, Task[]> {
  const m = new Map<Section, Task[]>(SECTIONS.map((s) => [s.id, []]));
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  for (const t of tasks) {
    const hay = text(t).toLowerCase();
    if (words.every((w) => hay.includes(w))) m.get(sectionOf(t, now))!.push(t);
  }
  const started = (t: Task) => t.startsAt ?? t.createdAt;
  const due = (t: Task) => (t.dueAt ? Date.parse(t.dueAt) : Infinity);
  const avg = (t: Task) => {
    const o = overview.get(t.id);
    return o && o.possible > 0 ? o.earned / o.possible : Infinity;
  };
  const newest = (a: Task, b: Task) => started(b).localeCompare(started(a));
  const cmp = {
    new: newest,
    due: (a: Task, b: Task) => due(a) - due(b) || newest(a, b),
    title: (a: Task, b: Task) => a.title.localeCompare(b.title) || newest(a, b),
    average: (a: Task, b: Task) => avg(a) - avg(b) || newest(a, b),
  }[sort];
  for (const [id, list] of m) {
    if (id === "upcoming" && sort === "new") list.sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
    else list.sort(cmp);
  }
  return m;
}
