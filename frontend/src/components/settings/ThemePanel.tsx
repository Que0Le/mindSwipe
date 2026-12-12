import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { BASE_ROLES, baseFromPalette, checks, isLight, normHex, parsePalette, ROLE_LABEL, themeById, tokens, type BaseRole } from "../../theme";
import { setTheme, setThemePanel, themeOf, useTheme } from "../../themeStore";
import { useEscape } from "../classroom/useEscape";
import ThemePicker from "./ThemePicker";

/** A floating box over any page to pick a theme or set own colours, seen
 *  live on the page behind it. Dragged by its title; Escape closes it. */
export default function ThemePanel() {
  const choice = useTheme();
  const theme = themeOf(choice);
  const base = theme.base;
  const close = () => setThemePanel(false);
  useEscape(close);

  // where it sits: from the bottom right, moved by dragging the title
  const [pos, setPos] = useState({ right: 16, bottom: 16 });
  const drag = useRef<{ x: number; y: number; right: number; bottom: number } | null>(null);
  const onDown = (e: ReactPointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ...pos };
  };
  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const right = Math.min(window.innerWidth - 80, Math.max(0, d.right - (e.clientX - d.x)));
    const bottom = Math.min(window.innerHeight - 40, Math.max(0, d.bottom - (e.clientY - d.y)));
    setPos({ right, bottom });
  };
  const onUp = () => (drag.current = null);

  const setRole = (role: BaseRole, value: string) => {
    const hex = normHex(value);
    if (hex) setTheme({ id: choice.id, custom: { ...base, [role]: hex } });
  };

  // the frame: unset, it follows the cards; a colour here gives it its own
  const setFrame = (value: string | null) => {
    const { frame: _old, ...rest } = base;
    const hex = value === null ? null : normHex(value);
    // back to following, with nothing else changed: the preset again
    const preset = themeById(choice.id).base;
    const same = BASE_ROLES.every((r) => rest[r] === preset[r]) && !preset.frame;
    if (value === null) setTheme({ id: choice.id, custom: same ? null : rest });
    else if (hex) setTheme({ id: choice.id, custom: { ...rest, frame: hex } });
  };

  const all = tokens(theme);
  const failing = checks(all).filter((c) => !c.ok);

  return (
    <aside className="th-panel" style={{ right: pos.right, bottom: pos.bottom }} aria-label="Theme">
      <header className="th-panel-head" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <strong>Theme</strong>
        <span className="th-panel-name">{theme.name}</span>
        <button className="th-x" onClick={close} aria-label="Close">
          ×
        </button>
      </header>
      <div className="th-panel-body">
        <ThemePicker />

        <h3 className="th-h3">Own colours</h3>
        <div className="th-roles">
          {BASE_ROLES.map((role) => (
            <RoleField key={role} label={ROLE_LABEL[role]} value={base[role]} onChange={(v) => setRole(role, v)} />
          ))}
          <RoleField
            label="Frame"
            note="header, tabs, sidebar"
            value={base.frame ?? all.frame}
            following={!base.frame}
            onChange={setFrame}
            onFollow={() => setFrame(null)}
          />
        </div>
        <p className={`th-checks ${failing.length ? "bad" : ""}`}>
          {failing.length === 0
            ? "✓ Easy to read: all contrast checks pass."
            : failing.map((c) => `${c.label}: ${c.ratio.toFixed(1)}:1, needs ${c.min}:1`).join(" · ")}
        </p>

        <PaletteImport light={isLight(base.bg)} onUse={(hexes, light) => setTheme({ id: choice.id, custom: baseFromPalette(hexes, light, light === isLight(base.bg) ? base : themeById(light ? "daylight" : "midnight").base) })} />

        {choice.custom && (
          <button className="btn-secondary btn-sm th-reset" onClick={() => setTheme({ id: choice.id, custom: null })}>
            Back to {themeById(choice.id).name}
          </button>
        )}
      </div>
    </aside>
  );
}

/** One base colour: a colour well and its hex, both editable. With
 *  `following`, the colour is not set but taken from the cards: the well
 *  shows it, and picking a colour sets it; `onFollow` goes back. */
function RoleField(props: {
  label: string;
  note?: string;
  value: string;
  onChange: (v: string) => void;
  following?: boolean;
  onFollow?: () => void;
}) {
  const { label, value, onChange } = props;
  const [text, setText] = useState(value);
  const hex = useRef<HTMLInputElement>(null);
  // follow changes from elsewhere (the colour well, a preset), not while typing here
  useEffect(() => {
    if (document.activeElement !== hex.current) setText(value);
  }, [value]);
  return (
    <div className="th-role">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={`${label} colour`} />
      <span className="th-role-name">
        {label}
        {props.note && <small>{props.note}</small>}
      </span>
      {props.following ? (
        <span className="th-follow">follows cards</span>
      ) : (
        <>
          {props.onFollow && (
            <button className="btn-ghost btn-sm th-follow-btn" onClick={props.onFollow} aria-label="Follow cards" title="Follow cards: take the cards' colour again">
              ↺
            </button>
          )}
          <input
            ref={hex}
            className="th-hex"
            value={text}
            spellCheck={false}
            aria-label={`${label} hex`}
            onChange={(e) => {
              setText(e.target.value);
              if (normHex(e.target.value)) onChange(e.target.value);
            }}
            onBlur={() => setText(value)}
          />
        </>
      )}
    </div>
  );
}

/** Colours from elsewhere (hex codes, a Coolors link) made into a theme. */
function PaletteImport({ light: startLight, onUse }: { light: boolean; onUse: (hexes: string[], light: boolean) => void }) {
  const [text, setText] = useState("");
  const [light, setLight] = useState(startLight);
  const hexes = parsePalette(text);
  return (
    <details className="th-import">
      <summary>From a palette…</summary>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="coolors.co/264653-2a9d8f-e9c46a or #264653 #2a9d8f …"
        aria-label="Palette: hex codes or a link"
      />
      {hexes.length > 0 && (
        <span className="th-swatches" aria-label={`${hexes.length} colours`}>
          {hexes.map((h) => (
            <i key={h} style={{ background: h }} title={h} />
          ))}
        </span>
      )}
      <div className="th-import-row">
        <span className="seg" role="radiogroup" aria-label="Light or dark">
          <button className={`seg-chip ${!light ? "on" : ""}`} role="radio" aria-checked={!light} onClick={() => setLight(false)}>
            Dark
          </button>
          <button className={`seg-chip ${light ? "on" : ""}`} role="radio" aria-checked={light} onClick={() => setLight(true)}>
            Light
          </button>
        </span>
        <button className="btn-primary btn-sm" disabled={hexes.length === 0} onClick={() => onUse(hexes, light)}>
          Use
        </button>
      </div>
      <p className="th-note">The darkest (or lightest) colour becomes the background, the most colourful one the accent.</p>
    </details>
  );
}
