import { useMemo, useState } from "react";
import type { Identity } from "../types";
import { getMyTasks, setMyTaskArchived, type MyTask } from "../api";
import TopBar from "./TopBar";
import { dayTimeLabel, isClosed, KIND_LABEL, whenLabel } from "./classroom/format";
import SubjectSwitch, { useSubject } from "./classroom/SubjectSwitch";
import Kebab from "./classroom/Kebab";
import SortSelect from "./classroom/SortSelect";
import { useStoredChoice } from "./classroom/useStored";
import { errText } from "../errors";
import { useLoad } from "./useLoad";

interface Props {
  identity: Identity;
  /** The classroom at a page: "/classes" or "/lists". */
  onOpenClass: (path: string) => void;
  onOpenTask: (id: number) => void;
  /** Public sets to search and practise. */
  onOpenExplore: () => void;
  onOpenMarket: () => void;
  onJoinGroup: () => void;
}

// How a student orders their exercise lists; kept on the device.
type ListSort = "new" | "due" | "todo" | "subject";
const SORTS: readonly ListSort[] = ["new", "due", "todo", "subject"];
const SORT_LABEL: Record<ListSort, string> = { new: "newest", due: "due date", todo: "to do first", subject: "subject" };
/** Over two weeks past its due date, a list leaves the home screen by itself. */
const AUTO_ARCHIVE_MS = 14 * 24 * 3600 * 1000;
function isArchived(l: MyTask): boolean {
  if (l.archived != null) return l.archived;
  return l.task.dueAt != null && Date.parse(l.task.dueAt) + AUTO_ARCHIVE_MS < Date.now();
}
/** newest: handed out last first. due: open lists by deadline (none last),
 *  then closed ones, latest first. todo: unfinished open lists first, by
 *  deadline. subject: A to Z, newest first within one. */
function sortLists(lists: MyTask[], sort: ListSort): MyTask[] {
  const started = (l: MyTask) => l.task.startsAt ?? l.task.createdAt;
  const closed = (l: MyTask) => isClosed(l.task.dueAt);
  const due = (l: MyTask) => (l.task.dueAt ? Date.parse(l.task.dueAt) : Infinity);
  const newest = (a: MyTask, b: MyTask) => started(b).localeCompare(started(a));
  const byDue = (a: MyTask, b: MyTask) =>
    Number(closed(a)) - Number(closed(b)) || (closed(a) ? due(b) - due(a) : due(a) - due(b)) || newest(a, b);
  const todo = (l: MyTask) => !closed(l) && l.answered < l.parts;
  const cmp = {
    new: newest,
    due: byDue,
    todo: (a: MyTask, b: MyTask) => Number(todo(b)) - Number(todo(a)) || byDue(a, b),
    subject: (a: MyTask, b: MyTask) => (a.task.subject ?? "~").localeCompare(b.task.subject ?? "~") || newest(a, b),
  }[sort];
  return [...lists].sort(cmp);
}

/** Home: Explore for everyone, the classroom for teachers, a student's
 *  exercise lists. */
