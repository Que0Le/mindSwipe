import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClassGroup, GroupPerson, PartKey, QSet, Task, TaskAnswer, TaskOverview, TaskPart, TaskQuestion } from "../../types";
import {
  deleteTask,
  getGroupPeople,
  getGroupTasks,
  getLibrary,
  getTaskAnswers,
  getTaskKeys,
  getTaskOverviews,
  removeTaskQuestion,
} from "../../api";
import { groupAnswers, type AnswerGroup } from "../../answerStats";
import type { ClassCtx, GroupTab } from "./Classroom";
import AssignDialog from "./AssignDialog";
import GroupStudents from "./GroupStudents";
import FollowUp from "./FollowUp";
import Kebab from "./Kebab";
import SearchPick from "./SearchPick";
import MathText from "../MathText";
import { useEscape } from "./useEscape";
import { errText, KIND_LABEL, keyLabel, LIST_CHANNEL, NAMES_WARNING, pct } from "./format";

interface Props {
  ctx: ClassCtx;
  group: ClassGroup;
  tab: GroupTab;
}

const GROUP_KIND: Record<string, string> = { class: "Class", course: "Course" };

/** Tabs that show student names start hidden. */
const PRIVATE: Record<GroupTab, boolean> = { lists: false, members: true, followup: true };

/** One class: its exercise lists (no names, safe to project), its members and
 *  the follow-up. The two tabs with names stay hidden until "Show" is pressed
 *  and hide again on any change of tab; a double-click on the tab opens it shown. */
