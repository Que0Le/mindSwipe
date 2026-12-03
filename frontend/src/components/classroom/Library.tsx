import { useCallback, useEffect, useMemo, useState } from "react";
import type { QSet, Question } from "../../types";
import {
  addToSet,
  cloneSet,
  deleteSet,
  getGroupTasks,
  getLibrary,
  getSetQuestions,
  groupLabel,
  refreshClone,
  setFromQuestions,
} from "../../api";
import type { ClassCtx } from "./Classroom";
import QuestionView from "./QuestionView";
import AssignDialog from "./AssignDialog";
import { asTaskQuestion, keyLabel, relDay, toggled } from "./format";
import Dialog from "./Dialog";
import SubjectSwitch, { useSubject } from "./SubjectSwitch";
import SortSelect from "./SortSelect";
import { useStoredChoice } from "./useStored";

type Shelf = "all" | "templates" | "mine";

interface Props {
  ctx: ClassCtx;
  groupId: number | null;
}

/** Where a list went: one class, when (null: copied, not handed out yet). */
interface Use {
  groupId: number;
  startsAt: string | null;
}

/** Exercise lists: our templates and my lists, for all my classes at once.
 *  Each list shows which classes have it; preview exactly what students see,
 *  pick questions into a new list, copy, edit, hand out to several classes. */
// How the lists are ordered inside each section; kept on the device.
type LibSort = "title" | "changed" | "used" | "size";
const SORTS: readonly LibSort[] = ["title", "changed", "used", "size"];
const SORT_LABEL: Record<LibSort, string> = {
  title: "title",
  changed: "recently changed",
  used: "most handed out",
  size: "most questions",
};

