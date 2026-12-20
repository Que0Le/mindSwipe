import { useEffect } from "react";
import type { PartFeedback, PartKey, Question, Task, TaskKind, TaskPart, TaskQuestion, QPart } from "../../types";
import { PART_LABELS } from "../../answers";
import { ask, tell } from "../Ask";
import { guardLeaving } from "../../nav";

export const KIND_LABEL: Record<TaskKind, string> = {
  in_class: "In class",
  homework: "Homework",
  extra: "Extra",
};

export const DAY = 86_400_000;

/** Choices by position: A, B, C … */
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "due today", "due Friday", "due 12 Dec", "2 days overdue". */
export function whenLabel(dueAt: string): string {
  const due = new Date(dueAt);
  const days = Math.round((startOfDay(due) - startOfDay(new Date())) / DAY);
  if (due.getTime() < Date.now()) return days >= 0 ? "due earlier today" : `${-days} day${days === -1 ? "" : "s"} overdue`;
  if (days === 0) return `due today ${due.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  if (days === 1) return "due tomorrow";
  if (days < 7) return `due ${due.toLocaleDateString("en-GB", { weekday: "long" })}`;
  return `due ${due.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

/** Past its due date: students can no longer answer (the database refuses
 *  2 minutes after it). */
/** A list students have been given (a copied one may not be yet). */
export type HandedOut = Task & { startsAt: string };
export const isHandedOut = (t: Task): t is HandedOut => t.startsAt != null;

/** A copy of the set with `v` added, or removed if it was there. */
export function toggled<T>(s: Set<T>, v: T): Set<T> {
  const n = new Set(s);
  if (!n.delete(v)) n.add(v);
  return n;
}

export function isClosed(dueAt: string | null): boolean {
  return dueAt != null && Date.parse(dueAt) <= Date.now();
}

/** "Mon 7 Dec, 08:00". */
export function dayTimeLabel(iso: string): string {
  return `${dayLabel(iso)}, ${new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

/** "Mon 7 Dec". */
export function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

/** "today", "yesterday", "3 days ago", "in 2 days", "12 Dec". */
export function relDay(iso: string): string {
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(new Date())) / DAY);
  if (days === 0) return "today";
  if (days === -1) return "yesterday";
  if (days === 1) return "tomorrow";
  if (days < 0 && days > -14) return `${-days} days ago`;
  if (days > 0 && days < 14) return `in ${days} days`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export { pct } from "../../numbers";

/** The editor's question in the shape students get, for the preview. Parts
 *  without an id get stable negative ids so React keys and state work. */
export function asTaskQuestion(q: Question, no: number): TaskQuestion {
  return {
    id: q.id ?? -no,
    no,
    text: q.text,
    parts: q.parts.map((p, i) => ({
      id: p.id ?? -(no * 100 + i + 1),
      label: PART_LABELS[i] ?? String(i + 1),
      prompt: p.prompt,
      type: p.answerType,
      points: p.points,
      choices: p.answerType === "choice" ? p.choices : [],
    })),
  };
}

/** The key as answers a student got right, per part of `tq` (the same
 *  question through asTaskQuestion): choices ticked, fields filled, the
 *  worked solution, for a number the tolerance. */
export function keyFeedback(q: Question, tq: TaskQuestion): Record<number, PartFeedback> {
  const out: Record<number, PartFeedback> = {};
  q.parts.forEach((p, i) => {
    const id = tq.parts[i].id;
    const accepted = (p.key.accepted ?? []).filter((a) => a.trim());
    const number = p.answerType === "number";
    const text = p.answerType === "text";
    out[id] = {
      partId: id,
      response: number ? { value: p.key.value ?? "" } : text ? { value: accepted[0] ?? "" } : { choices: p.key.correct ?? [] },
      correct: true,
      earned: p.points,
      points: p.points,
      key: number ? (p.key.value ?? null) : text ? accepted : (p.key.correct ?? []),
      solution: p.solution || null,
      tolerance: number && p.key.tolerance?.trim() ? p.key.tolerance.trim() : undefined,
    };
  });
  return out;
}

/** A handed-out part's key, from the keys by part id. */
export function partKeyText(p: Pick<TaskPart, "id" | "type" | "choices">, keys: Map<number, { key: PartKey }>): string {
  return keyLabel({ answerType: p.type, choices: p.choices }, keys.get(p.id)?.key ?? {});
}

/** The key as a teacher reads it: "7/8", "ja / yes", or the correct choices' text. */
export function keyLabel(p: Pick<QPart, "answerType" | "choices">, key: PartKey): string {
  if (p.answerType === "number") return key.value ?? "";
  if (p.answerType === "text") return (key.accepted ?? []).filter((a) => a.trim()).join(" / ");
  return (key.correct ?? []).map((id) => p.choices.find((c) => c.id === id)?.text ?? id).join(", ");
}

/** Put text on the clipboard; false (after telling the person) if the
 *  browser won't. Over plain http (the app opened by its network address,
 *  as on a phone) there is no clipboard API, so this falls back to copying
 *  from a hidden text field. */
export async function copyText(text: string): Promise<boolean> {
  let ok = false;
  if (window.isSecureContext && navigator.clipboard) {
    ok = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false
    );
  } else {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ok = document.execCommand("copy");
    ta.remove();
  }
  if (!ok) void tell("Copying is blocked here", "Select the text and press Ctrl+C.");
  return ok;
}

/** Local datetime-input value ("2026-12-03T08:00") <-> ISO. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "1 question", "3 questions": a count with its word, plural when not one. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Ask before leaving the page while there are unsaved changes: the browser
 *  when the tab closes, the app for its own links and Back (nav.ts). */
export function useUnsavedWarning(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const off = guardLeaving(() =>
      ask({ title: "Leave without saving?", message: "Your changes are lost.", confirm: "Leave", danger: true })
    );
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => {
      off();
      window.removeEventListener("beforeunload", h);
    };
  }, [dirty]);
}

/** Tabs of the app tell each other here when a handed-out list was saved. */
export const LIST_CHANNEL = "mindswipe-lists";

/** Shown on everything that lists student names. */
export const NAMES_WARNING = "Shows names: don't project this.";
