import { useEffect, useState } from "react";
import type { ClassGroup } from "../../types";
import type { ClassCtx, GroupTab } from "./Classroom";
import ExerciseLists from "./ExerciseLists";
import GroupStudents from "./GroupStudents";
import FollowUp from "./FollowUp";
import { usePresenting } from "./usePresenting";
import { dayLabel, NAMES_WARNING } from "./format";
import { errText } from "../../errors";
import { restoreGroup } from "../../api";
import Kebab from "./Kebab";
import SubjectSwitch, { useSubject } from "./SubjectSwitch";
import { ArchiveDialog, NewYearDialog, RenameDialog } from "./GroupDialogs";

interface Props {
  ctx: ClassCtx;
  group: ClassGroup;
  tab: GroupTab;
}

const GROUP_KIND: Record<string, string> = { class: "Class", course: "Course" };

/** One class: its exercise lists (no names), its members and the follow-up.
 *  Follow-up (who is behind, by name) stays hidden until "Show" is pressed or
 *  its tab double-clicked, and hides again on any change of tab. "Presenting"
 *  is for the projector: the Follow-up tab is gone and every right answer is
 *  hidden again. */
export default function GroupPage({ ctx, group, tab }: Props) {
  const { go } = ctx;
  const [presenting, setPresenting] = usePresenting();
  const [shown, setShown] = useState(false);
  const [dialog, setDialog] = useState<"rename" | "year" | "archive" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useSubject(`group_${group.id}`, group.subjects);
  // A change of tab (click, Back, Forward) hides Follow-up again before the
  // new tab renders, so names never flash up.
  const [lastTab, setLastTab] = useState(tab);
  if (tab !== lastTab) {
    setLastTab(tab);
    setShown(false);
  }

  // No Follow-up while presenting: leave it for the lists.
  useEffect(() => {
    if (presenting && tab === "followup") go({ page: "group", groupId: group.id, tab: "lists" }, true);
  }, [presenting, tab, go, group.id]);

  async function restore() {
    try {
      await restoreGroup(group.id);
      await ctx.reloadGroups();
    } catch (e) {
      setError(errText(e, "Could not restore the group."));
    }
  }

  const tabButton = (t: GroupTab, label: string) => (
    <button
      role="tab"
      aria-selected={tab === t}
      className={tab === t ? "on" : ""}
      title={t === "followup" ? "Double-click to open it shown" : undefined}
      onClick={() => tab !== t && go({ page: "group", groupId: group.id, tab: t })}
      onDoubleClick={() => t === "followup" && setShown(true)}
    >
      {label}
    </button>
  );

  return (
    <div className="cls-page">
      <div className="cls-box cls-head">
        <h1 className="cls-h1">
          {GROUP_KIND[group.kind] ? `${GROUP_KIND[group.kind]} ` : ""}
          {group.name}
        </h1>
        {group.period && <span className="cls-muted">{group.period}</span>}
        {group.subjects.length > 0 && <span className="cls-muted">{group.subjects.join(", ")}</span>}
        {group.previous && (
          <span className="cls-muted">
            continues{" "}
            <button className="cls-link" onClick={() => go({ page: "group", groupId: group.previous!.id })}>
              {group.previous.label}
            </button>
          </span>
        )}
        <span className="cls-grow" />
        <button
          className={`cls-present ${presenting ? "on" : ""}`}
          role="switch"
          aria-checked={presenting}
          title="For the projector: no Follow-up, answers hidden, larger text"
          onClick={() => setPresenting(!presenting)}
        >
          <span className="cls-knob" />
          Presenting
        </button>
        {!presenting && (
          <Kebab
            label="Class menu"
            items={[
              { label: "Name, period and subjects …", onClick: () => setDialog("rename") },
              ...(group.archivedAt
                ? [{ label: "Restore", onClick: restore }]
                : [
                    { label: "New school year …", onClick: () => setDialog("year") },
                    { label: "Archive …", onClick: () => setDialog("archive") },
                  ]),
            ]}
          />
        )}
      </div>
      {group.archivedAt && (
        <p className="cls-notice">
          Archived {dayLabel(group.archivedAt)}: no new answers.
          {group.next && (
            <>
              {" "}
              Continues as{" "}
              <button className="cls-link" onClick={() => go({ page: "group", groupId: group.next!.id })}>
                {group.next.label} →
              </button>
            </>
          )}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      {dialog === "rename" && <RenameDialog ctx={ctx} group={group} onClose={() => setDialog(null)} />}
      {dialog === "year" && <NewYearDialog ctx={ctx} group={group} onClose={() => setDialog(null)} />}
      {dialog === "archive" && <ArchiveDialog ctx={ctx} group={group} onClose={() => setDialog(null)} />}
      <div className="cls-tabs" role="tablist">
        {tabButton("lists", "Exercise lists")}
        {tabButton("members", "Members")}
        {!presenting && tabButton("followup", "Follow-up")}
      </div>
      {tab !== "members" && <SubjectSwitch subjects={group.subjects} value={subject} onChange={setSubject} />}
      <div className="cls-panel">
        {tab === "lists" ? (
          <ExerciseLists ctx={ctx} group={group} presenting={presenting} subject={subject} />
        ) : tab === "members" ? (
          <GroupStudents ctx={ctx} group={group} />
        ) : presenting ? null : shown ? (
          <>
            <p className="cls-warn">{NAMES_WARNING}</p>
            <FollowUp group={group} subject={subject} />
          </>
        ) : (
          <div className="cls-hidden">
            <p className="cls-muted">Hidden, because this tab shows who is behind.</p>
            <button className="btn-secondary" onClick={() => setShown(true)}>
              Show
            </button>
            <p className="cls-muted">Tip: double-click the tab to open it shown.</p>
          </div>
        )}
      </div>
    </div>
  );
}
