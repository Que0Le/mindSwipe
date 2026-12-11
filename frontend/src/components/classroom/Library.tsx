import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { QSet, Question, Task } from "../../types";
import { addToSet, cloneSet, deleteSet, getGroupTasks, getLibrary, getSetQuestions, refreshClone, setFromQuestions } from "../../api";
import type { ClassResult } from "../../classResults";
import { readText, writeText } from "../../storage";
import type { ClassCtx } from "./Classroom";
import QuestionView from "./QuestionView";
import AssignDialog from "./AssignDialog";
import Kebab, { type KebabItem } from "./Kebab";
import { asTaskQuestion, errText, keyFeedback, pct, relDay } from "./format";
import Dialog from "./Dialog";
import LibraryTree, { useLibraryTree } from "./LibraryTree";
import SplitGutter from "./SplitGutter";
import { useClassResults } from "./useClassResults";

interface Props {
  ctx: ClassCtx;
  groupId: number | null;
}

/** Where a list went: one class, when (null: copied, not handed out yet). */
interface Use {
  groupId: number;
  startsAt: string | null;
}

const TREE_W_KEY = "ms_lists_tree_w";
const TREE_W = 300;

/** Exercise lists: a folder tree of my lists and our templates on the left
 *  (subject › folder › list), the open list on the right as students get it,
 *  its questions one under the other, with the answers and how my classes
 *  did on each question. Pick questions into a new list, copy, edit, hand out. */
export default function Library({ ctx, groupId }: Props) {
  const { groups, go, tenantId } = ctx;
  const [sets, setSets] = useState<QSet[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showKeys, setShowKeys] = useState(false);
  // Class results are only fetched while this is on.
  const [showStats, setShowStats] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [basket, setBasket] = useState<{ id: number; label: string }[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [assign, setAssign] = useState<number | null>(null);
  const [addingTo, setAddingTo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [treeW, setTreeW] = useState(() => Number(readText(TREE_W_KEY)) || TREE_W);

  const flash = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(null), 2600);
  };

  const reload = useCallback(async () => {
    try {
      setSets(await getLibrary());
    } catch (e) {
      setError(errText(e, "Could not load the library."));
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
  const timesUsed = useCallback((s: QSet) => usesOf(s).length, [usesOf]);
  const nameOf = (gid: number) => groups.find((g) => g.id === gid)?.name ?? "";

  const subjects = useMemo(() => [...new Set(groups.flatMap((g) => g.subjects))], [groups]);
  const tree = useLibraryTree(sets, subjects, timesUsed);

  const cur = sets?.find((s) => s.id === selected) ?? null;
  const { visible } = tree;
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
      .catch((e) => alive && setError(errText(e, "Could not load the list.")));
    return () => {
      alive = false;
    };
  }, [selected]);

  const { results, loading: statsLoading } = useClassResults(
    cur?.id ?? null,
    cur ? familyOf(cur) : [],
    cur?.questionCount ?? 0,
    tasks,
    nameOf,
    showStats
  );

  const source = cur?.clonedFrom ? sets?.find((s) => s.id === cur.clonedFrom) : null;
  const updateAvailable = Boolean(cur && source && cur.clonedVersion != null && source.version > cur.clonedVersion);

  async function run(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e, "Something went wrong."));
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
        <LibraryTree
          t={tree}
          selected={selected}
          onSelect={setSelected}
          classesOf={(s) => [...new Set(usesOf(s).map((u) => nameOf(u.groupId)))]}
        />

        <SplitGutter
          width={treeW}
          min={200}
          maxShare={0.6}
          reset={TREE_W}
          label="Resize the list column"
          onWidth={setTreeW}
          onCommit={(w) => writeText(TREE_W_KEY, String(w))}
        />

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
              {questions.length === 0 ? (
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
  const many = labels.length > 1;
  return (
    <div className="lib-stats">
      <div className="lib-stats-head">How your classes did</div>
      {rows.length === 0 && (loading ? "Loading…" : "Not handed out to any of your classes yet.")}
      {rows.map((r) => {
        const share = pct(r.earned, r.possible);
        const answers = Math.max(0, ...r.parts.map((p) => p?.n ?? 0));
        return (
          <div className="lib-stat" key={r.groupId} title={r.modified ? "Edited for this class after handing out: parts may differ" : undefined}>
            <span className="lib-stat-name">
              {r.name}
              {r.modified && " *"}
            </span>
            <span className="lib-bar">
              <i style={{ width: `${share ?? 0}%` }} />
            </span>
            <span className="lib-stat-pct">{share == null ? "—" : `${share} %`}</span>
            <span className="lib-stat-parts">
              {share == null
                ? "no answers yet"
                : [
                    many &&
                      labels
                        .map((l, i) => {
                          const p = r.parts[i];
                          return `${l} ${pct(p?.right ?? 0, p?.n ?? 0) ?? "–"}`;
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
