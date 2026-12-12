import type { ClassGroup, GroupPerson } from "../../types";
import { getGroupPeople, getGroupTasks, getStudentResults } from "../../api";
import { followUp, followUpLists, GAP, LOW_PCT, RECENT_LISTS } from "../../followUp";
import { KIND_LABEL, relDay, whenLabel } from "./format";
import { useLoad } from "../useLoad";

/** The private Follow-up tab: who hasn't finished, who is falling behind. */
export default function FollowUp({ group, subject }: { group: ClassGroup; subject: string | null }) {
  const { data, error } = useLoad(async () => {
    const [people, tasks] = await Promise.all([getGroupPeople(group.id), getGroupTasks([group.id])]);
    const lists = followUpLists(tasks, subject, Date.now());
    const ids = [...new Set([...lists.recent, ...lists.open].map((t) => t.id))];
    return followUp(people, lists, await getStudentResults(ids));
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
