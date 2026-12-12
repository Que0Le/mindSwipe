import { useMemo, useState } from "react";
import type { QSet } from "../../types";
import { readJson, writeJson } from "../../storage";
import { plural, toggled } from "./format";
import SortSelect from "./SortSelect";
import { useStoredChoice } from "./useStored";

// How the lists are ordered inside each folder; kept on the device.
type LibSort = "title" | "changed" | "used" | "size";
const SORTS: readonly LibSort[] = ["title", "changed", "used", "size"];
const SORT_LABEL: Record<LibSort, string> = {
  title: "title",
  changed: "recently changed",
  used: "most handed out",
  size: "most questions",
};

const CLOSED_KEY = "ms_lists_closed";
const TEMPLATES = "Templates";
const NO_SUBJECT = "No subject";
const NO_FOLDER = "No folder";

/** A branch of the tree: a subject (or the templates), its folders, their lists. */
interface Branch {
  key: string;
  label: string;
  folders: { key: string; label: string; sets: QSet[] }[];
}

/** The tree's state (search, tags, sort, what is folded) and what it shows.
 *  `subjects`: my classes' subjects, in their order, go first. `timesUsed`
 *  orders by "most handed out". */
export function useLibraryTree(sets: QSet[] | null, subjects: string[], timesUsed: (s: QSet) => number) {
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set()); // lower case
  const [showTags, setShowTags] = useState(false);
  const [sort, setSort] = useStoredChoice<LibSort>("ms_lists_sort", SORTS, "title");
  const [closed, setClosed] = useState<Set<string>>(() => new Set(readJson<string[]>(CLOSED_KEY, [TEMPLATES])));

  // Filter: every word of the search somewhere in title, folder, subject,
  // pack or tags, and every picked tag.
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

  // My subjects (in my classes' order, then A to Z, "No subject" last), then
  // the templates by pack; inside, folders A to Z, "No folder" last.
  const subjectKey = subjects.join("\n");
  const tree = useMemo((): Branch[] => {
    const order = subjectKey ? subjectKey.split("\n") : [];
    const byTitle = (a: QSet, b: QSet) => a.title.localeCompare(b.title);
    const cmp = {
      title: byTitle,
      changed: (a: QSet, b: QSet) => b.updatedAt.localeCompare(a.updatedAt) || byTitle(a, b),
      used: (a: QSet, b: QSet) => timesUsed(b) - timesUsed(a) || byTitle(a, b),
      size: (a: QSet, b: QSet) => b.questionCount - a.questionCount || byTitle(a, b),
    }[sort];
    const branches = new Map<string, Map<string, QSet[]>>();
    for (const s of shown) {
      const b = s.packId ? TEMPLATES : (s.subject ?? NO_SUBJECT);
      const f = s.packId ? [s.packTitle ?? "Template", s.folder].filter(Boolean).join(" · ") : (s.folder ?? NO_FOLDER);
      const folders = branches.get(b) ?? new Map<string, QSet[]>();
      folders.set(f, [...(folders.get(f) ?? []), s]);
      branches.set(b, folders);
    }
    const rank = (b: string) => (b === TEMPLATES ? 3 : b === NO_SUBJECT ? 2 : order.includes(b) ? 0 : 1);
    const pos = (b: string) => (order.includes(b) ? order.indexOf(b) : 0);
    return [...branches.entries()]
      .sort(([a], [b]) => rank(a) - rank(b) || pos(a) - pos(b) || a.localeCompare(b))
      .map(([b, folders]) => ({
        key: b,
        label: b,
        folders: [...folders.entries()]
          .sort(([x], [y]) => (x === NO_FOLDER ? 1 : y === NO_FOLDER ? -1 : x.localeCompare(y)))
          .map(([f, list]) => ({ key: `${b}/${f}`, label: f, sets: [...list].sort(cmp) })),
      }));
  }, [shown, sort, timesUsed, subjectKey]);
  const visible = useMemo(() => tree.flatMap((b) => b.folders.flatMap((f) => f.sets)), [tree]);

  const toggleOpen = (key: string) =>
    setClosed((c) => {
      const next = toggled(c, key);
      writeJson(CLOSED_KEY, [...next]);
      return next;
    });
  // While filtering every branch is open: the matches must show.
  const isOpen = (key: string) => filtering || !closed.has(key);

  return {
    query, setQuery,
    tagFilter, setTagFilter, toggleTag: (t: string) => setTagFilter((f) => toggled(f, t.toLowerCase())),
    showTags, setShowTags,
    sort, setSort,
    allTags, tree, visible, filtering,
    isOpen, toggleOpen,
  };
}

