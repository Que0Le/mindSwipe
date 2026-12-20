import { useMemo, useState, type ReactNode } from "react";

interface Props<T> {
  items: T[];
  /** Placeholder and accessible name, e.g. "Search existing lists …". */
  label: string;
  /** What is shown, and searched, for an item. */
  text: (item: T) => string;
  /** Extra words to match, such as a folder or pack. */
  extra?: (item: T) => string;
  /** The small grey line under an item. */
  sub?: (item: T) => ReactNode;
  keyOf: (item: T) => string | number;
  /** Shown when nothing matches. */
  empty: string;
  disabled?: boolean;
  /** The button's word. */
  action?: string;
  onAdd: (item: T) => void;
}

const MAX_HITS = 12;

/** A search box with a dropdown of matches and an Add button. Enter or Add
 *  takes the picked item, or the only match if there is just one. */
export default function SearchPick<T>({ items, label, text, extra, sub, keyOf, empty, disabled, action = "Add", onAdd }: Props<T>) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<T | null>(null);
  const [focus, setFocus] = useState(false);

  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return items
      .filter((it) => {
        const hay = `${text(it)} ${extra?.(it) ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, MAX_HITS);
  }, [q, items, text, extra]);
  const target = picked ?? (hits.length === 1 ? hits[0] : null);

  const add = () => {
    if (!target || disabled) return;
    onAdd(target);
    setQ("");
    setPicked(null);
  };

  return (
    <>
      <div className="cls-search-box">
        <input
          value={q}
          placeholder={label}
          aria-label={label}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onChange={(e) => {
            setQ(e.target.value);
            setPicked(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault(); // or the same press confirms the question onAdd may ask
            add();
          }}
        />
        {focus && !picked && q.trim() && (
          <div className="cls-search-hits" role="listbox">
            {hits.length === 0 && <div className="cls-muted">{empty}</div>}
            {hits.map((it) => (
              <button
                key={keyOf(it)}
                role="option"
                aria-selected={false}
                // keep the focus in the input so the list doesn't close first
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setPicked(it);
                  setQ(text(it));
                }}
              >
                <span>{text(it)}</span>
                {sub && <span className="cls-muted">{sub(it)}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="btn-secondary" disabled={disabled || !target} onClick={add}>
        {action}
      </button>
    </>
  );
}
