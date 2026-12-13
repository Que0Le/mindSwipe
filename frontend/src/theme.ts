// Colour themes: a few base colours per theme; the rest of the app's colours
// (borders, muted text, soft backgrounds, text on buttons) are worked out
// from them, so a custom theme needs only the base. Pure, so it is tested;
// themeStore.ts applies and keeps the choice.

/** The colours a theme is made of; each is a #rrggbb hex. */
export interface ThemeBase {
  /** The page behind everything. */
  bg: string;
  /** Cards, bars, dialogs. */
  surface: string;
  text: string;
  /** Buttons, links, the current tab. */
  accent: string;
  /** Right answers, success. */
  good: string;
  /** Wrong answers, errors. */
  bad: string;
  /** Due soon, warnings. */
  warn: string;
  /** The frame: top bar, classroom header, tab strips. Unset, it follows
   *  the cards exactly. */
  frame?: string;
}
/** The colours every theme sets (the frame is optional; the panel adds it later). */
export type BaseRole = Exclude<keyof ThemeBase, "frame">;
export const BASE_ROLES: readonly BaseRole[] = ["bg", "surface", "text", "accent", "good", "bad", "warn"];
export const ROLE_LABEL: Record<BaseRole, string> = {
  bg: "Background",
  surface: "Cards and bars",
  text: "Text",
  accent: "Accent",
  good: "Right",
  bad: "Wrong",
  warn: "Warning",
};

export interface Theme {
  id: string;
  name: string;
  base: ThemeBase;
  /** Exact values for some derived colours (the default keeps its look). */
  exact?: Partial<Tokens>;
}

/** Every CSS variable a theme sets, without the leading "--". */
export interface Tokens {
  bg: string;
  surface: string;
  "surface-2": string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  "accent-soft": string;
  "accent-text": string;
  "on-accent": string;
  good: string;
  "good-soft": string;
  "good-text": string;
  bad: string;
  "bad-soft": string;
  "bad-text": string;
  warn: string;
  "warn-soft": string;
  "warn-text": string;
  // text fields (css/fields.css): a sunken fill and an edge that shows the
  // field on its own (3:1), unlike the faint divider line
  sunken: string;
  "line-strong": string;
  due: string;
  right: string;
  // buttons (styled in css/buttons.css): each solid kind has a background,
  // its text, and a hover shade
  "primary-hover": string;
  danger: string;
  "on-danger": string;
  "danger-hover": string;
  success: string;
  "on-success": string;
  "success-hover": string;
  warning: string;
  "on-warning": string;
  "warning-hover": string;
  // the frame (top bar, classroom header, tab strips): inside it CSS maps
  // the usual names onto these, so whatever sits in the frame follows it
  frame: string;
  "frame-2": string;
  "frame-line": string;
  "frame-text": string;
  "frame-muted": string;
  "frame-accent": string;
  "frame-on-accent": string;
  "frame-primary-hover": string;
  "frame-accent-text": string;
  "frame-accent-soft": string;
  "frame-sunken": string;
  "frame-line-strong": string;
}

// ---------- colour maths ----------

type Rgb = [number, number, number];

/** "#abc", "abc", "#aabbcc" or "aabbcc" as "#aabbcc"; null when it is not a hex colour. */
export function normHex(s: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function rgb(hex: string): Rgb {
  const h = normHex(hex) ?? "#000000";
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}

/** `a` with `share` (0–1) of `b` mixed in. */
export function mix(a: string, b: string, share: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * share) as Rgb);
}

/** Relative luminance (WCAG 2). */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const isLight = (hex: string) => luminance(hex) > 0.4;

/** Near-white or near-black, whichever reads better on `bg`. */
export const textOn = (bg: string) => (contrast(bg, "#ffffff") >= contrast(bg, "#111113") ? "#ffffff" : "#111113");

/** A button's hover shade: `bg` moved away from its text colour (darker
 *  under white text, lighter under dark), so hover never loses contrast. */
export const hoverOf = (bg: string, fg: string) => mix(bg, isLight(fg) ? "#000000" : "#ffffff", 0.12);

// ---------- tokens ----------

/** Text faded toward the background by `share`, less where that would drop
 *  under 4.5:1 on the cards. */
function readableMuted(text: string, bg: string, surface: string, share: number): string {
  for (let s = share; s > 0; s -= 0.05) {
    const m = mix(text, bg, s);
    if (contrast(m, surface) >= 4.5) return m;
  }
  return text;
}

