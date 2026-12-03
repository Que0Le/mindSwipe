import { useCallback, useEffect, useRef, useState } from "react";
import { useEscape } from "./useEscape";

export interface KebabItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  /** Shown, but not yet possible; `hint` says why. */
  disabled?: boolean;
  hint?: string;
}

/** A ⋮ button with a small menu. Closes on a click outside or Escape. */
export default function Kebab({ label, items }: { label: string; items: KebabItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useEscape(close, open);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open]);
  return (
    <div className="cls-kebab" ref={ref}>
      <button className="cls-kebab-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        ⋮
      </button>
      {open && (
        <div className="cls-menu" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              className={it.danger ? "danger" : ""}
              disabled={it.disabled}
              title={it.hint}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
