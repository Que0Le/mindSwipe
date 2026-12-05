import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  Assignment,
  FeedSource,
  Identity,
  Playlist,
  ReviewSummary,
  Stats,
  TopicMastery,
} from "../types";
import {
  addTopicInterest,
  getAssignments,
  getPlaylists,
  getReviewSummary,
  getStats,
  getTopicInterests,
  getMyTasks,
  setMyTaskArchived,
  type MyTask,
  getTopicMastery,
  getTopics,
  removeTopicInterest,
} from "../api";
import { type Persona } from "../auth";
import TopBar from "./TopBar";
import { dayTimeLabel, isClosed, KIND_LABEL, whenLabel } from "./classroom/format";
import SubjectSwitch, { useSubject } from "./classroom/SubjectSwitch";
import Kebab from "./classroom/Kebab";
import SortSelect from "./classroom/SortSelect";
import { useStoredChoice } from "./classroom/useStored";

interface Props {
  identity: Identity;
  onStartSession: (source: FeedSource) => void;
  onSwitchPersona: (p: Persona) => void;
  onOpenTeach: () => void;
  onOpenAuthor: () => void;
  /** The classroom at a page: "/classes" or "/lists". */
  onOpenClass: (path: string) => void;
  onOpenTask: (id: number) => void;
  /** Public sets to search and practise. */
  onOpenExplore: () => void;
  onClassLogin: () => void;
}