export default function Dashboard({
  identity,
  onOpenClass,
  onOpenTask,
  onOpenExplore,
  onOpenMarket,
  onJoinGroup,
}: Props) {
  const isMember = identity.tenantId != null;
  const isStudent = isMember && identity.role === "student";
  const loaded = useLoad(isStudent ? getMyTasks : null, [isStudent], "Could not load your exercise lists.");
  const tasks = useMemo(() => loaded.data ?? [], [loaded.data]);
  const setTasks = (fn: (ts: MyTask[]) => MyTask[]) => loaded.setData((ts) => ts && fn(ts));
  const [listError, setListError] = useState<string | null>(null);
  // A student's lists come from several subjects: a switch, A to Z, remembered on the device.
  const subjects = useMemo(
    () => [...new Set(tasks.flatMap(({ task }) => (task.subject ? [task.subject] : [])))].sort((a, b) => a.localeCompare(b)),
    [tasks]
  );
  const [subject, setSubject] = useSubject("student", subjects);
  const [sort, setSort] = useStoredChoice<ListSort>("ms_list_sort", SORTS, "new");
  // with one subject picked, sorting by subject does nothing: offered on All only
  // (a saved "subject" comes back there, meanwhile it is "newest")
  const sorts = SORTS.filter((k) => !(subject && k === "subject"));
  const sortNow: ListSort = sorts.includes(sort) ? sort : "new";
  const myTasks = sortLists(subject ? tasks.filter(({ task }) => task.subject === subject) : tasks, sortNow);
  const current = myTasks.filter((l) => !isArchived(l));
  const archived = myTasks.filter(isArchived);
  async function archive(l: MyTask, value: boolean) {
    setListError(null);
    try {
      await setMyTaskArchived(l.task.id, value);
      setTasks((ts) => ts.map((x) => (x.task.id === l.task.id ? { ...x, archived: value } : x)));
    } catch (e) {
      setListError(errText(e, "Could not change the list."));
    }
  }
  const listRow = (l: MyTask) => {
    const { task: t, answered, parts } = l;
    const pctDone = parts ? Math.round((answered / parts) * 100) : 0;
    const closed = isClosed(t.dueAt);
    return (
      <div className="assign" key={t.id}>
        <div className="assign-main">
          <div className="assign-head">
            <strong>{t.title}</strong>
            <span className="due">
              {KIND_LABEL[t.kind]}
              {t.dueAt ? ` · ${closed ? `closed ${dayTimeLabel(t.dueAt)}` : whenLabel(t.dueAt)}` : ""}
            </span>
          </div>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${pctDone}%` }} />
          </div>
          <span className="progress-text">
            {answered}/{parts} parts answered
            {t.subject ? ` · ${t.subject}` : ""}
            {t.groupName ? ` · ${t.groupName}` : ""}
          </span>
        </div>
        <button className="btn-primary btn-go" onClick={() => onOpenTask(t.id)}>
          {closed || answered === parts ? "Review" : answered === 0 ? "Start" : "Resume"}
        </button>
        <Kebab
          label={`More for ${t.title}`}
          items={
            isArchived(l)
              ? [{ label: "Restore", onClick: () => archive(l, false) }]
              : [
                  {
                    label: "Archive",
                    onClick: () => archive(l, true),
                    disabled: !closed,
                    hint: closed ? undefined : t.dueAt ? "Possible after the due date" : "This list has no due date",
                  },
                ]
          }
        />
      </div>
    );
  };

  const flags = identity.flags;
  const isStaff = identity.role === "teacher" || identity.role === "tenant_admin";
  const trader = isStaff || identity.role === "author";

  return (
    <div className="dash">
      <TopBar />

      <div className="dash-body">
        <section className="hero">
          <h1 className="hero-hi">
            {identity.displayName ? `Hi, ${identity.displayName}` : "Welcome"}
            {identity.role && <span className="role-badge">{identity.role}</span>}
          </h1>
        </section>

        {/* Everyone: live practice in class, public sets to search and practise. */}
        <section className="dash-sec">
          <button className="tool-card explore-entry" onClick={onJoinGroup}>
            <span className="tool-ico">👥</span>
            <span>
              Live practice
              <small>The whole class at once. No account, no marks.</small>
            </span>
          </button>
          <button className="tool-card explore-entry" onClick={onOpenExplore}>
            <span className="tool-ico">🔎</span>
            <span>
              Explore public sets
              <small>Search what others made and practise it</small>
            </span>
          </button>
          {trader && (
            <button className="tool-card explore-entry" onClick={onOpenMarket}>
              <span className="tool-ico">🛒</span>
              <span>
                Marketplace
                <small>Buy and sell exercise lists, for your classes</small>
              </span>
            </button>
          )}
        </section>

        {isStaff && flags.classroom && (
          <section className="dash-sec">
            <h2 className="sec-title">Teaching</h2>
            <div className="tools">
              <button className="tool-card" onClick={() => onOpenClass("/classes")}>
                <span className="tool-ico">🏫</span>
                <span>Classes</span>
              </button>
              <button className="tool-card" onClick={() => onOpenClass("/lists")}>
                <span className="tool-ico">📚</span>
                <span>Exercise lists</span>
              </button>
            </div>
          </section>
        )}

        {loaded.error && (
          <section className="dash-sec">
            <h2 className="sec-title">Exercise lists</h2>
            <p className="form-error">{loaded.error}</p>
          </section>
        )}

        {tasks.length > 0 && (
          <section className="dash-sec">
            <div className="sec-head">
              <h2 className="sec-title">Exercise lists</h2>
              <SortSelect value={sortNow} options={sorts} labels={SORT_LABEL} onChange={setSort} />
            </div>
            <SubjectSwitch subjects={subjects} value={subject} onChange={setSubject} />
            {listError && <p className="form-error">{listError}</p>}
            {current.map(listRow)}
            {current.length === 0 && <p className="sec-empty">Nothing here right now.</p>}
            {archived.length > 0 && (
              <details className="dash-archived">
                <summary>Archived ({archived.length})</summary>
                <p className="sec-empty">Lists you archived, and lists over two weeks past their due date.</p>
                {archived.map(listRow)}
              </details>
            )}
          </section>
        )}

      </div>
    </div>
  );
}
