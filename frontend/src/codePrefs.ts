import { useSyncExternalStore } from "react";

// The learner's code settings (docs/CARDS.md), kept on this device and shared
// by every code block on the page, so changing one block changes them all:
//   exam look  all code plain, as in the real exam
//   text size  the code's font size, in steps

const EXAM_KEY = "ms_code_exam_look";
const SIZE_KEY = "ms_code_size";

/** Font sizes in px, 1 px a step from 5 to 25; the default is 13. */
export const CODE_SIZES = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25] as const;
const DEFAULT_SIZE = 13;

const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null): void {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* private browsing: kept until reload */
  }
}

let examLook = read(EXAM_KEY) === "1";
let size: number = CODE_SIZES.find((s) => String(s) === read(SIZE_KEY)) ?? DEFAULT_SIZE;

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

export function setExamLook(on: boolean): void {
  examLook = on;
  write(EXAM_KEY, on ? "1" : null);
  changed();
}

export function useExamLook(): boolean {
  return useSyncExternalStore(subscribe, () => examLook);
}

/** One step bigger (+1) or smaller (-1); stops at the ends. */
export function stepCodeSize(by: 1 | -1): void {
  const i = CODE_SIZES.indexOf(size as (typeof CODE_SIZES)[number]);
  const next = CODE_SIZES[Math.min(CODE_SIZES.length - 1, Math.max(0, i + by))];
  if (next === size) return;
  size = next;
  write(SIZE_KEY, size === DEFAULT_SIZE ? null : String(size));
  changed();
}

export function useCodeSize(): number {
  return useSyncExternalStore(subscribe, () => size);
}
