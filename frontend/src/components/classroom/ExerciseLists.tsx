import { useEffect, useMemo, useState } from "react";
import type { ClassGroup, Task, TaskQuestion } from "../../types";
import { deleteTask, removeTaskQuestion, setTaskArchived } from "../../api";
import { bySection, SECTIONS, SORT_LABEL, SORTS, type ListSort } from "../../listSections";
import { errText } from "../../errors";
import type { ClassCtx } from "./Classroom";
import AssignDialog from "./AssignDialog";
import DueDialog from "./DueDialog";
import AnswersOverlay, { type Overlay } from "./AnswersOverlay";
import { type KebabItem } from "./Kebab";
import SortSelect from "./SortSelect";
import { useStoredChoice } from "./useStored";
import SearchPick from "./SearchPick";
import ListRow, { originOf } from "./ListRow";
import { useGroupLists } from "./useGroupLists";
import { pathOf } from "./routes";
import { KIND_LABEL, plural, toggled } from "./format";
import { ask } from "../Ask";

/** The Exercise lists tab of a class: no names, safe to project. Lists by
 *  section, each expanding to its questions with the class's answers. */
export default function ExerciseLists(props: { ctx: ClassCtx; group: ClassGroup; presenting: boolean; subject: string | null }) {
  const { ctx, group, presenting, subject } = props;
  const [error, setError] = useState<string | null>(null);
  const { tasks: allTasks, overview, library, details, reload, ensureDetails, changed } = useGroupLists(group.id, setError);
  // the subject switch: only that subject's lists (null: all of mine)
  const tasks = useMemo(
    () => (subject && allTasks ? allTasks.filter((t) => t.subject === subject) : allTasks),
    [allTasks, subject]
  );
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

  const hideAnswers = () => {
    setAll(false);
    setShown(new Set());
  };
  // Starting to present hides every answer again.
  useEffect(() => {
    if (presenting) hideAnswers();
  }, [presenting]);

  const sets = useMemo(() => new Map(library.map((s) => [s.id, s])), [library]);
  const searchable = useMemo(
    () =>
      library
        .filter((s) => s.questionCount > 0)
        .sort((a, b) => Number(b.mine) - Number(a.mine) || a.title.localeCompare(b.title)),
    [library]
  );

  const sectioned = useMemo(
    () => bySection(tasks ?? [], filter, (t) => `${t.title} ${KIND_LABEL[t.kind]}`, sort, overview, Date.now()),
    [tasks, filter, sort, overview]
  );

  const toggle = (t: Task) => {
    const opening = !open.has(t.id);
    setOpen((s) => toggled(s, t.id));
    if (opening) ensureDetails(t.id);
    // collapsing a list hides its answers again
    if (!opening) setShown((s) => new Set([...s].filter((k) => !k.startsWith(`${t.id}:`))));
  };

  const show = (o: Overlay) => {
    ensureDetails(o.task.id);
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

  async function remove(t: Task) {
    const ok = await ask({
      title: `Delete “${t.title}”?`,
      message: `It is deleted for good.${t.startsAt ? " All answers to it are deleted too." : ""}`,
      confirm: "Delete",
      danger: true,
    });
    if (!ok) return;
    void run("delete the list", async () => {
      await deleteTask(t.id);
      await reload();
    });
  }

  async function removeQuestion(t: Task, q: TaskQuestion) {
    const ok = await ask({ title: `Remove question ${q.no} from “${t.title}”?`, message: "Answers to it are deleted.", confirm: "Remove", danger: true });
    if (!ok) return;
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
            `${s.mine ? "my list" : `template${s.packTitle ? `, ${s.packTitle}` : ""}`} · ${plural(s.questionCount, "question")}`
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
          className="btn-secondary btn-sm"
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
          const list = sectioned.get(id)!;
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