function dueLabel(dueAt: string | null): string {
  if (!dueAt) return "";
  const days = Math.ceil((new Date(dueAt).getTime() - Date.now()) / 86_400_000);
  if (days < 0) return "overdue";
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  return `due in ${days} days`;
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

export default function Dashboard({
  identity,
  onStartSession,
  onSwitchPersona,
  onOpenTeach,
  onOpenAuthor,
  onOpenClass,
  onOpenTask,
  onOpenExplore,
  onClassLogin,
}: Props) {
  const isMember = identity.tenantId != null;

  const [stats, setStats] = useState<Stats>({ answered: 0, correct: 0, likes: 0, viewed: 0 });
  const [interests, setInterests] = useState<string[]>([]);
  const [mastery, setMastery] = useState<TopicMastery[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [tasks, setTasks] = useState<MyTask[]>([]);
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
      setListError(e instanceof Error ? e.message : "Could not change the list.");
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
        <button className="btn-go" onClick={() => onOpenTask(t.id)}>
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

  const [review, setReview] = useState<ReviewSummary | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ topic: string; count: number }[]>([]);

  const flags = identity.flags;
  const isStaff = identity.role === "teacher" || identity.role === "tenant_admin";
  // Authoring is open to the dedicated `author` role as well as staff.
  const canAuthor = identity.role === "author" || isStaff;

  const masteryMap = useMemo(() => {
    const m = new Map<string, TopicMastery>();
    for (const t of mastery) m.set(t.topic, t);
    return m;
  }, [mastery]);

  const reloadInterests = useCallback(async () => {
    setInterests(await getTopicInterests());
  }, []);

  useEffect(() => {
    if (isStaff) return; // the learner sections below are hidden for teachers
    getStats().then(setStats);
    getTopicMastery().then(setMastery);
    getReviewSummary().then(setReview);
    reloadInterests();
    if (isMember) {
      getPlaylists().then(setPlaylists);
      getAssignments().then(setAssignments);
    }
    if (isMember && identity.role === "student") getMyTasks().then(setTasks);
  }, [isMember, isStaff, reloadInterests, identity.role]);

  // Debounced topic search.
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const h = setTimeout(() => {
      getTopics(query).then((r) => setResults(r.slice(0, 8)));
    }, 180);
    return () => clearTimeout(h);
  }, [query]);

  async function follow(topic: string) {
    await addTopicInterest(topic);
    setQuery("");
    setResults([]);
    reloadInterests();
  }
  async function unfollow(topic: string) {
    await removeTopicInterest(topic);
    reloadInterests();
  }

  const accuracy = stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0;
  const randomSource: FeedSource =
    interests.length > 0 ? { type: "random", topics: interests } : { type: "all" };

  return (
    <div className="dash">
      <TopBar onSwitchPersona={onSwitchPersona} onClassLogin={onClassLogin} />

      <div className="dash-body">
        <section className="hero">
          <h1 className="hero-hi">
            {identity.displayName ? `Hi, ${identity.displayName}` : "Welcome"}
            {identity.role && <span className="role-badge">{identity.role}</span>}
          </h1>
          {/* The learner block; teachers start from the classroom instead. */}
          {!isStaff && (
            <>
              <div className="stat-row">
                <div className="stat">
                  <b>{stats.answered}</b>
                  <span>answered</span>
                </div>
                <div className="stat">
                  <b>{accuracy}%</b>
                  <span>correct</span>
                </div>
                <div className="stat">
                  <b>{stats.likes}</b>
                  <span>liked</span>
                </div>
                <div className="stat">
                  <b>{stats.viewed}</b>
                  <span>seen</span>
                </div>
              </div>
              {review && review.due > 0 && (
                <button className="start-hero" onClick={() => onStartSession({ type: "review" })}>
                  ↻ Due today: {review.due}
                </button>
              )}
              {review && review.due === 0 && review.nextOn && (
                <p className="sec-empty">
                  Nothing due today. Next review:{" "}
                  {new Date(`${review.nextOn}T00:00`).toLocaleDateString("en-GB", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}
                </p>
              )}
              <button className="start-hero" onClick={() => onStartSession(randomSource)}>
                ▶ Start {interests.length > 0 ? "from my topics" : "swiping"}
              </button>
            </>
          )}
        </section>

        {/* Everyone signed in: public sets to search and practise. */}
        <section className="dash-sec">
          <button className="tool-card explore-entry" onClick={onOpenExplore}>
            <span className="tool-ico">🔎</span>
            <span>
              Explore public sets
              <small>Search what others made and practise it</small>
            </span>
          </button>
        </section>

        {/* Public tier shows ads; paid/private tenants have the flag off. */}
        {flags.ads && (
          <aside className="ad">
            <span className="ad-tag">Sponsored</span>
            <div>
              <strong>Go ad-free with mindSwipe Pro</strong>
              <p>Unlock distraction-free study for your whole class.</p>
            </div>
          </aside>
        )}

        {/* Flag-gated tools: which appear depends on role + the tenant's plan. */}
        {((isStaff && flags.monitoring_dashboard) || (canAuthor && flags.authoring) || (isStaff && flags.classroom)) && (
          <section className="dash-sec">
            <h2 className="sec-title">Teaching tools</h2>
            <div className="tools">
              {isStaff && flags.classroom && (
                <>
                  <button className="tool-card" onClick={() => onOpenClass("/classes")}>
                    <span className="tool-ico">🏫</span>
                    <span>Classes</span>
                  </button>
                  <button className="tool-card" onClick={() => onOpenClass("/lists")}>
                    <span className="tool-ico">📚</span>
                    <span>Exercise lists</span>
                  </button>
                </>
              )}
              {isStaff && flags.monitoring_dashboard && (
                <button className="tool-card" onClick={onOpenTeach}>
                  <span className="tool-ico">📊</span>
                  <span>Class dashboard</span>
                </button>
              )}
              {canAuthor && flags.authoring && (
                <button className="tool-card" onClick={onOpenAuthor}>
                  <span className="tool-ico">✍️</span>
                  <span>Author a card</span>
                </button>
              )}
            </div>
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

        {/* Assignments and topics are for learners; teachers work in the classroom. */}
        {isMember && !isStaff && (
          <section className="dash-sec">
            <h2 className="sec-title">Assignments</h2>
            {assignments.length === 0 && <p className="sec-empty">Nothing assigned right now.</p>}
            {assignments.map((a) => {
              const pct = a.progress.total
                ? Math.round((a.progress.attempted / a.progress.total) * 100)
                : 0;
              return (
                <div className="assign" key={a.id}>
                  <div className="assign-main">
                    <div className="assign-head">
                      <strong>{a.title}</strong>
                      {a.dueAt && <span className={`due ${dueLabel(a.dueAt)}`}>{dueLabel(a.dueAt)}</span>}
                    </div>
                    {a.description && <p className="assign-desc">{a.description}</p>}
                    <div className="progress">
                      <div className="progress-bar" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="progress-text">
                      {a.progress.attempted}/{a.progress.total} done · {a.progress.correct} correct
                    </span>
                  </div>
                  <button
                    className="btn-go"
                    onClick={() => onStartSession({ type: "assignment", assignmentId: a.id, title: a.title })}
                  >
                    {a.progress.attempted > 0 ? "Resume" : "Do it"}
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {!isStaff && (
          <section className="dash-sec">
            <h2 className="sec-title">Topics</h2>
            <div className="topic-search">
              <input
                type="search"
                placeholder="Search topics to follow…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search topics"
              />
              {results.length > 0 && (
                <div className="search-results">
                  {results.map((r) => (
                    <button key={r.topic} className="search-row" onClick={() => follow(r.topic)}>
                      <span>{r.topic}</span>
                      <span className="search-count">{r.count} · follow +</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {interests.length === 0 ? (
              <p className="sec-empty">Follow a topic to build your own feed.</p>
            ) : (
              <div className="topic-chips">
                {interests.map((t) => {
                  const m = masteryMap.get(t);
                  return (
                    <div className="chip" key={t}>
                      <button className="chip-go" onClick={() => onStartSession({ type: "topic", topic: t })}>
                        ▶
                      </button>
                      <span className="chip-text">
                        {t}
                        {m && <small>{m.answered} done · {m.correct}✓</small>}
                      </span>
                      <button className="chip-x" aria-label={`Unfollow ${t}`} onClick={() => unfollow(t)}>
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {isMember && !isStaff && playlists.length > 0 && (
          <section className="dash-sec">
            <h2 className="sec-title">Playlists</h2>
            <div className="playlists">
              {playlists.map((p) => (
                <div className="playlist" key={p.id}>
                  <div className="playlist-main">
                    <strong>{p.title}</strong>
                    {p.description && <p>{p.description}</p>}
                    <span className="playlist-count">{p.count} cards</span>
                  </div>
                  <button
                    className="btn-go"
                    onClick={() => onStartSession({ type: "playlist", playlistId: p.id, title: p.title })}
                  >
                    ▶
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
