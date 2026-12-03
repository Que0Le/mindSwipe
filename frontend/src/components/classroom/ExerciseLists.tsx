import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClassGroup, QSet, Task, TaskOverview, TaskQuestion } from "../../types";
import {
  deleteTask,
  getGroupTasks,
  getLibrary,
  getTaskAnswers,
  getTaskKeys,
  getTaskOverviews,
  removeTaskQuestion,
  setTaskArchived,
} from "../../api";
import { byPart } from "../../answerStats";
import type { ClassCtx } from "./Classroom";
import AssignDialog from "./AssignDialog";
import DueDialog from "./DueDialog";
import AnswersOverlay, { type Details, type Overlay } from "./AnswersOverlay";
import Kebab, { type KebabItem } from "./Kebab";
import SortSelect from "./SortSelect";
import { useStoredChoice } from "./useStored";
import QuestionResults from "./QuestionResults";
import SearchPick from "./SearchPick";
import { pathOf } from "./routes";
import { DAY, dayLabel, errText, KIND_LABEL, LIST_CHANNEL, pct, relDay, toggled, whenLabel } from "./format";

/** The Exercise lists tab: no names, safe to project. Lists by section, each
 *  expanding to its questions with the class's answers. */
/** How often the open page checks for new answers. */
const POLL_MS = 15_000;
/** A list stays under Current this long after its due date, or, without one,
 *  after it was given. */
const CURRENT_AFTER_DUE = 2 * DAY;
const CURRENT_AFTER_START = 7 * DAY;

type Section = "notyet" | "current" | "upcoming" | "past" | "archived";
// How the lists are ordered inside each section; kept on the device.
type ListSort = "new" | "due" | "title" | "average";
const SORTS: readonly ListSort[] = ["new", "due", "title", "average"];
const SORT_LABEL: Record<ListSort, string> = { new: "newest", due: "due date", title: "title", average: "average, lowest first" };

const SECTIONS: { id: Section; title: string; open: boolean }[] = [
  { id: "notyet", title: "Not handed out", open: true },
  { id: "current", title: "Current", open: true },
  { id: "upcoming", title: "Upcoming", open: true },
  { id: "past", title: "Past", open: false },
  { id: "archived", title: "Archived", open: false },
];

function sectionOf(t: Task, now: number): Section {
  if (t.archivedAt) return "archived";
  if (!t.startsAt) return "notyet";
  const start = Date.parse(t.startsAt);
  if (start > now) return "upcoming";
  if (t.dueAt) return Date.parse(t.dueAt) > now - CURRENT_AFTER_DUE ? "current" : "past";
  return start > now - CURRENT_AFTER_START ? "current" : "past";
}

