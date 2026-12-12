// The chosen theme: kept on this device, applied to the page as CSS
// variables, shared by the Settings page and the floating theme panel.
import { useSyncExternalStore } from "react";
import { DEFAULT_THEME_ID, isLight, themeById, tokens, type Theme, type ThemeBase } from "./theme";
import { readJson, writeJson } from "./storage";

const KEY = "ms_theme";

export interface ThemeChoice {
  /** A preset's id. */
  id: string;
  /** Own colours, started from the preset; null: the preset as it is. */
  custom: ThemeBase | null;
}

function read(): ThemeChoice {
  const c = readJson<Partial<ThemeChoice>>(KEY, {});
  return { id: typeof c.id === "string" ? c.id : DEFAULT_THEME_ID, custom: c.custom ?? null };
}

let choice: ThemeChoice = read();
const listeners = new Set<() => void>();

/** The theme in use: the preset, or the own colours. */
export function themeOf(c: ThemeChoice): Theme {
  const preset = themeById(c.id);
  return c.custom ? { id: "custom", name: `${preset.name} (custom)`, base: c.custom } : preset;
}

/** Sets the theme's colours on the page. */
export function applyTheme(c: ThemeChoice = choice): void {
  const t = themeOf(c);
  const root = document.documentElement;
  for (const [name, value] of Object.entries(tokens(t))) root.style.setProperty(`--${name}`, value);
  const mode = isLight(t.base.bg) ? "light" : "dark";
  root.dataset.mode = mode;
  root.style.colorScheme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.base.bg);
}

export function setTheme(next: ThemeChoice): void {
  choice = next;
  writeJson(KEY, next);
  applyTheme(next);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The current choice; re-renders when it changes anywhere. */
export function useTheme(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => choice);
}

// The floating panel is open on any page; one at a time.
let panelOpen = false;
const panelListeners = new Set<() => void>();
export function setThemePanel(open: boolean): void {
  panelOpen = open;
  panelListeners.forEach((l) => l());
}
export function useThemePanel(): boolean {
  return useSyncExternalStore(
    (l) => {
      panelListeners.add(l);
      return () => panelListeners.delete(l);
    },
    () => panelOpen
  );
}
