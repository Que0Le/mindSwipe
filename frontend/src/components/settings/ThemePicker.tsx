import { THEMES, tokens, type Theme } from "../../theme";
import { setTheme, useTheme } from "../../themeStore";

/** The preset themes as small previews; picking one drops own colours. */
export default function ThemePicker({ large = false }: { large?: boolean }) {
  const choice = useTheme();
  return (
    <div className={`th-grid ${large ? "th-grid-large" : ""}`} role="radiogroup" aria-label="Theme">
      {THEMES.map((t) => {
        const on = t.id === choice.id && !choice.custom;
        return (
          <button
            key={t.id}
            role="radio"
            aria-checked={on}
            className={`th-card ${on ? "on" : ""} ${t.id === choice.id && choice.custom ? "based" : ""}`}
            onClick={() => setTheme({ id: t.id, custom: null })}
            title={t.name}
          >
            <ThemePreview theme={t} />
            <span className="th-name">{t.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A tiny page in the theme's colours: a card with text, a button, right and wrong. */
export function ThemePreview({ theme }: { theme: Theme }) {
  const k = tokens(theme);
  return (
    <span className="th-prev" style={{ background: k.bg, borderColor: k.border }} aria-hidden="true">
      <span className="th-prev-card" style={{ background: k.surface, borderColor: k.border }}>
        <span className="th-prev-line" style={{ background: k.text }} />
        <span className="th-prev-line short" style={{ background: k.muted }} />
        <span className="th-prev-row">
          <span className="th-prev-btn" style={{ background: k.accent, color: k["on-accent"] }}>
            Aa
          </span>
          <span className="th-prev-dot" style={{ background: k.good }} />
          <span className="th-prev-dot" style={{ background: k.bad }} />
          <span className="th-prev-dot" style={{ background: k.warn }} />
        </span>
      </span>
    </span>
  );
}
