// localStorage that never throws. Private browsing or a full storage just
// forgets: the app still works for this session. Every use of localStorage
// goes through here.

/** The text kept under `key`, or null. */
export function readText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps `v` under `key`; null removes it. */
export function writeText(key: string, v: string | null): void {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

/** The JSON value kept under `key`, or `fallback` if none or unreadable. */
export function readJson<T>(key: string, fallback: T): T {
  const raw = readText(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  writeText(key, JSON.stringify(value));
}