export default function ExerciseLists(props: { ctx: ClassCtx; group: ClassGroup; presenting: boolean; subject: string | null }) {
  const { ctx, group, presenting, subject } = props;
  const [allTasks, setTasks] = useState<Task[] | null>(null);
  // the subject switch: only that subject's lists (null: all of mine)
  const tasks = useMemo(
    () => (subject && allTasks ? allTasks.filter((t) => t.subject === subject) : allTasks),
    [allTasks, subject]
  );
  const [overview, setOverview] = useState<Map<number, TaskOverview>>(new Map());
  const [library, setLibrary] = useState<QSet[]>([]);
  const [details, setDetails] = useState<Map<number, Details>>(new Map());
  const loaded = useRef(details);
  loaded.current = details;
  const lastOverview = useRef(overview);
  lastOverview.current = overview;
  const [open, setOpen] = useState<Set<number>>(new Set());
  // Right answers shown: every one, or per question as "taskId:questionId".
  const [all, setAll] = useState(false);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useStoredChoice<ListSort>("ms_class_sort", SORTS, "new");
  const [sections, setSections] = useState(() => new Set(SECTIONS.filter((s) => s.open).map((s) => s.id)));
  const [assign, setAssign] = useState<number | null>(null);
  const [dueOf, setDueOf] = useState<Task | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hideAnswers = () => {
    setAll(false);
    setShown(new Set());
  };
  // Starting to present hides every answer again.
  useEffect(() => {
    if (presenting) hideAnswers();
  }, [presenting]);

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

  // Live: while the page is visible, check the counts, and reload the answers
  // of a loaded list only when it got new ones.
  useEffect(() => {
    const tick = async () => {
      if (document.hidden) return;
      try {
        const o = await getTaskOverviews(group.id);
        const before = lastOverview.current;
        setOverview(o);
        for (const [id, v] of o) if (loaded.current.has(id) && before.get(id)?.answers !== v.answers) void loadDetails(id);
      } catch {
        // try again next time
      }
    };
    const id = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(id);
  }, [group.id, loadDetails]);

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

  // The lists by section, filtered; upcoming ones soonest first.
  const bySection = useMemo(() => {
    const m = new Map<Section, Task[]>(SECTIONS.map((s) => [s.id, []]));
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    const now = Date.now();
    for (const t of tasks ?? []) {
      const hay = `${t.title} ${KIND_LABEL[t.kind]}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) m.get(sectionOf(t, now))!.push(t);
    }
    // newest: handed out last first (upcoming: soonest first); due date: soonest
    // first, none last; title: A to Z; average: lowest first, none yet last
    const started = (t: Task) => t.startsAt ?? t.createdAt;
    const due = (t: Task) => (t.dueAt ? Date.parse(t.dueAt) : Infinity);
    const avg = (t: Task) => {
      const o = overview.get(t.id);
      return o && o.possible > 0 ? o.earned / o.possible : Infinity;
    };
    const newest = (a: Task, b: Task) => started(b).localeCompare(started(a));
    const cmp = {
      new: newest,
      due: (a: Task, b: Task) => due(a) - due(b) || newest(a, b),
      title: (a: Task, b: Task) => a.title.localeCompare(b.title) || newest(a, b),
      average: (a: Task, b: Task) => avg(a) - avg(b) || newest(a, b),
    }[sort];
    for (const [id, list] of m) {
      if (id === "upcoming" && sort === "new") list.sort((a, b) => (a.startsAt ?? "").localeCompare(b.startsAt ?? ""));
      else list.sort(cmp);
    }
    return m;
  }, [tasks, filter, sort, overview]);

  const toggle = (t: Task) => {
    const opening = !open.has(t.id);
    setOpen((s) => toggled(s, t.id));
    if (opening && !details.has(t.id)) void loadDetails(t.id);
    // collapsing a list hides its answers again
    if (!opening) setShown((s) => new Set([...s].filter((k) => !k.startsWith(`${t.id}:`))));
  };

  const show = (o: Overlay) => {
    if (!details.has(o.task.id)) void loadDetails(o.task.id);
    setOverlay(o);
  };

  async function run(what: string, f: () => Promise<void>) {
    try {
      await f();
    } catch (e) {
      setError(errText(e, `Could not ${what}.`));
    }
  }

  const archive = (t: Task, archived: boolean) =>
    void run(archived ? "archive the list" : "restore the list", async () => {
      await setTaskArchived(t.id, archived);
      await reload();
    });

  function remove(t: Task) {
    if (!window.confirm(`Delete “${t.title}” for good?${t.startsAt ? " All answers to it are deleted too." : ""}`)) return;
    void run("delete the list", async () => {
      await deleteTask(t.id);
      await reload();
    });
  }

  function removeQuestion(t: Task, q: TaskQuestion) {
    if (!window.confirm(`Remove question ${q.no} from “${t.title}”? Answers to it are deleted.`)) return;
    void run("remove the question", async () => {
      await removeTaskQuestion(t.id, q.no);
      changed(t.id);
    });
  }

  const menuOf = (t: Task): KebabItem[] => {
    const progress = { label: "View progress", onClick: () => show({ kind: "progress", task: t }) };
    const edit = {
      label: "Edit in new tab",
      onClick: () => window.open(pathOf({ page: "task", taskId: t.id, groupId: t.groupId, title: t.title }, ctx.nameOf), "_blank"),
    };
    if (!t.startsAt && !t.archivedAt)
      return [{ label: "Hand out …", onClick: () => setDueOf(t) }, edit, { label: "Delete …", onClick: () => remove(t), danger: true }];
    return t.archivedAt
      ? [
          { label: "Restore", onClick: () => archive(t, false) },
          progress,
          { label: "Delete for good …", onClick: () => remove(t), danger: true },
        ]
      : [
          edit,
          progress,
          ...(t.dueAt && !group.archivedAt
            ? [{ label: Date.parse(t.dueAt) <= Date.now() ? "Reopen: new due date …" : "Change due date …", onClick: () => setDueOf(t) }]
            : []),
          { label: "Archive", onClick: () => archive(t, true) },
        ];
  };

  const filtering = filter.trim() !== "";

  return (
    <>
      {!group.archivedAt && <div className="cls-search">
        <SearchPick
          items={searchable}
          label="Hand out a list: search the library …"
          text={(s) => s.title}
          extra={(s) => `${s.folder ?? ""} ${s.packTitle ?? ""}`}
          sub={(s) =>
            `${s.mine ? "my list" : `template${s.packTitle ? `, ${s.packTitle}` : ""}`} · ${s.questionCount} question${s.questionCount === 1 ? "" : "s"}`
          }
          keyOf={(s) => s.id}
          empty="No list matches."
          onAdd={(s) => setAssign(s.id)}
        />
      </div>}
      <div className="cls-bar">
        <input
          className="cls-filter"
          value={filter}
          placeholder="Filter this class's lists"
          aria-label="Filter this class's lists"
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          className={`btn-ghost btn-sm ${all ? "cls-on" : ""}`}
          aria-pressed={all}
          onClick={() => (all ? hideAnswers() : setAll(true))}
        >
          {all ? "Hide all answers" : "Show all answers"}
        </button>
        <span className="cls-grow" />
        <SortSelect value={sort} options={SORTS} labels={SORT_LABEL} onChange={setSort} />
        <span className="cls-live" title="New answers show up by themselves while this page is open">
          <i /> live
        </span>
      </div>
      {error && <p className="form-error">{error}</p>}
      {tasks === null && <p className="sec-empty">Loading…</p>}
      {tasks?.length === 0 && <p className="cls-muted">No exercise lists yet. Search your library above and hand one out.</p>}
      {!!tasks?.length &&
        SECTIONS.map(({ id, title }) => {
          const list = bySection.get(id)!;
          if (list.length === 0 && (filtering || id !== "current")) return null;
          const isOpen = filtering || sections.has(id);
          return (
            <section key={id} className="cls-sec">
              <button className="cls-sec-head" aria-expanded={isOpen} onClick={() => setSections((s) => toggled(s, id))}>
                {isOpen ? "▾" : "▸"} {title} <span className="cls-sec-n">({list.length})</span>
              </button>
              {isOpen && list.length === 0 && <p className="cls-muted cls-sec-empty">Nothing open right now.</p>}
              {isOpen &&
                list.map((t) => (
                  <ListRow
                    key={t.id}
                    task={t}
                    origin={originOf(t, sets)}
                    overview={overview.get(t.id)}
                    open={open.has(t.id)}
                    details={details.get(t.id)}
                    menu={menuOf(t)}
                    onToggle={() => toggle(t)}
                    isShown={(q) => all || shown.has(`${t.id}:${q.id}`)}
                    onToggleAnswer={(q) => setShown((s) => toggled(s, `${t.id}:${q.id}`))}
                    onWho={(q) => show({ kind: "who", task: t, question: q })}
                    onRemoveQuestion={(q) => removeQuestion(t, q)}
                  />
                ))}
            </section>
          );
        })}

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
      {dueOf && (
        <DueDialog
          task={dueOf}
          onClose={() => setDueOf(null)}
          onDone={() => {
            setDueOf(null);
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
  const s = t.setId != null ? sets.get(t.setId) : undefined;
  const template = s?.clonedFrom != null ? sets.get(s.clonedFrom) : undefined;
  if (!s) return t.setId == null ? "library list deleted" : "";
  if (s.packId) return `from template ${s.title}`;
  return template ? `from template ${template.title}` : `from my list ${s.title}`;
}

/** The status column: "due today 18:00", "open", "closed", "starts Mon 7 Dec". */
function statusOf(t: Task): { text: string; tone: string; sub: string } {
  const now = Date.now();
  if (t.archivedAt) return { text: "archived", tone: "cls-st-muted", sub: dayLabel(t.archivedAt) };
  if (!t.startsAt) return { text: "not handed out", tone: "cls-st-muted", sub: "students don't see it" };
  if (Date.parse(t.startsAt) > now)
    return { text: `starts ${dayLabel(t.startsAt)}`, tone: "cls-st-muted", sub: t.dueAt ? `due ${dayLabel(t.dueAt)}` : "" };
  if (t.dueAt && Date.parse(t.dueAt) <= now) return { text: "closed", tone: "cls-st-muted", sub: `was due ${dayLabel(t.dueAt)}` };
  const given = `given ${relDay(t.startsAt)}`;
  if (!t.dueAt) return { text: "open", tone: "cls-st-open", sub: given };
  const today = new Date(t.dueAt).toDateString() === new Date().toDateString();
  return { text: whenLabel(t.dueAt), tone: today ? "cls-st-today" : "cls-st-open", sub: given };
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
  menu: KebabItem[];
  onToggle: () => void;
  onWho: (q: TaskQuestion) => void;
  onRemoveQuestion: (q: TaskQuestion) => void;
  isShown: (q: TaskQuestion) => boolean;
  onToggleAnswer: (q: TaskQuestion) => void;
}) {
  const { task: t, overview: o, open } = props;
  const avg = o ? pct(o.earned, o.possible) : null;
  const status = statusOf(t);
  const students = o?.students ?? 0;
  const done = o?.finished ?? 0;
  const n = t.questions.length;
  return (
    <div className={`cls-xlist ${t.archivedAt ? "cls-archived" : ""}`}>
      <div className="cls-xlist-head">
        <button className="cls-expand" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={props.onToggle}>
          {open ? "▾" : "▸"}
        </button>
        <button className="cls-xlist-title" onClick={props.onToggle}>
          <span className="cls-xlist-name">
            <strong>{t.title}</strong>
            <span className={`cls-tag cls-k-${t.kind}`}>{KIND_LABEL[t.kind]}</span>
            {t.modified && (
              <span className="cls-tag" title="Changed for this class after it was handed out">
                edited
              </span>
            )}
          </span>
          <span className="cls-muted">
            {[props.origin, `${n} question${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
          </span>
        </button>
        {t.startsAt ? (
          <div className="cls-xlist-col" title={`${done} of ${students} students answered every question`}>
            <span>
              {done} / {students} done
            </span>
            <span className="cls-done-bar">
              <b style={{ width: `${students ? Math.round((done / students) * 100) : 0}%` }} />
            </span>
          </div>
        ) : (
          <div className="cls-xlist-col" />
        )}
        <div className="cls-xlist-col">
          <span className={status.tone}>{status.text}</span>
          <small>{status.sub}</small>
        </div>
        <div className="cls-xlist-col cls-xlist-avg">
          <span>{avg == null ? "–" : `${avg}%`}</span>
          <small>average</small>
        </div>
        <Kebab label={`Actions for ${t.title}`} items={props.menu} />
      </div>
      {open &&
        (props.details ? (
          <ListQuestions
            task={t}
            details={props.details}
            students={students}
            isShown={props.isShown}
            onToggleAnswer={props.onToggleAnswer}
            onWho={props.onWho}
            onRemove={props.onRemoveQuestion}
          />
        ) : (
          <p className="cls-muted cls-pad">Loading…</p>
        ))}
    </div>
  );
}

function ListQuestions({
  task,
  details,
  students,
  isShown,
  onToggleAnswer,
  onWho,
  onRemove,
}: {
  task: Task;
  details: Details;
  students: number;
  isShown: (q: TaskQuestion) => boolean;
  onToggleAnswer: (q: TaskQuestion) => void;
  onWho: (q: TaskQuestion) => void;
  onRemove: (q: TaskQuestion) => void;
}) {
  const answers = useMemo(() => byPart(details.answers), [details.answers]);
  return (
    <div className="cls-qlist">
      {task.questions.map((q) => (
        <QuestionResults
          key={q.id}
          question={q}
          answers={answers}
          keys={details.keys}
          students={students}
          shown={isShown(q)}
          onToggle={() => onToggleAnswer(q)}
          menu={
            <Kebab
              label={`Actions for question ${q.no}`}
              items={[
                { label: "Who answered what", onClick: () => onWho(q) },
                { label: "Remove from this list", onClick: () => onRemove(q), danger: true },
              ]}
            />
          }
        />
      ))}
    </div>
  );
}
