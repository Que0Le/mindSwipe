import { useCallback, useEffect, useState } from "react";
import type { ClassGroup, Identity } from "../../types";
import { getMyGroups } from "../../api";
import ClassHome from "./ClassHome";
import Library from "./Library";
import SetEditor from "./SetEditor";
import GroupPage from "./GroupPage";
import TaskEditor from "./TaskEditor";

/** The tabs of a class page; Members and Follow-up show names. */
export type GroupTab = "lists" | "members" | "followup";
const TAB_PATH: Record<GroupTab, string> = { lists: "", members: "/students", followup: "/follow-up" };

// Each screen is a real URL under /class, so Back and reload work.
export type Route =
  | { page: "home" }
  | { page: "library"; groupId: number | null }
  | { page: "set"; setId: number | null; groupId: number | null }
  | { page: "group"; groupId: number; tab?: GroupTab }
  | { page: "task"; taskId: number; groupId: number | null };

export function routeFromPath(path = window.location.pathname, search = window.location.search): Route {
  const group = Number(new URLSearchParams(search).get("group")) || null;
  let m = /^\/class\/task\/(\d+)\/edit/.exec(path);
  if (m) return { page: "task", taskId: Number(m[1]), groupId: group };
  m = /^\/class\/group\/(\d+)(\/students|\/follow-up)?/.exec(path);
  if (m) return { page: "group", groupId: Number(m[1]), tab: m[2] === "/students" ? "members" : m[2] ? "followup" : "lists" };
  m = /^\/class\/set\/(new|\d+)/.exec(path);
  if (m) return { page: "set", setId: m[1] === "new" ? null : Number(m[1]), groupId: group };
  if (path.startsWith("/class/library")) return { page: "library", groupId: group };
  return { page: "home" };
}

export function pathOf(r: Route): string {
  const q = (g: number | null) => (g ? `?group=${g}` : "");
  switch (r.page) {
    case "library":
      return `/class/library${q(r.groupId)}`;
    case "set":
      return `/class/set/${r.setId ?? "new"}${q(r.groupId)}`;
    case "group":
      return `/class/group/${r.groupId}${TAB_PATH[r.tab ?? "lists"]}`;
    case "task":
      return `/class/task/${r.taskId}/edit${q(r.groupId)}`;
    default:
      return "/class";
  }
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

export interface ClassCtx {
  identity: Identity;
  tenantId: number;
  groups: ClassGroup[];
  reloadGroups: () => Promise<void>;
  go: (r: Route, replace?: boolean) => void;
}

interface Props {
  identity: Identity;
  onClose: () => void;
}

export default function Classroom({ identity, onClose }: Props) {
  const [route, setRoute] = useState<Route>(() => routeFromPath());
  const [groups, setGroups] = useState<ClassGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadGroups = useCallback(async () => {
    try {
      setGroups(await getMyGroups());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your groups.");
      setGroups([]);
    }
  }, []);

  useEffect(() => {
    void reloadGroups();
  }, [reloadGroups]);

  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname.startsWith("/class")) setRoute(routeFromPath());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((r: Route, replace = false) => {
    const url = pathOf(r);
    if (replace) window.history.replaceState({ ms: "class" }, "", url);
    else window.history.pushState({ ms: "class" }, "", url);
    setRoute(r);
    document.querySelector(".cls-body")?.scrollTo(0, 0);
  }, []);

  const tenantId = identity.tenantId;
  if (tenantId == null) {
    return (
      <div className="cls">
        <div className="cls-body">
          <p className="sec-empty">The classroom needs a school account.</p>
          <button className="btn-ghost" onClick={onClose}>
            Back
          </button>
        </div>
      </div>
    );
  }

  const ctx: ClassCtx = { identity, tenantId, groups: groups ?? [], reloadGroups, go };
  const current = route.page === "group" ? groups?.find((g) => g.id === route.groupId) ?? null : null;

  return (
    <div className="cls">
      <header className="cls-top cls-nav">
        <button
          className="back"
          onClick={() => {
            const up = upOf(route);
            if (up) go(up);
            else onClose();
          }}
          aria-label={route.page === "home" ? "Back to the app" : "Up one level"}
        >
          ←
        </button>
        <button className={`cls-tab ${route.page === "home" ? "on" : ""}`} onClick={() => go({ page: "home" })}>
          Home
        </button>
        <button
          className={`cls-tab ${route.page === "library" || route.page === "set" ? "on" : ""}`}
          onClick={() => go({ page: "library", groupId: null })}
        >
          Library
        </button>
        {current && (
          <button className="cls-tab on" onClick={() => go({ page: "group", groupId: current.id })}>
            {current.name}
          </button>
        )}
      </header>

      <div className="cls-body">
        {error && <p className="form-error">{error}</p>}
        {groups === null ? (
          <p className="sec-empty">Loading…</p>
        ) : route.page === "home" ? (
          <ClassHome ctx={ctx} />
        ) : route.page === "library" ? (
          <Library ctx={ctx} groupId={route.groupId} />
        ) : route.page === "set" ? (
          <SetEditor ctx={ctx} setId={route.setId} groupId={route.groupId} />
        ) : route.page === "task" ? (
          <TaskEditor key={route.taskId} ctx={ctx} taskId={route.taskId} groupId={route.groupId} />
        ) : !current ? (
          <p className="sec-empty">This group is not one of yours.</p>
        ) : (
          <GroupPage ctx={ctx} group={current} tab={route.tab ?? "lists"} />
        )}
      </div>
    </div>
  );
}
