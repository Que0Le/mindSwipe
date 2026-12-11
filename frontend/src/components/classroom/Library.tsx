import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PartFeedback, QSet, Question, Task, TaskQuestion } from "../../types";
import { addToSet, cloneSet, deleteSet, getGroupTasks, getLibrary, getSetQuestions, getTaskAnswers, refreshClone, setFromQuestions } from "../../api";
import { readJson, readText, writeJson, writeText } from "../../storage";
import type { ClassCtx } from "./Classroom";
import QuestionView from "./QuestionView";
import AssignDialog from "./AssignDialog";
import Kebab, { type KebabItem } from "./Kebab";
import { asTaskQuestion, relDay, toggled } from "./format";
import Dialog from "./Dialog";
import SortSelect from "./SortSelect";
import { useStoredChoice } from "./useStored";

interface Props {
  ctx: ClassCtx;
  groupId: number | null;
}

/** Where a list went: one class, when (null: copied, not handed out yet). */
interface Use {
  groupId: number;
  startsAt: string | null;
}

/** How one class did on one question of the open list. */
interface ClassResult {
  groupId: number;
  name: string;
  /** Edited for this class after handing out: parts may not line up. */
  modified: boolean;
  earned: number;
  possible: number;
  /** Per part: right answers of all answers. */
  parts: { right: number; n: number }[];
}

// How the lists are ordered inside each folder; kept on the device.
type LibSort = "title" | "changed" | "used" | "size";
const SORTS: readonly LibSort[] = ["title", "changed", "used", "size"];
const SORT_LABEL: Record<LibSort, string> = {
  title: "title",
  changed: "recently changed",
  used: "most handed out",
  size: "most questions",
};

const TREE_W_KEY = "ms_lists_tree_w";
const CLOSED_KEY = "ms_lists_closed";
const TREE_MIN = 200;
const TEMPLATES = "Templates";

/** A branch of the tree: a subject (or the templates), its folders, their lists. */
interface Branch {
  key: string;
  label: string;
  folders: { key: string; label: string; sets: QSet[] }[];
}

/** Exercise lists: a folder tree of my lists and our templates on the left
 *  (subject › folder › list), the open list on the right as students get it,
 *  one card at a time or all in a row, with the answers and how my classes
 *  did on each question. Pick questions into a new list, copy, edit, hand out. */