export default function Library({ ctx, groupId }: Props) {
  const { groups, go, tenantId } = ctx;
  const [sets, setSets] = useState<QSet[] | null>(null);
  const [shelf, setShelf] = useState<Shelf>("all");
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set()); // lower case
  const [selected, setSelected] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showKeys, setShowKeys] = useState(false);
  const [basket, setBasket] = useState<{ id: number; label: string }[]>([]);
  const [used, setUsed] = useState<Map<number, Use[]>>(new Map());
  const [assign, setAssign] = useState<number | null>(null);
  const [addingTo, setAddingTo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const flash = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(null), 2600);
  };

  const reload = useCallback(async () => {
    try {
      setSets(await getLibrary());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the library.");
      setSets([]);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  // Which of my (active) classes have each list.
  const groupIds = groups.map((g) => g.id).join(",");
  const loadUse = useCallback(async () => {
    const ids = groupIds ? groupIds.split(",").map(Number) : [];
    const m = new Map<number, Use[]>();
    for (const t of ids.length ? await getGroupTasks(ids) : []) {
      if (!t.setId || t.archivedAt) continue;
      const list = m.get(t.setId) ?? [];
      if (!list.some((u) => u.groupId === t.groupId)) list.push({ groupId: t.groupId, startsAt: t.startsAt });
      m.set(t.setId, list);
    }
    setUsed(m);
  }, [groupIds]);
  useEffect(() => {
    loadUse().catch(() => setUsed(new Map()));
  }, [loadUse]);

  // A template counts as used through my copies of it.
  const usesOf = useCallback(
    (s: QSet): Use[] => {
      const out = [...(used.get(s.id) ?? [])];
      if (s.packId && sets) for (const c of sets) if (c.clonedFrom === s.id) out.push(...(used.get(c.id) ?? []));
      return out;
    },
    [used, sets]
  );
  const nameOf = (gid: number) => groups.find((g) => g.id === gid)?.name ?? "";

  const shelfSets = useMemo(
    () =>
      (sets ?? []).filter((s) => shelf === "all" || (shelf === "templates" ? s.packId != null : s.mine)),
    [sets, shelf]
  );
  // Subjects: mine in my classes (in my order), then any other a list on this
  // shelf has. Several: a switch.
  const subjects = useMemo(
    () => [...new Set([...groups.flatMap((g) => g.subjects), ...shelfSets.flatMap((s) => (s.subject ? [s.subject] : []))])],
    [groups, shelfSets]
  );
  const [subject, setSubject] = useSubject("lists", subjects);
  const onShelf = useMemo(() => (subject ? shelfSets.filter((s) => s.subject === subject) : shelfSets), [shelfSets, subject]);
  // The tags on this shelf, A to Z, each once whatever its case, with how many lists have it.
  const allTags = useMemo(() => {
    const m = new Map<string, { tag: string; n: number }>();
    for (const s of onShelf)
      for (const t of s.tags) {
        const k = t.toLowerCase();
        m.set(k, { tag: m.get(k)?.tag ?? t, n: (m.get(k)?.n ?? 0) + 1 });
      }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [onShelf]);
  // Picked tags narrow the lists: a list must have every one of them.
  const shown = useMemo(
    () =>
      tagFilter.size === 0
        ? onShelf
        : onShelf.filter((s) => {
            const has = new Set(s.tags.map((t) => t.toLowerCase()));
            return [...tagFilter].every((k) => has.has(k));
          }),
    [onShelf, tagFilter]
  );
  const toggleTag = (t: string) => setTagFilter((f) => toggled(f, t.toLowerCase()));

  // Group the list: templates by pack and folder, mine by subject (if I have
  // several) and folder.
  const bySubject = subjects.length > 1;
  /** Where a list belongs: its template pack, or my subject (if I have several) and topic. */
  const placeOf = useCallback(
    (s: QSet) =>
      s.packId
        ? `${s.packTitle ?? "Template"}${s.folder ? ` · ${s.folder}` : ""}`
        : [bySubject ? (s.subject ?? "No subject") : null, s.folder].filter(Boolean).join(" · ") || "No topic",
    [bySubject]
  );
  const [sort, setSort] = useStoredChoice<LibSort>("ms_lists_sort", SORTS, "title");
  const sections = useMemo(() => {
    const byTitle = (a: QSet, b: QSet) => a.title.localeCompare(b.title);
    const cmp = {
      title: byTitle,
      changed: (a: QSet, b: QSet) => b.updatedAt.localeCompare(a.updatedAt) || byTitle(a, b),
      used: (a: QSet, b: QSet) => usesOf(b).length - usesOf(a).length || byTitle(a, b),
      size: (a: QSet, b: QSet) => b.questionCount - a.questionCount || byTitle(a, b),
    }[sort];
    // By title: in sections. Any other order only means something across all
    // lists, so then one list, each saying where it belongs.
    if (sort !== "title") return [[`${SORT_LABEL[sort]} first`, [...shown].sort(cmp)]] as [string, QSet[]][];
    const m = new Map<string, QSet[]>();
    for (const s of shown) {
      const head = s.packId ? `${s.packTitle ?? "Template"} · ${s.folder ?? "Other"}` : `My library · ${placeOf(s)}`;
      m.set(head, [...(m.get(head) ?? []), s]);
    }
    for (const list of m.values()) list.sort(cmp);
    return [...m.entries()].sort(([a], [b]) => {
      const am = a.startsWith("My library") ? 0 : 1;
      const bm = b.startsWith("My library") ? 0 : 1;
      return am - bm || a.localeCompare(b);
    });
  }, [shown, sort, usesOf, placeOf]);

  const cur = sets?.find((s) => s.id === selected) ?? null;
  useEffect(() => {
    // the first list, also when a filter hides the one that was open
    if (shown.length && !shown.some((s) => s.id === selected)) setSelected(shown[0].id);
  }, [selected, shown]);
  useEffect(() => {
    if (!selected) return;
    let alive = true;
    setQuestions([]);
    getSetQuestions(selected)
      .then((q) => alive && setQuestions(q))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Could not load the list."));
    return () => {
      alive = false;
    };
  }, [selected]);

  const source = cur?.clonedFrom ? sets?.find((s) => s.id === cur.clonedFrom) : null;
  const updateAvailable = Boolean(cur && source && cur.clonedVersion != null && source.version > cur.clonedVersion);

  async function run(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  const clone = (s: QSet) =>
    run(async () => {
      const id = await cloneSet(s.id, tenantId);
      await reload();
      setSelected(id);
      setShelf((sh) => (sh === "templates" ? "all" : sh));
      flash("Copied to your library. Your changes stay yours.");
    });

  const takeUpdate = (s: QSet) =>
    run(async () => {
      if (!window.confirm("Take the new version of the template? Your changes to this copy are replaced. Lists already handed out don't change.")) return;
      await refreshClone(s.id);
      await reload();
      setQuestions(await getSetQuestions(s.id));
      flash("Updated to the new version.");
    });

  const remove = (s: QSet) =>
    run(async () => {
      if (!window.confirm(`Delete “${s.title}”? Lists already handed out keep working.`)) return;
      await deleteSet(s.id);
      setSelected(null);
      await reload();
      flash("List deleted.");
    });

  const saveBasket = () =>
    run(async () => {
      const title = window.prompt("Name of the new exercise list", "My new list");
      if (!title?.trim()) return;
      const id = await setFromQuestions(tenantId, title.trim(), basket.map((b) => b.id));
      setBasket([]);
      await reload();
      setShelf("all");
      setSelected(id);
      flash("List saved in your library.");
    });

  const addBasket = (setId: number) =>
    run(async () => {
      const target = sets?.find((s) => s.id === setId);
      const n = await addToSet(setId, basket.map((b) => b.id));
      setBasket([]);
      setAddingTo(false);
      await reload();
      setSelected(setId);
      setQuestions(await getSetQuestions(setId));
      flash(`${n} question${n === 1 ? "" : "s"} added to “${target?.title ?? "the list"}”.`);
    });

  const togglePick = (q: Question, no: number) => {
    if (!q.id || !cur) return;
    setBasket((b) =>
      b.some((x) => x.id === q.id) ? b.filter((x) => x.id !== q.id) : [...b, { id: q.id!, label: `${cur.title} · ${no}` }]
    );
  };

  if (sets === null) return <p className="sec-empty">Loading…</p>;

  return (
    <div className="cls-page cls-wide">
      <div className="cls-row">
        <div>
          <h1 className="cls-h1">Exercise lists</h1>
          <p className="cls-muted">Your lists and our templates, for all your classes.</p>
        </div>
        <button className="btn-primary btn-sm" onClick={() => go({ page: "set", setId: null, groupId })}>
          + New list
        </button>
      </div>

      <div className="cls-chips">
        {(
          [
            ["all", "All"],
            ["templates", "Templates"],
            ["mine", "My library"],
          ] as [Shelf, string][]
        ).map(([k, l]) => (
          <button key={k} className={`seg-chip ${shelf === k ? "on" : ""}`} onClick={() => setShelf(k)}>
            {l}
          </button>
        ))}
        <span className="cls-grow" />
        <SortSelect value={sort} options={SORTS} labels={SORT_LABEL} onChange={setSort} />
      </div>
      <SubjectSwitch subjects={subjects} value={subject} onChange={setSubject} />
      {allTags.length > 0 && (
        <div className="cls-tag-filter" role="group" aria-label="Filter by tag">
          <span className="cls-muted">Tags</span>
          {allTags.map(([k, { tag, n }]) => (
            <button
              key={k}
              className={`cls-tag-chip cls-tag-btn ${tagFilter.has(k) ? "on" : ""}`}
              aria-pressed={tagFilter.has(k)}
              onClick={() => toggleTag(tag)}
            >
              {tag} <small>{n}</small>
            </button>
          ))}
          {tagFilter.size > 0 && (
            <button className="link" onClick={() => setTagFilter(new Set())}>
              clear
            </button>
          )}
        </div>
      )}
      {error && <p className="form-error">{error}</p>}

      <div className="cls-split">
        <div className="cls-list">
          {sections.length === 0 && (
            <p className="sec-empty">{tagFilter.size ? "No list has all the picked tags." : "Nothing here yet."}</p>
          )}
          {sections.map(([head, list]) => (
            <div key={head}>
              <div className="cls-list-head">{head}</div>
              {list.map((s) => {
                const u = usesOf(s);
                return (
                  <button
                    key={s.id}
                    className={`cls-list-item ${s.id === selected ? "on" : ""}`}
                    onClick={() => setSelected(s.id)}
                  >
                    <span>
                      {s.title}
                      <small>
                        {s.questionCount} question{s.questionCount === 1 ? "" : "s"}
                        {sort !== "title" && ` · ${placeOf(s)}`}
                        {s.tags.length > 0 && ` · ${s.tags.join(", ")}`}
                      </small>
                    </span>
                    {u.length > 0 && (
                      <span className="cls-used" title={`Handed out to ${u.map((x) => nameOf(x.groupId)).join(", ")}`}>
                        {u.map((x) => nameOf(x.groupId)).join(" · ")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {cur && (
          <div className="cls-preview">
            <div className="cls-box">
              <div className="cls-row">
                <div>
                  <strong className="cls-set-title">{cur.title}</strong>
                  {cur.tags.length > 0 && (
                    <span className="cls-set-tags">
                      {cur.tags.map((t) => (
                        <button
                          className={`cls-tag-chip cls-tag-btn ${tagFilter.has(t.toLowerCase()) ? "on" : ""}`}
                          key={t}
                          title={tagFilter.has(t.toLowerCase()) ? "Stop filtering by this tag" : "Show only lists with this tag"}
                          onClick={() => toggleTag(t)}
                        >
                          {t}
                        </button>
                      ))}
                    </span>
                  )}
                  <div className="cls-muted">
                    {cur.packId ? `Template · ${cur.packTitle}` : source ? `Copy of a template` : "My library"}
                    {cur.folder ? ` · ${cur.folder}` : ""} · {questions.length} questions
                  </div>
                  <UsedIn uses={usesOf(cur)} ctx={ctx} />
                </div>
                <div className="cls-actions">
                  {cur.packId ? (
                    <button className="btn-ghost btn-sm" onClick={() => clone(cur)}>
                      Copy to my library
                    </button>
                  ) : (
                    <>
                      <button className="btn-ghost btn-sm" onClick={() => go({ page: "set", setId: cur.id, groupId })}>
                        Edit
                      </button>
                      <button className="btn-ghost btn-sm" onClick={() => remove(cur)}>
                        Delete
                      </button>
                    </>
                  )}
                  {groups.length > 0 && (
                    <button className="btn-primary btn-sm" onClick={() => setAssign(cur.id)}>
                      Hand out
                    </button>
                  )}
                </div>
              </div>
              {updateAvailable && cur.mine && (
                <div className="cls-notice">
                  The template has changed since you copied it.{" "}
                  <button className="link" onClick={() => takeUpdate(cur)}>
                    Take the new version
                  </button>{" "}
                  or keep yours.
                </div>
              )}
              {cur.description && <p className="cls-muted">{cur.description}</p>}
              <label className="cls-inline cls-muted">
                <input type="checkbox" checked={showKeys} onChange={(e) => setShowKeys(e.target.checked)} /> Show answers
              </label>
            </div>

            <p className="cls-muted">This is what students see. Tick questions to put them into a new list.</p>
            {questions.map((q, i) => {
              const tq = asTaskQuestion(q, i + 1);
              const keys: Record<number, string> = {};
              if (showKeys) q.parts.forEach((p, j) => (keys[tq.parts[j].id] = keyLabel(p, p.key) || "— missing"));
              const picked = basket.some((b) => b.id === q.id);
              return (
                <div className={`cls-box cls-q ${picked ? "cls-picked" : ""}`} key={q.id ?? i}>
                  <input
                    type="checkbox"
                    className="cls-pick"
                    checked={picked}
                    onChange={() => togglePick(q, i + 1)}
                    aria-label={`Pick question ${i + 1} for a new list`}
                    title="Pick for a new list"
                  />
                  <QuestionView question={tq} responses={{}} feedback={{}} keys={showKeys ? keys : undefined} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {basket.length > 0 && (
        <div className="cls-tray">
          <span>
            {basket.length} question{basket.length === 1 ? "" : "s"} picked
          </span>
          <span className="cls-actions">
            <button className="btn-ghost btn-sm" onClick={() => setBasket([])}>
              Clear
            </button>
            <button className="btn-ghost btn-sm" onClick={() => setAddingTo(true)} disabled={!sets?.some((s) => s.mine)}>
              Add to list …
            </button>
            <button className="btn-primary btn-sm" onClick={saveBasket}>
              Save as new list
            </button>
          </span>
        </div>
      )}

      {assign != null && (
        <AssignDialog
          ctx={ctx}
          sets={sets}
          setId={assign}
          groupId={null}
          initial={groupId != null ? [groupId] : undefined}
          onClose={() => setAssign(null)}
          onDone={(ids) => {
            setAssign(null);
            flash(`Handed out to ${ids.map(nameOf).join(", ")}.`);
            void loadUse();
          }}
        />
      )}
      {addingTo && (
        <AddToDialog
          lists={(sets ?? []).filter((s) => s.mine)}
          initial={cur?.mine ? cur.id : null}
          count={basket.length}
          onAdd={addBasket}
          onClose={() => setAddingTo(false)}
        />
      )}
      {toast && <div className="cls-toast">{toast}</div>}
    </div>
  );
}

/** "Handed out to 7A · 2026/27 2 days ago, 7B not yet", each a link to the class. */
function UsedIn({ uses, ctx }: { uses: Use[]; ctx: ClassCtx }) {
  if (uses.length === 0) return <div className="cls-muted cls-used-in">Not handed out yet.</div>;
  return (
    <div className="cls-muted cls-used-in">
      Handed out to{" "}
      {uses.map((u, i) => {
        const g = ctx.groups.find((x) => x.id === u.groupId);
        return (
          <span key={u.groupId}>
            {i > 0 && ", "}
            <button className="cls-link" onClick={() => ctx.go({ page: "group", groupId: u.groupId })}>
              {g ? groupLabel(g) : "a class"}
            </button>{" "}
            {u.startsAt ? relDay(u.startsAt) : "(not yet)"}
          </span>
        );
      })}
    </div>
  );
}

/** Which of my lists the picked questions go to (at the end). */
function AddToDialog(props: {
  lists: QSet[];
  initial: number | null;
  count: number;
  onAdd: (setId: number) => void;
  onClose: () => void;
}) {
  const ordered = [...props.lists].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [to, setTo] = useState<number | null>(props.initial ?? ordered[0]?.id ?? null);
  return (
    <Dialog title="Add to list" onClose={props.onClose}>
      <p className="cls-muted">
        {props.count} question{props.count === 1 ? "" : "s"} go to the end of the list, as copies you can edit.
      </p>
      <label className="fld">
        <span>List</span>
        <select value={to ?? ""} onChange={(e) => setTo(Number(e.target.value))} autoFocus>
          {ordered.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
              {s.folder ? ` · ${s.folder}` : ""} ({s.questionCount})
            </option>
          ))}
        </select>
      </label>
      <div className="author-actions">
        <button className="btn-primary" disabled={to == null} onClick={() => to != null && props.onAdd(to)}>
          Add
        </button>
        <button className="btn-ghost" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
