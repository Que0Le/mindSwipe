import { useEffect, useRef, useSyncExternalStore } from "react";
import { isClassPath } from "./components/classroom/routes.ts";

// The app's addresses: the one place that writes the browser's history. Pages
// call navigate() to move and usePath() to follow; what an address means stays
// with the page (classroom/routes.ts, Market, Explore). Every entry carries its
// position `i`, so a Back that would lose unsaved work can be undone.

/** The page an address shows. */
export type View = "dashboard" | "class" | "task" | "explore" | "market" | "graph" | "join" | "settings";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The view a path shows. Unknown and old paths (/swipe, /teach) are home. */
export function viewOf(path: string): View {
  if (isClassPath(path)) return "class"; // /classes/..., /lists/...
  if (taskIdOf(path) != null) return "task";
  if (under(path, "/explore")) return "explore";
  if (under(path, "/market")) return "market";
  if (path === "/graph") return "graph";
  if (under(path, "/join")) return "join";
  if (path === "/settings") return "settings";
  return "dashboard";
}

/** /task/45: a student's exercise list. */
export function taskIdOf(path: string): number | null {
  const m = /^\/task\/(\d+)/.exec(path);
  return m ? Number(m[1]) : null;
}

let path = "/"; // the page on screen; the address bar may be ahead while Back is being asked about
let at = 0; // its position in the history
const followers = new Set<() => void>();
const popFollowers = new Set<() => void>();

function arrive(i: number) {
  at = i;
  path = window.location.pathname;
  followers.forEach((f) => f());
}

/** Go to an address of the app: a new history entry, or in place of this one. */
export function navigate(url: string, replace = false): void {
  const i = replace ? at : at + 1;
  if (replace) window.history.replaceState({ i }, "", url);
  else window.history.pushState({ i }, "", url);
  arrive(i);
}

const follow = (f: () => void) => {
  followers.add(f);
  return () => void followers.delete(f);
};

/** The path of the page on screen, kept up to date. */
export function usePath(): string {
  return useSyncExternalStore(follow, () => path);
}

/** Calls `fn` after Back or Forward, for what a page reads from the address
 *  only then (a search text, say). */
export function useOnBack(fn: () => void): void {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const f = () => latest.current();
    popFollowers.add(f);
    return () => void popFollowers.delete(f);
  }, []);
}

// --- unsaved changes ---
let guard: (() => Promise<boolean>) | null = null;
let asking = false;
let agreed: number | null = null; // the entry the teacher chose to go to

/** While set, leaving the page asks `ask` first. Returns how to take it off. */
export function guardLeaving(ask: () => Promise<boolean>): () => void {
  guard = ask;
  return () => {
    if (guard === ask) guard = null;
  };
}

/** True when nothing is unsaved, or the teacher chooses to lose it. */
export async function okToLeave(): Promise<boolean> {
  if (!guard) return true;
  asking = true;
  try {
    return await guard();
  } finally {
    asking = false;
  }
}

function onPopState(e: PopStateEvent) {
  const to = (e.state as { i?: number } | null)?.i ?? 0;
  if (to === at) return; // put back below: the page never left
  if (guard && to !== agreed) {
    // The browser has already moved: put it back, ask, and move again on a yes.
    const steps = to - at;
    window.history.go(-steps);
    if (asking) return;
    void okToLeave().then((ok) => {
      if (!ok) return;
      agreed = to;
      window.history.go(steps);
    });
    return;
  }
  agreed = null;
  arrive(to);
  popFollowers.forEach((f) => f());
}

/** Once, before the first render. A page opened by its link gets home
 *  underneath, so Back leads there; a refresh keeps the history as it is. */
export function startNav(): void {
  const known = (window.history.state as { i?: number } | null)?.i;
  const here = window.location.pathname + window.location.search;
  path = window.location.pathname;
  at = known ?? 0;
  if (viewOf(path) === "dashboard") {
    navigate("/", true); // a clean address, also for an old link
  } else if (known === undefined) {
    navigate("/", true);
    navigate(here);
  }
  window.addEventListener("popstate", onPopState);
}
