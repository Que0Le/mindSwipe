import { useLayoutEffect, useMemo, useRef } from "react";
import { texError } from "../../math";
import { inCodeBlock, looseRich, withoutCode } from "../../richSplit";

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  "aria-label"?: string;
  className?: string;
  /** Bigger to start with: the question text. */
  rows?: number;
}

/** A plain text field for text with maths: `$x$` or `\(x\)` inline, `$$x$$` or
 *  `\[x\]` as a block; and code: `` `x` `` inline, ``` fences as a block
 *  (docs/CARDS.md). It grows with its text; Ctrl+M wraps the selection in
 *  `$…$`, Tab inside a code block indents. Nothing renders here, the preview
 *  beside it does; this only says when some maths or code will not render. */
export default function MathField({ value, onChange, placeholder, className = "", rows = 1, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
    if (caret.current) {
      el.setSelectionRange(...caret.current);
      caret.current = null;
    }
  }, [value]);

  const problem = useMemo(
    () => (/[$\\`]/.test(value) ? looseRich(value) ?? texError(withoutCode(value)) : null),
    [value]
  );

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // inside a code block Tab indents; elsewhere it moves on as usual
      const el = e.currentTarget;
      const { selectionStart: a, selectionEnd: b } = el;
      if (a !== b || !inCodeBlock(value, a)) return;
      e.preventDefault();
      caret.current = [a + 4, a + 4];
      onChange(`${value.slice(0, a)}    ${value.slice(a)}`);
      return;
    }
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "m") return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b } = el;
    caret.current = a === b ? [a + 1, a + 1] : [a + 1, b + 1];
    onChange(`${value.slice(0, a)}$${value.slice(a, b)}$${value.slice(b)}`);
  }

  return (
    <span className={`cls-mfield ${className}`}>
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        placeholder={placeholder}
        aria-label={rest["aria-label"]}
        aria-invalid={problem ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {problem && <span className="cls-mfield-warn">{problem}</span>}
    </span>
  );
}
