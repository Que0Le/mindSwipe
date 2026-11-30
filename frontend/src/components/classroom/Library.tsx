import { useCallback, useEffect, useMemo, useState } from "react";
import type { QSet, Question } from "../../types";
import {
  cloneSet,
  deleteSet,
  getGroupTasks,
  getLibrary,
  getSetQuestions,
  refreshClone,
  setFromQuestions,
} from "../../api";
import type { ClassCtx } from "./Classroom";
import QuestionView from "./QuestionView";
import AssignDialog from "./AssignDialog";
import { asTaskQuestion, keyLabel, relDay } from "./format";

type Shelf = "all" | "templates" | "mine";

interface Props {
  ctx: ClassCtx;
  groupId: number | null;
}

/** Browse our templates and my lists, preview exactly what students see,
 *  pick questions into a new list, copy, assign. */
export default function Library({ ctx, groupId }: Props) {
  const { groups, go, tenantId } = ctx;
  const [sets, setSets] = useState<QSet[] | null>(null);
  const [shelf, setShelf] = useState<Shelf>("all");
  const [selected, setSelected] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showKeys, setShowKeys] = useState(false);
  const [basket, setBasket] = useState<{ id: number; label: string }[]>([]);
  const [forGroup, setForGroup] = useState<number | null>(groupId ?? groups[0]?.id ?? null);
  const [used, setUsed] = useState<Map<number, string>>(new Map());
  const [assign, setAssign] = useState<number | null>(null);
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

  // "Already used with this group": the list itself, or a copy of a template.
  useEffect(() => {
    if (!forGroup) {
      setUsed(new Map());
      return;
    }
    getGroupTasks([forGroup])
      .then((tasks) => {
        const m = new Map<number, string>();
        for (const t of tasks) if (t.setId && !m.has(t.setId)) m.set(t.setId, t.startsAt);
        setUsed(m);
      })
      .catch(() => setUsed(new Map()));
  }, [forGroup]);

  const usedOn = useCallback(
    (s: QSet): string | null => {
      const own = used.get(s.id);
      if (own) return own;
      if (s.packId && sets) {
        for (const c of sets) if (c.clonedFrom === s.id && used.get(c.id)) return used.get(c.id)!;
      }
      return null;
    },
    [used, sets]
  );

  const shown = useMemo(
    () =>
      (sets ?? []).filter((s) => shelf === "all" || (shelf === "templates" ? s.packId != null : s.mine)),
    [sets, shelf]
  );

  // Group the list: templates by pack and folder, mine by folder.
  const sections = useMemo(() => {
    const m = new Map<string, QSet[]>();
    for (const s of shown) {
      const head = s.packId ? `${s.packTitle ?? "Template"} · ${s.folder ?? "Other"}` : `My library${s.folder ? ` · ${s.folder}` : ""}`;
      m.set(head, [...(m.get(head) ?? []), s]);
    }
    return [...m.entries()].sort(([a], [b]) => {
      const am = a.startsWith("My library") ? 0 : 1;
      const bm = b.startsWith("My library") ? 0 : 1;
      return am - bm || a.localeCompare(b);
    });
  }, [shown]);

  const cur = sets?.find((s) => s.id === selected) ?? null;
  useEffect(() => {
    if (!selected && shown.length) setSelected(shown[0].id);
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
          <h1 className="cls-h1">Library</h1>
          {groups.length > 0 && (
            <label className="cls-muted cls-inline">
              Previewing for{" "}
              <select value={forGroup ?? ""} onChange={(e) => setForGroup(Number(e.target.value) || null)}>
                <option value="">no group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button className="btn-primary btn-sm" onClick={() => go({ page: "set", setId: null, groupId: forGroup })}>
          + New list or import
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
      </div>
      {error && <p className="form-error">{error}</p>}

      <div className="cls-split">
        <div className="cls-list">
          {sections.length === 0 && <p className="sec-empty">Nothing here yet.</p>}
          {sections.map(([head, list]) => (
            <div key={head}>
              <div className="cls-list-head">{head}</div>
              {list.map((s) => {
                const u = usedOn(s);
                return (
                  <button
                    key={s.id}
                    className={`cls-list-item ${s.id === selected ? "on" : ""}`}
                    onClick={() => setSelected(s.id)}
                  >
                    <span>
                      {s.title}
                      <small>{s.questionCount} question{s.questionCount === 1 ? "" : "s"}</small>
                    </span>
                    {u && <span className="cls-tag warn">used</span>}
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
                  <div className="cls-muted">
                    {cur.packId ? `Template · ${cur.packTitle}` : source ? `Copy of a template` : "My library"}
                    {cur.folder ? ` · ${cur.folder}` : ""} · {questions.length} questions
                    {usedOn(cur) && forGroup
                      ? ` · used with ${groups.find((g) => g.id === forGroup)?.name} ${relDay(usedOn(cur)!)}`
                      : ""}
                  </div>
                </div>
                <div className="cls-actions">
                  {cur.packId ? (
                    <button className="btn-ghost btn-sm" onClick={() => clone(cur)}>
                      Copy to my library
                    </button>
                  ) : (
                    <>
                      <button className="btn-ghost btn-sm" onClick={() => go({ page: "set", setId: cur.id, groupId: forGroup })}>
                        Edit
                      </button>
                      <button className="btn-ghost btn-sm" onClick={() => remove(cur)}>
                        Delete
                      </button>
                    </>
                  )}
                  {groups.length > 0 && (
                    <button className="btn-primary btn-sm" onClick={() => setAssign(cur.id)}>
                      Assign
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

            <p className="cls-muted">This is what students see.</p>
            {questions.map((q, i) => {
              const tq = asTaskQuestion(q, i + 1);
              const keys: Record<number, string> = {};
              if (showKeys) q.parts.forEach((p, j) => (keys[tq.parts[j].id] = keyLabel(p, p.key) || "— missing"));
              const picked = basket.some((b) => b.id === q.id);
              return (
                <div className="cls-box cls-q" key={q.id ?? i}>
                  <button className={`btn-ghost btn-sm cls-pick ${picked ? "on" : ""}`} onClick={() => togglePick(q, i + 1)}>
                    {picked ? "✓ Picked" : "+ Pick"}
                  </button>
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
          groupId={forGroup}
          onClose={() => setAssign(null)}
          onDone={(gid) => {
            setAssign(null);
            go({ page: "group", groupId: gid });
          }}
        />
      )}
      {toast && <div className="cls-toast">{toast}</div>}
    </div>
  );
}