export type LibraryTreeState = ReturnType<typeof useLibraryTree>;

/** The left column: search, tags, sort, then subject › folder › list. */
export default function LibraryTree(props: {
  t: LibraryTreeState;
  selected: number | null;
  onSelect: (id: number) => void;
  /** The classes a list went to, for the line under its title. */
  classesOf: (s: QSet) => string[];
}) {
  const { t, selected, onSelect, classesOf } = props;
  return (
    <nav className="lib-tree" aria-label="Exercise lists">
      <div className="lib-tools">
        <input
          className="lib-search"
          type="search"
          value={t.query}
          placeholder="Search lists, tags …"
          aria-label="Search lists"
          onChange={(e) => t.setQuery(e.target.value)}
        />
        {t.allTags.length > 0 && (
          <button
            className="btn-secondary btn-sm"
            aria-pressed={t.showTags}
            onClick={() => t.setShowTags((v) => !v)}
            title="Filter by tag"
          >
            Tags{t.tagFilter.size ? ` (${t.tagFilter.size})` : ""}
          </button>
        )}
      </div>
      {(t.showTags || t.tagFilter.size > 0) && (
        <div className="lib-tags" role="group" aria-label="Filter by tag">
          {t.allTags.map(([k, { tag, n }]) => (
            <button key={k} className={`cls-tag-chip cls-tag-btn ${t.tagFilter.has(k) ? "on" : ""}`} aria-pressed={t.tagFilter.has(k)} onClick={() => t.toggleTag(tag)}>
              {tag} <small>{n}</small>
            </button>
          ))}
          {t.tagFilter.size > 0 && (
            <button className="link" onClick={() => t.setTagFilter(new Set())}>
              clear
            </button>
          )}
        </div>
      )}
      <SortSelect value={t.sort} options={SORTS} labels={SORT_LABEL} onChange={t.setSort} />

      <div className="lib-branches">
        {t.tree.length === 0 && <p className="sec-empty">{t.filtering ? "No list matches." : "No lists yet."}</p>}
        {t.tree.map((b) => (
          <div key={b.key} className="lib-branch">
            <Fold open={t.isOpen(b.key)} onToggle={() => t.toggleOpen(b.key)} label={b.label} count={b.folders.reduce((c, f) => c + f.sets.length, 0)} top />
            {t.isOpen(b.key) &&
              b.folders.map((f) => (
                <div key={f.key} className="lib-folder">
                  <Fold open={t.isOpen(f.key)} onToggle={() => t.toggleOpen(f.key)} label={f.label} count={f.sets.length} />
                  {t.isOpen(f.key) && (
                    <div className="lib-items">
                      {f.sets.map((s) => {
                        const classes = classesOf(s);
                        return (
                          <button key={s.id} className={`lib-item ${s.id === selected ? "on" : ""}`} aria-current={s.id === selected} onClick={() => onSelect(s.id)}>
                            <span className="lib-item-title">{s.title}</span>
                            <span className="lib-item-meta">
                              {plural(s.questionCount, "question")}
                              {s.tags.length > 0 && ` · ${s.tags.join(", ")}`}
                              {classes.length > 0 && ` · ${classes.join(", ")}`}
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
  );
}

/** A row of the tree that opens and closes: a subject or a folder. */
function Fold(props: { open: boolean; onToggle: () => void; label: string; count: number; top?: boolean }) {
  return (
    <button className={`lib-fold ${props.top ? "top" : ""}`} aria-expanded={props.open} onClick={props.onToggle}>
      <span className="lib-chev" aria-hidden="true">
        ▸
      </span>
      {!props.top && <FolderIcon open={props.open} />}
      <span className="lib-fold-label">{props.label}</span>
      <span className="lib-count">{props.count}</span>
    </button>
  );
}

/** A folder, open or shut; drawn in the text's colour. */
function FolderIcon(props: { open: boolean }) {
  return (
    <svg className="lib-ficon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
      {props.open ? (
        <path d="M1.5 4.5v8h11l2-5.5H4.5l-2 5.5M1.5 4.5V3h4l1.5 1.5h5V7" />
      ) : (
        <path d="M1.5 3h4l1.5 1.5h7.5v8h-13z" />
      )}
    </svg>
  );
}
