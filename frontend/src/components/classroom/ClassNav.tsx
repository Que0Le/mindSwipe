import type { ClassGroup } from "../../types";
import { groupLabel } from "../../api";
import { upOf, type Route } from "./routes";

/** The classroom's part of the top bar: ← up one level (not on Classes: the
 *  logo leads back to the app), the two fixed tabs, the open class, and the
 *  page's main action. */
export default function ClassNav({ route, go, current }: { route: Route; go: (r: Route) => void; current: ClassGroup | null }) {
  const up = upOf(route);
  return (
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
  );
}
