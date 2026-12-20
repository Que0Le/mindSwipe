// Live practice (docs/JOIN.md): the addresses, the code, and what a teacher reads
// from the answers as they come in. No React, no network.
import type { LiveAnswer, LiveView, PartStats, PlayerPart } from "./types.ts";
import type { AnswerType } from "./answers.ts";
import { groupAnswers } from "./answerStats.ts";

export type JoinRoute = { page: "join"; code: string | null } | { page: "host"; groupId: number };

/** /join, /join/ACD234 (the QR code's link), /join/host/5 (the teacher's page). */
export function joinRoute(path: string): JoinRoute {
  const host = /^\/join\/host\/(\d+)$/.exec(path);
  if (host) return { page: "host", groupId: Number(host[1]) };
  const code = /^\/join\/([^/]+)$/.exec(path);
  return { page: "join", code: (code && cleanCode(code[1])) || null };
}

/** The code as stored, however it was typed: "acd 234" is "ACD234". */
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** The code as shown, easier to copy from a board: "ACD 234". */
export const showCode = (s: string) => `${s.slice(0, 3)} ${s.slice(3)}`.trim();

/** No answer for this long, though there is more to do: worth a look. */
export const QUIET_MIN = 4;

export interface StudentRow {
  id: number;
  name: string;
  answered: number;
  right: number;
  /** Why to go and look, or null. */
  help: string | null;
  active: boolean;
  removed: boolean;
}

/** The parts that are right or wrong; a card to reveal is neither. */
export const gradedParts = <P extends Pick<PlayerPart, "type">>(parts: P[]) =>
  parts.filter((p): p is P & { type: AnswerType } => p.type !== "reveal");

/** One line per student, in the order they joined, so no line jumps while the
 *  teacher reads. Cards to reveal are not counted. */
export function studentRows(v: LiveView, parts: Pick<PlayerPart, "id" | "type">[]): StudentRow[] {
  const graded = new Set(gradedParts(parts).map((p) => p.id));
  return v.students.map((s) => {
    const given = v.answers.filter((a) => a.studentId === s.id && graded.has(a.partId));
    const quietSince = Math.max(
      Date.parse(v.taskStartedAt ?? v.now),
      Date.parse(s.joinedAt),
      ...given.map((a) => Date.parse(a.at))
    );
    const open = !s.removed && !v.ended && !(v.together && v.released) && given.length < graded.size;
    const quiet = Math.floor((Date.parse(v.now) - quietSince) / 60_000);
    return {
      id: s.id,
      name: s.name,
      answered: given.length,
      right: given.filter((a) => a.correct).length,
      help: !open ? null : twoWrong(given) ? "two wrong in a row" : quiet >= QUIET_MIN ? `no answer for ${quiet} min` : null,
      active: s.active,
      removed: s.removed,
    };
  });
}

/** Were the last two answers both wrong? */
export function twoWrong(answers: { correct: boolean }[]): boolean {
  return answers.length >= 2 && answers.slice(-2).every((a) => !a.correct);
}

/** A typed answer, equal ones together, as the teacher's page lists it. */
export interface AnswerRow {
  text: string;
  count: number;
  correct: boolean;
  hidden: boolean;
  /** Someone who gave it: how the server finds it. */
  studentId: number | null;
}

/** The answers to a number or text part, the most common first. Everything
 *  right is one row, named after the key, there even if nobody gave it. */
export function typedRows(type: "number" | "text", keyText: string, answers: LiveAnswer[]): AnswerRow[] {
  const hidden = new Set(answers.filter((a) => a.hidden).map((a) => String(a.studentId)));
  const given = answers.map((a) => ({ userId: String(a.studentId), response: a.response, correct: a.correct }));
  const wrong = groupAnswers(type, [], given.filter((a) => !a.correct)).map((g) => ({
    text: g.text,
    count: g.count,
    correct: false,
    hidden: g.userIds.some((id) => hidden.has(id)),
    studentId: Number(g.userIds[0]),
  }));
  const right = { text: keyText, count: given.length - wrong.reduce((n, g) => n + g.count, 0), correct: true, hidden: false, studentId: null };
  return [right, ...wrong].sort((a, b) => b.count - a.count);
}

/** Rows shown before "+ n others". */
const TOP_ROWS = 5;

/** The first five, the right one always among them. */
function topRows<R extends { correct: boolean }>(rows: R[]): R[] {
  const at = rows.findIndex((r) => r.correct);
  return rows.filter((r, i) => r.correct || i < (at < TOP_ROWS ? TOP_ROWS : TOP_ROWS - 1));
}

/** What the teacher's page shows at once and behind "others". On the projector hidden
 *  answers are only counted, and answers given once wait behind "others". */
export function boardRows(rows: AnswerRow[], presenting: boolean): { top: AnswerRow[]; rest: AnswerRow[]; others: number } {
  const seen = presenting ? rows.filter((r) => !r.hidden) : rows;
  const top = topRows(presenting ? seen.filter((r) => r.correct || r.count > 1) : seen);
  return {
    top,
    rest: seen.filter((r) => !top.includes(r)),
    others: rows.reduce((n, r) => n + (top.includes(r) ? 0 : r.count), 0),
  };
}

/** The same on a student's device, from what the server lets them see. Answers
 *  it left out (given once, or hidden) are only counted. */
export function shownRows(keyText: string, s: Pick<Extract<PartStats, { few: false }>, "answered" | "right" | "wrong">) {
  const rows = [{ text: keyText, count: s.right, correct: true }, ...s.wrong.map((w) => ({ ...w, correct: false }))].sort(
    (a, b) => b.count - a.count
  );
  const top = topRows(rows);
  return {
    top,
    rest: rows.filter((r) => !top.includes(r)),
    others: s.answered - top.reduce((n, r) => n + r.count, 0),
  };
}

/** Where a list's unsent answers are kept on the student's device. */
export const liveDraftKey = (taskId: number) => `ms_live_draft_${taskId}`;