/** All of a theme's colours, the derived ones worked out from the base. */
export function tokens(theme: Theme): Tokens {
  const page = pageTokens(theme);
  return { ...page, ...frameTokens(theme.base, page) };
}

type FrameKey =
  | "frame"
  | "frame-2"
  | "frame-line"
  | "frame-text"
  | "frame-muted"
  | "frame-accent"
  | "frame-on-accent"
  | "frame-primary-hover"
  | "frame-accent-text"
  | "frame-accent-soft"
  | "frame-sunken"
  | "frame-line-strong";

/** The frame's colours: the cards' own when the theme sets no frame colour;
 *  else worked out the same way as the page's, with the frame as both
 *  background and cards, text that reads on it, and the accent moved toward
 *  that text until it stands out (3:1) for focus rings and button edges. */
function frameTokens(base: ThemeBase, page: Omit<Tokens, FrameKey>): Pick<Tokens, FrameKey> {
  let t = page;
  if (base.frame) {
    const frame = base.frame;
    const text = contrast(base.text, frame) >= 7 ? base.text : textOn(frame);
    let accent = base.accent;
    for (let s = 0.1; contrast(accent, frame) < 3 && s <= 1; s += 0.1) accent = mix(base.accent, text, s);
    t = pageTokens({ id: "frame", name: "frame", base: { ...base, bg: frame, surface: frame, text, accent } });
  }
  return {
    frame: t.surface,
    "frame-2": t["surface-2"],
    "frame-line": t.border,
    "frame-text": t.text,
    "frame-muted": t.muted,
    "frame-accent": t.accent,
    "frame-on-accent": t["on-accent"],
    "frame-primary-hover": t["primary-hover"],
    "frame-accent-text": t["accent-text"],
    "frame-accent-soft": t["accent-soft"],
    "frame-sunken": t.sunken,
    "frame-line-strong": t["line-strong"],
  };
}

function pageTokens(theme: Theme): Omit<Tokens, FrameKey> {
  const { bg, surface, text, accent, good, bad, warn } = theme.base;
  const light = isLight(bg);
  const derived: Omit<Tokens, FrameKey | "line-strong"> = {
    bg,
    surface,
    "surface-2": mix(surface, text, light ? 0.07 : 0.06),
    border: mix(surface, text, light ? 0.22 : 0.14),
    text,
    muted: readableMuted(text, bg, surface, light ? 0.3 : 0.35),
    accent,
    "accent-soft": mix(bg, accent, light ? 0.14 : 0.25),
    "accent-text": mix(accent, text, light ? 0.25 : 0.55),
    "on-accent": textOn(accent),
    good,
    "good-soft": mix(bg, good, light ? 0.14 : 0.2),
    "good-text": mix(good, text, light ? 0.25 : 0.55),
    bad,
    "bad-soft": mix(bg, bad, light ? 0.12 : 0.2),
    "bad-text": mix(bad, text, light ? 0.25 : 0.7),
    warn,
    "warn-soft": mix(bg, warn, light ? 0.16 : 0.2),
    "warn-text": mix(warn, text, light ? 0.3 : 0.55),
    sunken: light ? mix(surface, bg, 0.6) : mix(bg, surface, 0.4),
    due: warn,
    right: good,
    "primary-hover": hoverOf(accent, textOn(accent)),
    danger: bad,
    "on-danger": textOn(bad),
    "danger-hover": hoverOf(bad, textOn(bad)),
    success: good,
    "on-success": textOn(good),
    "success-hover": hoverOf(good, textOn(good)),
    warning: warn,
    "on-warning": textOn(warn),
    "warning-hover": hoverOf(warn, textOn(warn)),
  };
  const t = { ...derived, ...theme.exact };
  return { ...t, "line-strong": theme.exact?.["line-strong"] ?? strongLine(t.border, t.text, [t.surface, t.bg, t.sunken]) };
}

/** The divider line moved toward the text until it reaches 3:1 on every
 *  given background: an edge that shows a field without its fill. */
function strongLine(line: string, text: string, on: string[]): string {
  for (let s = 0; s <= 1; s += 0.05) {
    const c = mix(line, text, s);
    if (on.every((b) => contrast(c, b) >= 3)) return c;
  }
  return text;
}

// ---------- rules ----------