export default function GroupPage({ ctx, group, tab }: Props) {
  const { go } = ctx;
  const [shownTab, setShownTab] = useState<GroupTab | null>(null);
  // A change of tab (click, Back, Forward) hides again before the new tab
  // renders, so names never flash up.
  const [lastTab, setLastTab] = useState(tab);
  if (tab !== lastTab) {
    setLastTab(tab);
    setShownTab(null);
  }
  const hidden = PRIVATE[tab] && shownTab !== tab;

  const tabButton = (t: GroupTab, label: string) => (
    <button
      role="tab"
      aria-selected={tab === t}
      className={tab === t ? "on" : ""}
      title={PRIVATE[t] ? "Double-click to open it shown" : undefined}
      onClick={() => tab !== t && go({ page: "group", groupId: group.id, tab: t })}
      onDoubleClick={() => PRIVATE[t] && setShownTab(t)}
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
        {group.subject && <span className="cls-muted">{group.subject}</span>}
      </div>
      <div className="cls-tabs" role="tablist">
        {tabButton("lists", "Exercise lists")}
        {tabButton("members", "Members")}
        {tabButton("followup", "Follow-up")}
      </div>
      <div className="cls-panel">
        {tab === "lists" ? (
          <ExerciseLists ctx={ctx} group={group} />
        ) : hidden ? (
          <div className="cls-hidden">
            <p className="cls-muted">Hidden, because this tab shows names.</p>
            <button className="btn-ghost" onClick={() => setShownTab(tab)}>
              Show
            </button>
            <p className="cls-muted">Tip: double-click a tab to open it shown.</p>
          </div>
        ) : (
          <>
            <p className="cls-warn">{NAMES_WARNING}</p>
            {tab === "members" ? <GroupStudents ctx={ctx} group={group} /> : <FollowUp group={group} />}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Exercise lists tab
// ---------------------------------------------------------------------------

/** What an expanded list or an overlay needs: every answer, and the keys. */
interface Details {
  answers: TaskAnswer[];
  keys: Map<number, { key: PartKey }>;
}

type Overlay = { kind: "progress"; task: Task } | { kind: "who"; task: Task; question: TaskQuestion };

function ExerciseLists({ ctx, group }: { ctx: ClassCtx; group: ClassGroup }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [overview, setOverview] = useState<Map<number, TaskOverview>>(new Map());
  const [library, setLibrary] = useState<QSet[]>([]);
  const [details, setDetails] = useState<Map<number, Details>>(new Map());
  const loaded = useRef(details);
  loaded.current = details;
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [assign, setAssign] = useState<number | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [t, o] = await Promise.all([getGroupTasks([group.id]), getTaskOverviews(group.id)]);
      setTasks(t);
      setOverview(o);
    } catch (e) {
      setError(errText(e, "Could not load the lists."));
      setTasks([]);
    }
  }, [group.id]);

  const loadDetails = useCallback(async (taskId: number) => {
    try {
      const [answers, keys] = await Promise.all([getTaskAnswers(taskId), getTaskKeys(taskId)]);
      setDetails((m) => new Map(m).set(taskId, { answers, keys }));
    } catch (e) {
      setError(errText(e, "Could not load the answers."));
    }
  }, []);

  // A list or its questions changed: the list row and, if loaded, its details.
  const changed = useCallback(
    (taskId: number) => {
      void reload();
      if (loaded.current.has(taskId)) void loadDetails(taskId);
    },
    [reload, loadDetails]
  );

  useEffect(() => {
    void reload();
    getLibrary().then(setLibrary).catch(() => {});
  }, [reload]);

  // Saved in the editor tab ("Edit in new tab"): refresh that one list.
  useEffect(() => {
    const ch = new BroadcastChannel(LIST_CHANNEL);
    ch.onmessage = (e: MessageEvent<{ taskId: number }>) => changed(e.data.taskId);
    return () => ch.close();
  }, [changed]);

  const sets = useMemo(() => new Map(library.map((s) => [s.id, s])), [library]);
  const searchable = useMemo(
    () =>
      library
        .filter((s) => s.questionCount > 0)
        .sort((a, b) => Number(b.mine) - Number(a.mine) || a.title.localeCompare(b.title)),
    [library]
  );

  const toggle = (t: Task) => {
    const opening = !open.has(t.id);
    setOpen((s) => {
      const n = new Set(s);
      if (opening) n.add(t.id);
      else n.delete(t.id);
      return n;
    });
    if (opening && !details.has(t.id)) void loadDetails(t.id);
  };

  const show = (o: Overlay) => {
    if (!details.has(o.task.id)) void loadDetails(o.task.id);
    setOverlay(o);
  };

  async function remove(t: Task) {
    if (!window.confirm(`Remove “${t.title}” from ${group.name}? All answers to it are deleted.`)) return;
    try {
      await deleteTask(t.id);
      await reload();
    } catch (e) {
      setError(errText(e, "Could not remove the list."));
    }
  }

  async function removeQuestion(t: Task, q: TaskQuestion) {
    if (!window.confirm(`Remove question ${q.no} from “${t.title}”? Answers to it are deleted.`)) return;
    try {
      await removeTaskQuestion(t.id, q.no);
      changed(t.id);
    } catch (e) {
      setError(errText(e, "Could not remove the question."));
    }
  }

  return (
    <>
      <div className="cls-search">
        <SearchPick
          items={searchable}
          label="Search existing lists …"
          text={(s) => s.title}
          extra={(s) => `${s.folder ?? ""} ${s.packTitle ?? ""}`}
          sub={(s) =>
            `${s.mine ? "my list" : `template${s.packTitle ? `, ${s.packTitle}` : ""}`} · ${s.questionCount} question${s.questionCount === 1 ? "" : "s"}`
          }
          keyOf={(s) => s.id}
          empty="No list matches."
          onAdd={(s) => setAssign(s.id)}
        />
      </div>
      {error && <p className="form-error">{error}</p>}
      {tasks === null && <p className="sec-empty">Loading…</p>}
      {tasks?.length === 0 && <p className="cls-muted">No exercise lists yet. Search your library above and add one.</p>}
      {tasks?.map((t) => (
        <ListRow
          key={t.id}
          task={t}
          origin={originOf(t, sets)}
          overview={overview.get(t.id)}
          open={open.has(t.id)}
          details={details.get(t.id)}
          onToggle={() => toggle(t)}
          onEdit={() => window.open(`/class/task/${t.id}/edit?group=${t.groupId}`, "_blank")}
          onRemove={() => remove(t)}
          onProgress={() => show({ kind: "progress", task: t })}
          onWho={(q) => show({ kind: "who", task: t, question: q })}
          onRemoveQuestion={(q) => removeQuestion(t, q)}
        />
      ))}

      {assign != null && (
        <AssignDialog
          ctx={ctx}
          sets={library}
          setId={assign}
          groupId={group.id}
          onClose={() => setAssign(null)}
          onDone={() => {
            setAssign(null);
            void reload();
          }}
        />
      )}
      {overlay && (
        <AnswersOverlay overlay={overlay} group={group} details={details.get(overlay.task.id)} onClose={() => setOverlay(null)} />
      )}
    </>
  );
}

/** Where a handed-out list came from, in a few words. */
function originOf(t: Task, sets: Map<number, QSet>): string {
  const modified = t.modified ? "modified for this class" : "";
  const s = t.setId != null ? sets.get(t.setId) : undefined;
  const template = s?.clonedFrom != null ? sets.get(s.clonedFrom) : undefined;
  const from = !s
    ? t.setId == null
      ? "library list deleted"
      : ""
    : s.packId
      ? `from template ${s.title}`
      : template
        ? `from template ${template.title}`
        : `from my list ${s.title}`;
  return [from, modified].filter(Boolean).join(", ");
}

/** The key of a part as a teacher reads it. */
function keyText(p: TaskPart, keys: Details["keys"]): string {
  return keyLabel({ answerType: p.type, choices: p.choices }, keys.get(p.id)?.key ?? {});
}

/** Answers grouped per part id, in one pass. */
function byPart(answers: TaskAnswer[]): Map<number, TaskAnswer[]> {
  const m = new Map<number, TaskAnswer[]>();
  for (const a of answers) m.set(a.partId, [...(m.get(a.partId) ?? []), a]);
  return m;
}

// ---------------------------------------------------------------------------
// One list: head row, and its questions when expanded
// ---------------------------------------------------------------------------

function ListRow(props: {
  task: Task;
  origin: string;
  overview?: TaskOverview;
  open: boolean;
  details?: Details;
  onToggle: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onProgress: () => void;
  onWho: (q: TaskQuestion) => void;
  onRemoveQuestion: (q: TaskQuestion) => void;
}) {
  const { task: t, overview: o, open } = props;
  const avg = o ? pct(o.earned, o.possible) : null;
  const notYet = new Date(t.startsAt).getTime() > Date.now();
  return (
    <div className="cls-xlist">
      <div className="cls-xlist-head">
        <button className="cls-expand" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={props.onToggle}>
          {open ? "△" : "▽"}
        </button>
        <button className="cls-xlist-title" onClick={props.onToggle}>
          <strong>
            {t.title}: {KIND_LABEL[t.kind]}
          </strong>
          <span className="cls-muted">
            {[props.origin, notYet ? `starts ${new Date(t.startsAt).toLocaleDateString()}` : ""].filter(Boolean).join(" · ")}
          </span>
        </button>
        <div className="cls-xlist-nums">
          <span>total: {t.questions.length}</span>
          <span>avg: {avg == null ? "–" : `${avg}%`}</span>
        </div>
        <Kebab
          label={`Actions for ${t.title}`}
          items={[
            { label: "Edit in new tab", onClick: props.onEdit },
            { label: "Remove", onClick: props.onRemove, danger: true },
            { label: "View progress in details", onClick: props.onProgress },
          ]}
        />
      </div>
      {open &&
        (props.details ? (
          <ListQuestions task={t} details={props.details} onWho={props.onWho} onRemove={props.onRemoveQuestion} />
        ) : (
          <p className="cls-muted cls-pad">Loading…</p>
        ))}
    </div>
  );
}

function ListQuestions({
  task,
  details,
  onWho,
  onRemove,
}: {
  task: Task;
  details: Details;
  onWho: (q: TaskQuestion) => void;
  onRemove: (q: TaskQuestion) => void;
}) {
  const groups = useMemo(() => {
    const answers = byPart(details.answers);
    return new Map(
      task.questions.flatMap((q) => q.parts.map((p) => [p.id, groupAnswers(p.type, p.choices, answers.get(p.id) ?? [])] as const))
    );
  }, [task, details.answers]);

  return (
    <div className="cls-qlist">
      {task.questions.map((q) => (
        <div className="cls-qrow" key={q.id}>
          <div className="cls-qtext">
            <span className="cls-qno">{q.no}.</span> <MathText text={q.text} />
            {(q.parts.length > 1 || q.parts[0]?.prompt) &&
              q.parts.map((p) => (
                <div key={p.id} className="cls-qpart">
                  {q.parts.length > 1 && <span className="cls-muted">{p.label}) </span>}
                  <MathText text={p.prompt} />
                </div>
              ))}
          </div>
          <div className="cls-qstats">
            {q.parts.map((p) => (
              <PartStats
                key={p.id}
                label={q.parts.length > 1 ? `${p.label})` : ""}
                keyText={keyText(p, details.keys)}
                groups={groups.get(p.id) ?? []}
              />
            ))}
          </div>
          <Kebab
            label={`Actions for question ${q.no}`}
            items={[
              { label: "Who answered what", onClick: () => onWho(q) },
              { label: "Remove from this list", onClick: () => onRemove(q), danger: true },
            ]}
          />
        </div>
      ))}
    </div>
  );
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SHOW_WRONG = 4;

/** "✓ 8 · 56%", then the wrong answers from most to least common. */
function PartStats({ label, keyText, groups }: { label: string; keyText: string; groups: AnswerGroup[] }) {
  const wrong = groups.filter((g) => !g.correct);
  const rightShare = groups.reduce((n, g) => n + (g.correct ? g.share : 0), 0);
  const total = groups.reduce((n, g) => n + g.count, 0);
  return (
    <div className="cls-pstats">
      {label && <span className="cls-plabel">{label}</span>}
      <div>
        {total === 0 ? (
          <span className="cls-muted">
            ✓ <MathText text={keyText} /> · no answers yet
          </span>
        ) : (
          <>
            <span className="cls-right">
              ✓ <MathText text={keyText} /> · {rightShare}%
            </span>
            <span className="cls-muted"> of {total}</span>
            <div className="cls-wrong">
              {wrong.slice(0, SHOW_WRONG).map((g, i) => (
                <span key={i}>
                  {LETTERS[i]}. <MathText text={g.text} /> · {g.share}%
                </span>
              ))}
              {wrong.length > SHOW_WRONG && <span className="cls-muted">+{wrong.length - SHOW_WRONG} more</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Overlays with names: who answered what, progress per student
// ---------------------------------------------------------------------------

function AnswersOverlay({
  overlay,
  group,
  details,
  onClose,
}: {
  overlay: Overlay;
  group: ClassGroup;
  details?: Details;
  onClose: () => void;
}) {
  const [students, setStudents] = useState<GroupPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = overlay.task;
  useEscape(onClose);

  useEffect(() => {
    getGroupPeople(group.id)
      .then((p) => setStudents(p.filter((x) => x.role === "student")))
      .catch((e) => setError(errText(e, "Could not load the class.")));
  }, [group.id]);

  const names = useMemo(() => new Map((students ?? []).map((s) => [s.userId, s.name])), [students]);
  const name = (id: string) => names.get(id) ?? "Former member";

  return (
    <div className="tool-scrim" onClick={onClose}>
      <div className="tool-modal cls-overlay" role="dialog" aria-label="Answers" onClick={(e) => e.stopPropagation()}>
        <div className="cls-row">
          <h2>{overlay.kind === "who" ? `${t.title}: question ${overlay.question.no}` : `${t.title}: progress`}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="cls-warn">{NAMES_WARNING}</p>
        {error && <p className="form-error">{error}</p>}
        {!students || !details ? (
          <p className="cls-muted">Loading…</p>
        ) : overlay.kind === "who" ? (
          <WhoAnswered question={overlay.question} details={details} students={students} name={name} />
        ) : (
          <Progress task={t} answers={details.answers} students={students} name={name} />
        )}
      </div>
    </div>
  );
}

function WhoAnswered({
  question: q,
  details,
  students,
  name,
}: {
  question: TaskQuestion;
  details: Details;
  students: GroupPerson[];
  name: (id: string) => string;
}) {
  const answers = byPart(details.answers);
  return (
    <div className="cls-who">
      <div className="cls-qtext">
        <MathText text={q.text} />
      </div>
      {q.parts.map((p) => {
        const mine = answers.get(p.id) ?? [];
        const done = new Set(mine.map((a) => a.userId));
        const missing = students.filter((s) => !done.has(s.userId));
        let letter = 0;
        return (
          <div key={p.id} className="cls-who-part">
            <strong>
              {q.parts.length > 1 ? `${p.label}) ` : ""}
              <MathText text={p.prompt} />
            </strong>
            <span className="cls-muted">
              {" "}
              answer: <MathText text={keyText(p, details.keys)} />
            </span>
            <table className="cls-table">
              <tbody>
                {groupAnswers(p.type, p.choices, mine).map((g, i) => (
                  <tr key={i}>
                    <td className={g.correct ? "cls-right" : ""}>
                      {g.correct ? "✓" : `${LETTERS[letter++]}.`} <MathText text={g.text} />
                    </td>
                    <td className="cls-num">{g.share}%</td>
                    <td>{g.userIds.map(name).sort().join(", ")}</td>
                  </tr>
                ))}
                {missing.length > 0 && (
                  <tr>
                    <td className="cls-muted">not answered</td>
                    <td />
                    <td className="cls-muted">{missing.map((s) => s.name).join(", ")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

function Progress({
  task,
  answers,
  students,
  name,
}: {
  task: Task;
  answers: TaskAnswer[];
  students: GroupPerson[];
  name: (id: string) => string;
}) {
  const parts = task.questions.flatMap((q) => q.parts.map((p) => ({ id: p.id, label: `${q.no}${q.parts.length > 1 ? p.label : ""}` })));
  const byUser = new Map<string, Map<number, TaskAnswer>>();
  for (const a of answers) byUser.set(a.userId, (byUser.get(a.userId) ?? new Map()).set(a.partId, a));
  // Everyone in the class, plus anyone who answered and has left since.
  const rows = [...new Set([...students.map((s) => s.userId), ...byUser.keys()])]
    .map((id) => {
      const m = byUser.get(id) ?? new Map<number, TaskAnswer>();
      return { id, name: name(id), m, earned: [...m.values()].reduce((n, a) => n + a.earned, 0) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="cls-table-wrap">
      <table className="cls-table cls-progress">
        <thead>
          <tr>
            <th>Student</th>
            {parts.map((p) => (
              <th key={p.id}>{p.label}</th>
            ))}
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              {parts.map((p) => {
                const a = r.m.get(p.id);
                return (
                  <td key={p.id} className={a ? (a.correct ? "cls-right" : "cls-bad") : "cls-muted"}>
                    {a ? (a.correct ? "✓" : "✗") : "·"}
                  </td>
                );
              })}
              <td className="cls-num">{r.m.size === 0 ? "–" : `${pct(r.earned, task.totalPoints) ?? 0}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cls-muted">✓ right, ✗ wrong, · not answered yet</p>
    </div>
  );
}
