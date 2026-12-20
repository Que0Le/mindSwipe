import { useEffect, useMemo, useState } from "react";
import { highlightLines, loadGrammar, prismName } from "../codeHighlight";
import { plainLines, type Line } from "../codeLines";
import { CODE_SIZES, setExamLook, stepCodeSize, useCodeSize, useExamLook } from "../codePrefs";
import type { CodeBlock as Settings } from "../richSplit";

interface Props {
  code: string;
  settings: Settings;
  /** In a choice: no toolbar (no button inside a button), lines always wrap. */
  compact?: boolean;
}

/** The highlighted lines once the grammar is loaded; plain until then. */
function useHighlighted(code: string, lang: string, on: boolean): Line[] | null {
  const [state, setState] = useState<{ key: string; lines: Line[] } | null>(null);
  const key = `${lang}\n${code}`;
  useEffect(() => {
    if (!on || !prismName(lang)) return;
    let live = true;
    loadGrammar(lang)
      .then(async (g) => {
        if (!g || !live) return;
        const lines = await highlightLines(code, g);
        if (live) setState({ key, lines });
      })
      .catch(() => {}); // no colours: the code still shows, plain
    return () => {
      live = false;
    };
  }, [key, on]);
  return on && state?.key === key ? state.lines : null;
}

/** A fenced code block (docs/CARDS.md): rows with optional numbers and marks.
 *  Long lines scroll sideways or wrap; up and down the block grows and the
 *  card scrolls, so it never traps a swipe (a mouse may scroll inside).
 *  Colours follow the author's default unless the learner chose the exam
 *  look; the text size is the learner's. Both apply to all code on the page. */
export default function CodeBlock({ code, settings, compact = false }: Props) {
  const [wrapOn, setWrap] = useState(false);
  const examLook = useExamLook();
  const size = useCodeSize();
  const colourable = !settings.plain && prismName(settings.lang) !== null;
  const highlighted = useHighlighted(code, settings.lang, colourable && !examLook);
  const lines = useMemo(() => highlighted ?? plainLines(code), [highlighted, code]);
  const wrap = compact || wrapOn;
  const label = settings.title || settings.lang;
  const first = settings.start ?? 1;
  const marks = useMemo(() => new Set(settings.mark), [settings.mark]);
  const width = String(first + lines.length - 1).length;

  return (
    <span
      className={`cb ${wrap ? "cb-wrap" : ""} ${compact ? "cb-compact" : ""} ${highlighted ? "cb-hl" : ""}`}
      role="group"
      aria-label={label ? `Code: ${label}` : "Code"}
    >
      {!compact && (
        <span className="cb-bar">
          <span className="cb-title">{label}</span>
          {colourable && (
            <button
              type="button"
              className="cb-btn"
              aria-pressed={examLook}
              title="Plain code without colours, as in the exam (all code blocks)"
              onClick={() => setExamLook(!examLook)}
            >
              Exam look
            </button>
          )}
          <button
            type="button"
            className="cb-btn"
            aria-pressed={wrapOn}
            title="Wrap long lines instead of scrolling sideways"
            onClick={() => setWrap((w) => !w)}
          >
            Wrap
          </button>
          <button
            type="button"
            className="cb-btn cb-btn-size"
            aria-label="Smaller code text"
            title="Smaller code text (all code blocks)"
            disabled={size <= CODE_SIZES[0]}
            onClick={() => stepCodeSize(-1)}
          >
            −
          </button>
          <button
            type="button"
            className="cb-btn cb-btn-size"
            aria-label="Larger code text"
            title="Larger code text (all code blocks)"
            disabled={size >= CODE_SIZES[CODE_SIZES.length - 1]}
            onClick={() => stepCodeSize(1)}
          >
            +
          </button>
        </span>
      )}
      {/* focusable, so a keyboard can scroll it sideways */}
      <span className="cb-scroll" tabIndex={compact ? undefined : 0}>
        <code className="cb-lines" style={{ "--cb-n": `${width}ch`, fontSize: `${size}px` } as React.CSSProperties}>
          {lines.map((line, i) => (
            <span key={i} className={`cb-line ${marks.has(first + i) ? "cb-mark" : ""}`}>
              {settings.start !== null && (
                <span className="cb-n" aria-hidden="true">
                  {first + i}
                </span>
              )}
              <span className="cb-c">
                {line.map((p, j) =>
                  p.cls ? (
                    <span key={j} className={p.cls}>
                      {p.text}
                    </span>
                  ) : (
                    p.text
                  )
                )}
              </span>
            </span>
          ))}
        </code>
      </span>
    </span>
  );
}
