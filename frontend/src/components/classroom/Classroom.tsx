import { useCallback, useEffect, useState } from "react";
import type { ClassGroup, Identity } from "../../types";
import { getMyGroups } from "../../api";
import ClassHome from "./ClassHome";
import Library from "./Library";
import SetEditor from "./SetEditor";
import GroupPage from "./GroupPage";
import GroupStudents from "./GroupStudents";

// Each screen is a real URL under /class, so Back and reload work.
export type Route =
  | { page: "home" }
  | { page: "library"; groupId: number | null }
  | { page: "set"; setId: number | null; groupId: number | null }
  | { page: "group"; groupId: number }
  | { page: "students"; groupId: number };

export function routeFromPath(path = window.location.pathname, search = window.location.search): Route {
  const group = Number(new URLSearchParams(search).get("group")) || null;
  let m = /^\/class\/group\/(\d+)\/students/.exec(path);
  if (m) return { page: "students", groupId: Number(m[1]) };
  m = /^\/class\/group\/(\d+)/.exec(path);
  if (m) return { page: "group", groupId: Number(m[1]) };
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
      return `/class/group/${r.groupId}`;
    case "students":
      return `/class/group/${r.groupId}/students`;
    default:
      return "/class";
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
  const current =
    route.page === "group" || route.page === "students"
      ? groups?.find((g) => g.id === route.groupId) ?? null
      : null;

  return (
    <div className="cls">
      <header className="cls-top cls-nav">
        <button className="back" onClick={onClose} aria-label="Back to the app">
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
        ) : !current ? (
          <p className="sec-empty">This group is not one of yours.</p>
        ) : route.page === "group" ? (
          <GroupPage ctx={ctx} group={current} />
        ) : (
          <GroupStudents ctx={ctx} group={current} />
        )}
      </div>
    </div>
  );
}
