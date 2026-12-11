import { useCallback, useEffect, useRef, useState } from "react";
import type { ClassGroup, Identity } from "../../types";
import type { Persona } from "../../auth";
import TopBar from "../TopBar";
import { getMyGroups, groupLabel } from "../../api";
import ClassHome from "./ClassHome";
import Library from "./Library";
import SetEditor from "./SetEditor";
import GroupPage from "./GroupPage";
import TaskEditor from "./TaskEditor";
import { isClassPath, pathOf, routeFromPath, upOf, type GroupTab, type Route } from "./routes";

export type { GroupTab, Route };

export interface ClassCtx {
  identity: Identity;
  tenantId: number;
  /** My active groups: the ones to hand lists out to. */
  groups: ClassGroup[];
  /** Archived ones too. */
  allGroups: ClassGroup[];
  reloadGroups: () => Promise<void>;
  go: (r: Route, replace?: boolean) => void;
  /** A class's name, for links built outside `go`. */
  nameOf: (id: number) => string | undefined;
}

interface Props {
  identity: Identity;
  onClose: () => void;
  onSwitchPersona: (p: Persona) => void;
  onClassLogin: () => void;
}

export default function Classroom({ identity, onClose, onSwitchPersona, onClassLogin }: Props) {
  const [route, setRoute] = useState<Route>(() => routeFromPath(window.location.pathname, window.location.search));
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
      if (isClassPath(window.location.pathname)) setRoute(routeFromPath(window.location.pathname, window.location.search));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // class names for the links; a ref so `go` stays stable
  const groupsRef = useRef<ClassGroup[]>([]);
  groupsRef.current = groups ?? [];
  const nameOf = useCallback((id: number) => {
    const g = groupsRef.current.find((x) => x.id === id);
    return g && groupLabel(g);
  }, []);

  const go = useCallback((r: Route, replace = false) => {
    const url = pathOf(r, nameOf);
    if (replace) window.history.replaceState({ ms: "class" }, "", url);
    else window.history.pushState({ ms: "class" }, "", url);
    setRoute(r);
    if (!replace) document.querySelector(".cls-body")?.scrollTo(0, 0);
  }, [nameOf]);

  // An old, renamed or bare link shows the current one, without a new history entry.
  useEffect(() => {
    if (groups === null) return;
    const url = pathOf(route, nameOf);
    if (url !== window.location.pathname + window.location.search) window.history.replaceState({ ms: "class" }, "", url);
  }, [route, groups, nameOf]);


  const tenantId = identity.tenantId;
  if (tenantId == null) {
    return (
      <div className="cls">
        <TopBar onHome={onClose} onSwitchPersona={onSwitchPersona} onClassLogin={onClassLogin} />
        <div className="cls-body">
          <p className="sec-empty">The classroom needs a school account.</p>
          <button className="btn-ghost" onClick={onClose}>
            Back
          </button>
        </div>
      </div>
    );
  }

  const all = groups ?? [];
  const ctx: ClassCtx = { identity, tenantId, groups: all.filter((g) => !g.archivedAt), allGroups: all, reloadGroups, go, nameOf };
  const current = route.page === "group" ? groups?.find((g) => g.id === route.groupId) ?? null : null;
  // Top levels (Classes) have no ←: the logo leads back to the app.
  const up = upOf(route);

  return (
    <div className="cls">
      <TopBar
        onHome={onClose}
        onSwitchPersona={onSwitchPersona}
        onClassLogin={onClassLogin}
        navLabel="Classroom"
        nav={
          <>
            {up && (
              <button className="back" onClick={() => go(up)} aria-label="Up one level" title="Up one level">
                ←
              </button>
            )}
            <button className={`cls-tab ${route.page === "home" ? "on" : ""}`} onClick={() => go({ page: "home" })}>
              Classes
            </button>
            <button
              className={`cls-tab ${route.page === "library" || route.page === "set" ? "on" : ""}`}
              onClick={() => go({ page: "library", groupId: null })}
            >
              Exercise lists
            </button>
            {current && (
              <button className="cls-tab on" onClick={() => go({ page: "group", groupId: current.id })}>
                {groupLabel(current)}
              </button>
            )}
            {route.page === "library" && (
              <button className="btn-primary btn-sm topbar-act" onClick={() => go({ page: "set", setId: null, groupId: route.groupId })}>
                + New list
              </button>
            )}
          </>
        }
      />

      {/* Exercise lists is a full-screen app: its columns scroll, not the page */}
      <div className={`cls-body ${route.page === "library" ? "cls-body-fill" : ""}`}>
        {error && <p className="form-error">{error}</p>}
        {groups === null ? (
          <p className="sec-empty">Loading…</p>
        ) : route.page === "home" ? (
          <ClassHome ctx={ctx} period={route.period ?? null} />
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
