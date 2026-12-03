import { useState } from "react";

// Choices remembered on this device (localStorage): a sort order, a subject,
// how to go through a list. Private browsing or a full storage just forgets.

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null): void {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

/** A text kept under `key`; null when nothing is kept. */
export function useStored(key: string): [string | null, (v: string | null) => void] {
  const [value, setValue] = useState<string | null>(() => read(key));
  return [
    value,
    (v) => {
      setValue(v);
      write(key, v);
    },
  ];
}

/** One of `allowed`, kept under `key`; `fallback` when nothing (valid) is kept. */
export function useStoredChoice<T extends string>(key: string, allowed: readonly T[], fallback: T | (() => T)): [T, (v: T) => void] {
  const [value, setValue] = useStored(key);
  const valid = allowed.find((a) => a === value);
  return [valid ?? (typeof fallback === "function" ? fallback() : fallback), setValue];
}