/** A rule a theme should keep, from WCAG 2.2: 4.5:1 for text, 3:1 for
 *  large text and controls. */
export interface Check {
  label: string;
  ratio: number;
  min: number;
  ok: boolean;
}

export function checks(t: Tokens): Check[] {
  const rule = (label: string, a: string, b: string, min: number): Check => {
    const ratio = contrast(a, b);
    return { label, ratio, min, ok: ratio >= min };
  };
  return [
    rule("Text on background", t.text, t.bg, 7),
    rule("Text on cards", t.text, t.surface, 7),
    rule("Muted text on cards", t.muted, t.surface, 4.5),
    rule("Button text on accent", t["on-accent"], t.accent, 4.5),
    rule("Button text on accent, hover", t["on-accent"], t["primary-hover"], 4.5),
    rule("Text on danger buttons", t["on-danger"], t.danger, 4.5),
    rule("Text on danger buttons, hover", t["on-danger"], t["danger-hover"], 4.5),
    rule("Text on success buttons", t["on-success"], t.success, 4.5),
    rule("Text on success buttons, hover", t["on-success"], t["success-hover"], 4.5),
    rule("Text on warning buttons", t["on-warning"], t.warning, 4.5),
    rule("Text on warning buttons, hover", t["on-warning"], t["warning-hover"], 4.5),
    rule("Accent on cards", t.accent, t.surface, 3),
    rule("Right on cards", t.good, t.surface, 3),
    rule("Wrong on cards", t.bad, t.surface, 3),
    rule("Warning on cards", t.warn, t.surface, 3),
    rule("Text in a field", t.text, t.sunken, 7),
    rule("Muted text in a field", t.muted, t.sunken, 4.5),
    rule("Field edge on cards", t["line-strong"], t.surface, 3),
    rule("Field edge on background", t["line-strong"], t.bg, 3),
    rule("Field edge on its fill", t["line-strong"], t.sunken, 3),
    rule("Muted text on a plain chip", t.muted, t["surface-2"], 4.5),
    rule("Text on a brand chip", t["accent-text"], t["accent-soft"], 4.5),
    rule("Text on a picked option", t.text, t["accent-soft"], 4.5),
    rule("Text on a right chip", t["good-text"], t["good-soft"], 4.5),
    rule("Text on a wrong chip", t["bad-text"], t["bad-soft"], 4.5),
    rule("Text on a warning chip", t["warn-text"], t["warn-soft"], 4.5),
    rule("Text on the frame", t["frame-text"], t.frame, 7),
    rule("Text on the frame's current tab", t["frame-text"], t["frame-2"], 4.5),
    rule("Muted text on the frame", t["frame-muted"], t.frame, 4.5),
    rule("Muted text on the frame's current row", t["frame-muted"], t["frame-2"], 4.5),
    rule("Text on a picked chip in the frame", t["frame-text"], t["frame-accent-soft"], 4.5),
    rule("Accent text on the frame", t["frame-accent-text"], t.frame, 4.5),
    rule("Accent on the frame", t["frame-accent"], t.frame, 3),
    rule("Field edge in the frame", t["frame-line-strong"], t.frame, 3),
    rule("Button text on the frame's accent", t["frame-on-accent"], t["frame-accent"], 4.5),
    rule("Button text on the frame's accent, hover", t["frame-on-accent"], t["frame-primary-hover"], 4.5),
  ];
}

// ---------- presets ----------

export const DEFAULT_THEME_ID = "midnight";