export default function Library({ ctx, groupId }: Props) {
  const { groups, go, tenantId } = ctx;
  const [sets, setSets] = useState<QSet[] | null>(null);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set()); // lower case
  const [showTags, setShowTags] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showKeys, setShowKeys] = useState(false);
  // Class results are only fetched while this is on.
  const [showStats, setShowStats] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [basket, setBasket] = useState<{ id: number; label: string }[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [results, setResults] = useState<ClassResult[][]>([]);
  const [statsLoading, setStatsLoading] = useState(false);
  const [assign, setAssign] = useState<number | null>(null);
  const [addingTo, setAddingTo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<Set<string>>(() => new Set(readJson<string[]>(CLOSED_KEY, [TEMPLATES])));
  const [treeW, setTreeW] = useState(() => Number(readText(TREE_W_KEY)) || 300);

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

  // The tasks of my (active) classes: which classes have each list, and their results.
  const groupIds = groups.map((g) => g.id).join(",");
  const loadTasks = useCallback(async () => {
    const ids = groupIds ? groupIds.split(",").map(Number) : [];
    setTasks(ids.length ? await getGroupTasks(ids) : []);
  }, [groupIds]);
  useEffect(() => {
    loadTasks().catch(() => setTasks([]));
  }, [loadTasks]);

  const used = useMemo(() => {
    const m = new Map<number, Use[]>();
    for (const t of tasks) {
      if (!t.setId || t.archivedAt) continue;
      const list = m.get(t.setId) ?? [];
      if (!list.some((u) => u.groupId === t.groupId)) list.push({ groupId: t.groupId, startsAt: t.startsAt });
      m.set(t.setId, list);
    }
    return m;
  }, [tasks]);

  /** The list and, for a template, my copies of it: a template counts as used through them. */
  const familyOf = useCallback(
    (s: QSet): number[] => [s.id, ...(s.packId && sets ? sets.filter((c) => c.clonedFrom === s.id).map((c) => c.id) : [])],
    [sets]
  );
  const usesOf = useCallback((s: QSet): Use[] => familyOf(s).flatMap((id) => used.get(id) ?? []), [familyOf, used]);
  const nameOf = (gid: number) => groups.find((g) => g.id === gid)?.name ?? "";

  // Filter: every word of the search somewhere in title, folder, subject or
  // tags, and every picked tag.
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (sets ?? []).filter((s) => {
      const tags = s.tags.map((t) => t.toLowerCase());
      if (![...tagFilter].every((k) => tags.includes(k))) return false;
      const hay = [s.title, s.folder ?? "", s.subject ?? "", s.packTitle ?? "", ...s.tags].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [sets, query, tagFilter]);
  const filtering = query.trim() !== "" || tagFilter.size > 0;

  // Every tag, A to Z, each once whatever its case, with how many lists have it.
  const allTags = useMemo(() => {
    const m = new Map<string, { tag: string; n: number }>();
    for (const s of sets ?? [])
      for (const t of s.tags) {
        const k = t.toLowerCase();
        m.set(k, { tag: m.get(k)?.tag ?? t, n: (m.get(k)?.n ?? 0) + 1 });
      }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [sets]);
  const toggleTag = (t: string) => setTagFilter((f) => toggled(f, t.toLowerCase()));

  const [sort, setSort] = useStoredChoice<LibSort>("ms_lists_sort", SORTS, "title");
  // The tree: my subjects (in my classes' order, then A to Z, "No subject"
  // last), then the templates by pack; inside, folders A to Z.
  const tree = useMemo((): Branch[] => {
    const byTitle = (a: QSet, b: QSet) => a.title.localeCompare(b.title);
    const cmp = {
      title: byTitle,
      changed: (a: QSet, b: QSet) => b.updatedAt.localeCompare(a.updatedAt) || byTitle(a, b),
      used: (a: QSet, b: QSet) => usesOf(b).length - usesOf(a).length || byTitle(a, b),
      size: (a: QSet, b: QSet) => b.questionCount - a.questionCount || byTitle(a, b),
    }[sort];
    const branches = new Map<string, Map<string, QSet[]>>();
    for (const s of shown) {
      const b = s.packId ? TEMPLATES : (s.subject ?? "No subject");
      const f = s.packId ? [s.packTitle ?? "Template", s.folder].filter(Boolean).join(" · ") : (s.folder ?? "No folder");
      const folders = branches.get(b) ?? new Map<string, QSet[]>();
      folders.set(f, [...(folders.get(f) ?? []), s]);
      branches.set(b, folders);
    }
    const order = [...new Set(groups.flatMap((g) => g.subjects))];
    const rank = (b: string) => (b === TEMPLATES ? 3 : b === "No subject" ? 2 : order.includes(b) ? 0 : 1);
    const pos = (b: string) => (order.includes(b) ? order.indexOf(b) : 0);
    return [...branches.entries()]
      .sort(([a], [b]) => rank(a) - rank(b) || pos(a) - pos(b) || a.localeCompare(b))
      .map(([b, folders]) => ({
        key: b,
        label: b,
        folders: [...folders.entries()]
          .sort(([x], [y]) => (x === "No folder" ? 1 : y === "No folder" ? -1 : x.localeCompare(y)))
          .map(([f, list]) => ({ key: `${b}/${f}`, label: f, sets: [...list].sort(cmp) })),
      }));
  }, [shown, sort, usesOf, groups]);
  const visible = useMemo(() => tree.flatMap((b) => b.folders.flatMap((f) => f.sets)), [tree]);

  const toggleOpen = (key: string) =>
    setClosed((c) => {
      const next = toggled(c, key);
      writeJson(CLOSED_KEY, [...next]);
      return next;
    });
  // While filtering every branch is open: the matches must show.
  const isOpen = (key: string) => filtering || !closed.has(key);

  const cur = sets?.find((s) => s.id === selected) ?? null;
  useEffect(() => {
    // the first list, also when a filter hides the one that was open
    if (visible.length && !visible.some((s) => s.id === selected)) setSelected(visible[0].id);
  }, [selected, visible]);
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

  // How each class did, per question of the open list (by position: a
  // class's copy has its own question ids).
  useEffect(() => {
    setResults([]);
    setStatsLoading(false);
    if (!cur || !showStats) return;
    const family = new Set(familyOf(cur));
    const handed = tasks.filter((t) => t.setId != null && family.has(t.setId) && t.startsAt && !t.archivedAt);
    if (handed.length === 0) return;
    let alive = true;
    setStatsLoading(true);
    Promise.all(handed.map((t) => getTaskAnswers(t.id).then((a) => [t, a] as const)))
      .then((all) => {
        if (!alive) return;
        const perQ: ClassResult[][] = [];
        for (const [t, answers] of all) {
          const at = new Map<number, [number, number]>();
          t.questions.forEach((q, qi) => q.parts.forEach((p, pi) => at.set(p.id, [qi, pi])));
          for (const a of answers) {
            const pos = at.get(a.partId);
            if (!pos) continue;
            const [qi, pi] = pos;
            const row = (perQ[qi] ??= []);
            let r = row.find((x) => x.groupId === t.groupId);
            if (!r) {
              r = { groupId: t.groupId, name: t.groupName ?? nameOf(t.groupId), modified: t.modified, earned: 0, possible: 0, parts: [] };
              row.push(r);
            }
            r.modified ||= t.modified;
            r.earned += a.earned;
            r.possible += a.points;
            const part = (r.parts[pi] ??= { right: 0, n: 0 });
            part.n += 1;
            if (a.correct) part.right += 1;
          }
        }
        // every class the list went to, also those with no answers yet
        const classes = [...new Map(handed.map((t) => [t.groupId, t])).values()];
        const filled = Array.from({ length: Math.max(cur.questionCount, perQ.length) }, (_, qi) => {
          const row = perQ[qi] ?? [];
          return classes.map(
            (t) =>
              row.find((r) => r.groupId === t.groupId) ?? {
                groupId: t.groupId,
                name: t.groupName ?? nameOf(t.groupId),
                modified: t.modified,
                earned: 0,
                possible: 0,
                parts: [],
              }
          );
        });
        setResults(filled);
      })
      .catch(() => alive && setResults([]))
      .finally(() => alive && setStatsLoading(false));
    return () => {
      alive = false;
    };
    // nameOf only reads groups, which loadTasks already follows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.id, tasks, familyOf, showStats]);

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
      setSelecting(false);
      await reload();
      setSelected(id);
      flash("List saved in your library.");
    });

  const addBasket = (setId: number) =>
    run(async () => {
      const target = sets?.find((s) => s.id === setId);
      const n = await addToSet(setId, basket.map((b) => b.id));
      setBasket([]);
      setAddingTo(false);
      setSelecting(false);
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

  const n = questions.length;

  if (sets === null) return <p className="sec-empty">Loading…</p>;

  const points = questions.reduce((s, q) => s + q.parts.reduce((t, p) => t + p.points, 0), 0);
  const menu: KebabItem[] = cur?.mine ? [{ label: "Delete list", danger: true, onClick: () => remove(cur) }] : [];

  const card = (q: Question, i: number) => {
    const tq = asTaskQuestion(q, i + 1);
    const picked = basket.some((b) => b.id === q.id);
    return (
      <article className={`lib-card ${picked ? "picked" : ""}`} key={q.id ?? i}>
        {selecting && (
          <label className="lib-pick">
            <input type="checkbox" checked={picked} onChange={() => togglePick(q, i + 1)} /> Pick
          </label>
        )}
        <QuestionView question={tq} responses={{}} feedback={showKeys ? keyFeedback(q, tq) : {}} teacher={showKeys} />
        {showStats && <ClassStats rows={results[i] ?? []} loading={statsLoading} labels={tq.parts.map((p) => p.label)} />}
      </article>
    );
  };

  return (
    <div className="cls-page lib-page">
      <div className="cls-row">
        <h1 className="cls-h1">Exercise lists</h1>
        <button className="btn-primary btn-sm" onClick={() => go({ page: "set", setId: null, groupId })}>
          + New list
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}

      <div className="lib-split" style={{ ["--lib-tree-w" as string]: `${treeW}px` }}>
        {/* the folder tree */}
        <nav className="lib-tree" aria-label="Exercise lists">
          <div className="lib-tools">
            <input
              className="lib-search"
              type="search"
              value={query}
              placeholder="Search lists, tags …"
              aria-label="Search lists"
              onChange={(e) => setQuery(e.target.value)}
            />
            {allTags.length > 0 && (
              <button
                className={`btn-ghost btn-sm ${showTags || tagFilter.size ? "on" : ""}`}
                aria-pressed={showTags}
                onClick={() => setShowTags((v) => !v)}
                title="Filter by tag"
              >
                Tags{tagFilter.size ? ` (${tagFilter.size})` : ""}
              </button>
            )}
          </div>
          {(showTags || tagFilter.size > 0) && (
            <div className="lib-tags" role="group" aria-label="Filter by tag">
              {allTags.map(([k, { tag, n: c }]) => (
                <button key={k} className={`cls-tag-chip cls-tag-btn ${tagFilter.has(k) ? "on" : ""}`} aria-pressed={tagFilter.has(k)} onClick={() => toggleTag(tag)}>
                  {tag} <small>{c}</small>
                </button>
              ))}
              {tagFilter.size > 0 && (
                <button className="link" onClick={() => setTagFilter(new Set())}>
                  clear
                </button>
              )}
            </div>
          )}
          <SortSelect value={sort} options={SORTS} labels={SORT_LABEL} onChange={setSort} />

          <div className="lib-branches">
            {tree.length === 0 && <p className="sec-empty">{filtering ? "No list matches." : "No lists yet."}</p>}
            {tree.map((b) => (
              <div key={b.key} className="lib-branch">
                <Fold open={isOpen(b.key)} onToggle={() => toggleOpen(b.key)} label={b.label} count={b.folders.reduce((c, f) => c + f.sets.length, 0)} top />
                {isOpen(b.key) &&
                  b.folders.map((f) => (
                    <div key={f.key} className="lib-folder">
                      <Fold open={isOpen(f.key)} onToggle={() => toggleOpen(f.key)} label={f.label} count={f.sets.length} />
                      {isOpen(f.key) && (
                        <div className="lib-items">
                          {f.sets.map((s) => {
                            const u = usesOf(s);
                            return (
                              <button key={s.id} className={`lib-item ${s.id === selected ? "on" : ""}`} aria-current={s.id === selected} onClick={() => setSelected(s.id)}>
                                <span className="lib-item-title">{s.title}</span>
                                <span className="lib-item-meta">
                                  {s.questionCount} question{s.questionCount === 1 ? "" : "s"}
                                  {s.tags.length > 0 && ` · ${s.tags.join(", ")}`}
                                  {u.length > 0 && ` · ${[...new Set(u.map((x) => nameOf(x.groupId)))].join(", ")}`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </nav>

        <Gutter width={treeW} onWidth={setTreeW} />

        {/* the open list */}
        {cur ? (
          <section className="lib-viewer" aria-label={cur.title}>
            <div className="lib-head">
              <p>
                <b>{cur.title}</b>
                {" · "}
                {cur.packId
                  ? `Template · ${[cur.packTitle, cur.folder].filter(Boolean).join(" › ")}`
                  : [cur.subject ?? "No subject", cur.folder].filter(Boolean).join(" › ")}
                {source && " · copy of a template"}
                {" · "}
                {questions.length} question{questions.length === 1 ? "" : "s"}, {points} point{points === 1 ? "" : "s"}
                {cur.tags.length > 0 && ` · tags ${cur.tags.join(", ")}`}
                {" · "}
                <HandedOut uses={usesOf(cur)} ctx={ctx} />
                {cur.description && ` · your note: ${cur.description}`}
              </p>
              {updateAvailable && cur.mine && (
                <p className="cls-notice">
                  The template has changed since you copied it.{" "}
                  <button className="link" onClick={() => takeUpdate(cur)}>
                    Take the new version
                  </button>{" "}
                  or keep yours.
                </p>
              )}
            </div>

            <div className="lib-toolbar">
              <label className="lib-switch">
                <input type="checkbox" checked={showKeys} onChange={(e) => setShowKeys(e.target.checked)} />
                <span aria-hidden="true" />
                Show answers
              </label>
              <label className="lib-switch">
                <input type="checkbox" checked={showStats} onChange={(e) => setShowStats(e.target.checked)} />
                <span aria-hidden="true" />
                Show class results
              </label>
              <button className={`btn-ghost btn-sm ${selecting ? "on" : ""}`} aria-pressed={selecting} onClick={() => setSelecting((v) => !v)}>
                {selecting ? "Done picking" : "Pick questions"}
              </button>
              <span className="cls-grow" />
              {cur.packId ? (
                <button className="btn-ghost btn-sm" onClick={() => clone(cur)}>
                  Copy to my library
                </button>
              ) : (
                <button className="btn-ghost btn-sm" onClick={() => go({ page: "set", setId: cur.id, groupId })}>
                  Edit
                </button>
              )}
              {groups.length > 0 && (
                <button className="btn-primary btn-sm" onClick={() => setAssign(cur.id)}>
                  Hand out
                </button>
              )}
              {menu.length > 0 && <Kebab label="More" items={menu} />}
            </div>

            <div className="lib-stage">
              {n === 0 ? (
                <p className="sec-empty">This list has no questions yet.</p>
              ) : (
                <div className="lib-col">{questions.map(card)}</div>
              )}
            </div>
          </section>
        ) : (
          <section className="lib-viewer lib-empty">
            <p className="cls-muted">Pick a list on the left to see it here.</p>
          </section>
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
            void loadTasks();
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

/** The key as answers a student got right: choices ticked, fields filled. */
function keyFeedback(q: Question, tq: TaskQuestion): Record<number, PartFeedback> {
  const out: Record<number, PartFeedback> = {};
  q.parts.forEach((p, i) => {
    const accepted = (p.key.accepted ?? []).filter((a) => a.trim());
    out[tq.parts[i].id] = {
      partId: tq.parts[i].id,
      response:
        p.answerType === "number" ? { value: p.key.value ?? "" } : p.answerType === "text" ? { value: accepted[0] ?? "" } : { choices: p.key.correct ?? [] },
      correct: true,
      earned: p.points,
      points: p.points,
      key: p.answerType === "number" ? (p.key.value ?? null) : p.answerType === "text" ? accepted : (p.key.correct ?? []),
      solution: p.solution || null,
      tolerance: p.answerType === "number" && p.key.tolerance?.trim() ? p.key.tolerance.trim() : undefined,
    };
  });
  return out;
}

/** A row of the tree that opens and closes: a subject or a folder. */
function Fold(props: { open: boolean; onToggle: () => void; label: string; count: number; top?: boolean }) {
  return (
    <button className={`lib-fold ${props.top ? "top" : ""}`} aria-expanded={props.open} onClick={props.onToggle}>
      <span className="lib-chev" aria-hidden="true">
        ▸
      </span>
      <span className="lib-fold-label">{props.label}</span>
      <span className="lib-count">{props.count}</span>
    </button>
  );
}

/** The line between tree and viewer: drag it to widen either; double-click resets. */
function Gutter({ width, onWidth }: { width: number; onWidth: (w: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const clamp = (w: number) => {
    const total = ref.current?.parentElement?.clientWidth ?? 1200;
    return Math.round(Math.max(TREE_MIN, Math.min(total * 0.6, w)));
  };
  const save = (w: number) => {
    onWidth(w);
    writeText(TREE_W_KEY, String(w));
  };
  return (
    <div
      ref={ref}
      className={`lib-gutter ${drag ? "drag" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the list column"
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={(e) => {
        e.preventDefault();
        const x0 = e.clientX;
        const w0 = width;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(true);
        const el = e.currentTarget;
        const move = (ev: PointerEvent) => onWidth(clamp(w0 + ev.clientX - x0));
        const up = (ev: PointerEvent) => {
          save(clamp(w0 + ev.clientX - x0));
          setDrag(false);
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
      }}
      onDoubleClick={() => save(300)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") save(clamp(width - 20));
        if (e.key === "ArrowRight") save(clamp(width + 20));
      }}
    >
      <i />
    </div>
  );
}

/** "handed out to 9C (2 days ago), 9B (not yet)", each a link to the class. */
function HandedOut({ uses, ctx }: { uses: Use[]; ctx: ClassCtx }) {
  if (uses.length === 0) return <>not handed out yet</>;
  const parts: ReactNode[] = [];
  uses.forEach((u, i) => {
    const g = ctx.groups.find((x) => x.id === u.groupId);
    if (i > 0) parts.push(i === uses.length - 1 ? " and " : ", ");
    parts.push(
      <span key={u.groupId}>
        <button className="cls-link" onClick={() => ctx.go({ page: "group", groupId: u.groupId })}>
          {g?.name ?? "a class"}
        </button>{" "}
        ({u.startsAt ? relDay(u.startsAt) : "not yet"})
      </span>
    );
  });
  return <>handed out to {parts}</>;
}

/** Under a card: how each class did on this question, overall and per part. */
function ClassStats({ rows, labels, loading }: { rows: ClassResult[]; labels: string[]; loading: boolean }) {
  if (rows.length === 0)
    return (
      <div className="lib-stats">
        <div className="lib-stats-head">How your classes did</div>
        {loading ? "Loading…" : "Not handed out to any of your classes yet."}
      </div>
    );
  const many = labels.length > 1;
  return (
    <div className="lib-stats">
      <div className="lib-stats-head">How your classes did</div>
      {rows.map((r) => {
        const pct = r.possible ? Math.round((100 * r.earned) / r.possible) : null;
        const answers = Math.max(0, ...r.parts.map((p) => p?.n ?? 0));
        return (
          <div className="lib-stat" key={r.groupId} title={r.modified ? "Edited for this class after handing out: parts may differ" : undefined}>
            <span className="lib-stat-name">
              {r.name}
              {r.modified && " *"}
            </span>
            <span className="lib-bar">
              <i style={{ width: `${pct ?? 0}%` }} />
            </span>
            <span className="lib-stat-pct">{pct == null ? "—" : `${pct} %`}</span>
            <span className="lib-stat-parts">
              {pct == null
                ? "no answers yet"
                : [
                    many &&
                      labels
                        .map((l, i) => {
                          const p = r.parts[i];
                          return `${l} ${p && p.n ? Math.round((100 * p.right) / p.n) : "–"}`;
                        })
                        .join(" · "),
                    `${answers} answer${answers === 1 ? "" : "s"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </span>
          </div>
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
