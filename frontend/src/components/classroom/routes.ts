// The classroom's URLs. A page is named by its id; the title after "--" is
// only there for people reading the link, so a rename never breaks one:
//   /classes, /classes?period=2026-27  my classes, of one period
//   /classes/12--7a                   a class (tabs: /members, /follow-up)
//   /classes/12--7a/lists/45--bruche  that class's copy of a list
//   /lists, /lists/new, /lists/8--bruche   the library and its editor
// Only the leading number is read; a stale or missing title is fixed in place.
// No imports: the unit tests load this file directly.

/** The tabs of a class page; Members and Follow-up show names. */
export type GroupTab = "lists" | "members" | "followup";
const TAB_PATH: Record<GroupTab, string> = { lists: "", members: "/members", followup: "/follow-up" };

export type Route =
  | { page: "home"; period?: string }
  | { page: "library"; groupId: number | null }
  | { page: "set"; setId: number | null; groupId: number | null; title?: string }
  | { page: "group"; groupId: number; tab?: GroupTab }
  | { page: "task"; taskId: number; groupId: number | null; title?: string };

/** "7A Mathe 2026/27" → "7a-mathe-2026-27": a title as it may appear in a URL. */
export function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
}

/** "45--bruche", or just "45" without a usable title. */
function named(id: number, title: string | undefined): string {
  const s = title ? slug(title) : "";
  return s ? `${id}--${s}` : String(id);
}

const ID = String.raw`(\d+)(?:--[^/]*)?`;
const TASK = new RegExp(String.raw`^/classes/${ID}/lists/${ID}`);
const GROUP = new RegExp(String.raw`^/classes/${ID}(/members|/follow-up)?/?$`);
const SET = new RegExp(String.raw`^/lists/(?:new|${ID})/?$`);

/** A classroom URL, including the old /class/... ones. */
export function routeFromPath(path: string, search = ""): Route {
  const group = Number(new URLSearchParams(search).get("group")) || null;
  let m = TASK.exec(path);
  if (m) return { page: "task", taskId: Number(m[2]), groupId: Number(m[1]) || null };
  m = /^\/class\/task\/(\d+)\/edit/.exec(path);
  if (m) return { page: "task", taskId: Number(m[1]), groupId: group };
  m = GROUP.exec(path);
  if (m) return { page: "group", groupId: Number(m[1]), tab: m[2] === "/members" ? "members" : m[2] ? "followup" : "lists" };
  m = /^\/class\/group\/(\d+)(\/students|\/follow-up)?/.exec(path);
  if (m) return { page: "group", groupId: Number(m[1]), tab: m[2] === "/students" ? "members" : m[2] ? "followup" : "lists" };
  m = SET.exec(path) ?? /^\/class\/set\/(?:new|(\d+))/.exec(path);
  if (m) return { page: "set", setId: m[1] ? Number(m[1]) : null, groupId: group };
  if (/^\/lists\/?$/.test(path) || path.startsWith("/class/library")) return { page: "library", groupId: group };
  const period = new URLSearchParams(search).get("period");
  return period ? { page: "home", period } : { page: "home" };
}

/** The URL of a route. `groupName` gives a class's name for the link. */
export function pathOf(r: Route, groupName: (id: number) => string | undefined = () => undefined): string {
  const q = (g: number | null) => (g ? `?group=${g}` : "");
  switch (r.page) {
    case "library":
      return `/lists${q(r.groupId)}`;
    case "set":
      return `/lists/${r.setId == null ? "new" : named(r.setId, r.title)}${q(r.groupId)}`;
    case "group":
      return `/classes/${named(r.groupId, groupName(r.groupId))}${TAB_PATH[r.tab ?? "lists"]}`;
    case "task":
      return r.groupId == null
        ? `/classes/0/lists/${named(r.taskId, r.title)}` // the editor puts in the class once loaded
        : `/classes/${named(r.groupId, groupName(r.groupId))}/lists/${named(r.taskId, r.title)}`;
    default:
      return r.period ? `/classes?period=${slug(r.period)}` : "/classes";
  }
}

/** Whether a path belongs to the classroom. */
export function isClassPath(path: string): boolean {
  return /^\/(class|classes|lists)(\/|$)/.test(path);
}

/** One level up in the classroom: null means out of the classroom. */
export function upOf(r: Route): Route | null {
  switch (r.page) {
    case "home":
      return null;
    case "set":
      return { page: "library", groupId: r.groupId };
    case "task":
      return r.groupId ? { page: "group", groupId: r.groupId } : { page: "home" };
    default: // library, a class page and its tabs
      return { page: "home" };
  }
}