export const THEMES: readonly Theme[] = [
  {
    id: "midnight",
    name: "Midnight",
    base: { bg: "#0b0b0c", surface: "#161618", text: "#f4f4f5", accent: "#6d64e8", good: "#34c77b", bad: "#f05a5a", warn: "#ffb871" },
    // the look the app always had
    exact: {
      "surface-2": "#202023",
      border: "#2c2c30",
      muted: "#a1a1aa",
      "accent-soft": "#2a2550",
      "accent-text": "#bcb6ff",
      "on-accent": "#ffffff",
      "good-soft": "#10351f",
      "bad-soft": "#3a1414",
      "bad-text": "#ffd0d0",
      due: "#e0a13a",
      right: "#27a463",
    },
  },
  {
    id: "daylight",
    name: "Daylight",
    base: { bg: "#f4f4f2", surface: "#ffffff", text: "#141416", accent: "#4f46c8", good: "#13804a", bad: "#c62828", warn: "#b45309" },
  },
  {
    id: "ocean",
    name: "Deep ocean",
    base: { bg: "#08131f", surface: "#0f1d2e", text: "#e6eef8", accent: "#2f6fe0", good: "#3ccf91", bad: "#ff6b6b", warn: "#f2b84b" },
  },
  {
    id: "forest",
    name: "Forest",
    base: { bg: "#0c1410", surface: "#14201a", text: "#e7f0ea", accent: "#237a50", good: "#5fd08f", bad: "#ef6f5e", warn: "#e9c46a" },
  },
  {
    // from the palette coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51:
    // deep sea-teal ground, sand accent, saffron warning
    id: "coast",
    name: "Coast",
    base: { bg: "#0e1b21", surface: "#16282f", text: "#f3ede2", accent: "#f4a261", good: "#52c49a", bad: "#ff6b6b", warn: "#e9c46a" },
  },
  {
    id: "paper",
    name: "Paper",
    base: { bg: "#f5efe3", surface: "#fffcf5", text: "#2b241c", accent: "#b5482a", good: "#2d7a46", bad: "#b3261e", warn: "#9a5b00" },
  },
  {
    id: "blossom",
    name: "Blossom",
    base: { bg: "#fbf3f6", surface: "#ffffff", text: "#2a1d24", accent: "#b0175a", good: "#1f7a3e", bad: "#b42318", warn: "#9a5a00" },
  },
  {
    id: "contrast",
    name: "High contrast",
    base: { bg: "#000000", surface: "#0b0b0b", text: "#ffffff", accent: "#ffd60a", good: "#4ade80", bad: "#ff7070", warn: "#ffb020" },
  },
];

/** Projector mode (presenting a class's results): light, stronger lines and
 *  text than Daylight, whatever theme the teacher uses. Not offered in the
 *  picker; class-page.css carries these values under body.cls-presenting, and
 *  a test keeps the two the same. */
export const PROJECTOR: Theme = {
  id: "projector",
  name: "Projector",
  base: { bg: "#f4f4f2", surface: "#ffffff", text: "#111113", accent: "#4f46c8", good: "#13804a", bad: "#c62828", warn: "#b45309" },
  exact: {
    "surface-2": "#ebebe8",
    border: "#c9c9c4",
    muted: "#4b4b52",
    "accent-soft": "#e4e2f8",
    "accent-text": "#3b34a0",
    "good-soft": "#dff1e6",
    "bad-soft": "#fbe3e3",
    "bad-text": "#8a1c1c",
  },
};

export const themeById = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];

// ---------- a palette from elsewhere ----------

/** The hex colours in pasted text: "#264653, #2a9d8f", a list one per line,
 *  or a palette link such as https://coolors.co/264653-2a9d8f-e9c46a. */
export function parsePalette(text: string): string[] {
  const found = text.match(/#?\b[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi) ?? [];
  // without "#", only with a digit in it: "facade" is a word, not a colour
  const hexes = found
    .filter((h) => h.startsWith("#") || /\d/.test(h))
    .map(normHex)
    .filter((h): h is string => h != null);
  return [...new Set(hexes)];
}

function saturation(hex: string): number {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** A theme base from a palette: the darkest (or, for a light theme, the
 *  lightest) colour as the background, the most colourful one that stands
 *  out on the cards as the accent. Text is the palette's colour at the other
 *  end if it reads well, else near-white or near-black. Right, wrong and
 *  warning keep `from`'s, as they carry meaning. */
export function baseFromPalette(hexes: string[], light: boolean, from: ThemeBase): ThemeBase {
  if (hexes.length === 0) return from;
  const byLum = [...hexes].sort((a, b) => luminance(a) - luminance(b));
  const bg = light ? byLum[byLum.length - 1] : byLum[0];
  const surface = light ? mix(bg, "#ffffff", 0.6) : mix(bg, "#ffffff", 0.05);
  const far = light ? byLum[0] : byLum[byLum.length - 1];
  const text = contrast(far, bg) >= 7 ? far : light ? "#141416" : "#f4f4f5";
  const accents = hexes
    .filter((h) => h !== bg && h !== text)
    .sort((a, b) => saturation(b) - saturation(a));
  const accent = accents.find((h) => contrast(h, surface) >= 3) ?? accents[0] ?? from.accent;
  return { ...from, bg, surface, text, accent };
}
