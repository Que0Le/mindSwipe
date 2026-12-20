// Join group: practising together for one lesson (migrations 0039, 0040, docs/JOIN.md).
// The teacher's calls return names and answers, never an account.
import type { LiveGroup, LiveSeat, LiveSet, LiveView, LiveWork, PartKey, PartResponse, PartStats } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { fail, toFeedback, type DbFeedback } from "./common";

async function call<T>(fn: string, args: Record<string, unknown>, what: string): Promise<T> {
  await ensureAuth();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) fail(error, what);
  return data as T;
}

interface DbSet {
  title: string;
  total_points: number;
  questions: LiveSet["questions"];
}
const toSet = (s: DbSet): LiveSet => ({ title: s.title, totalPoints: Number(s.total_points), questions: s.questions });

// --- the teacher ---

/** Opens a group; its id. */
export const newLiveGroup = () => call<number>("live_new", {}, "Opening a group");

export async function myLiveGroups(): Promise<LiveGroup[]> {
  type Db = Omit<LiveGroup, "createdAt"> & { created_at: string };
  const rows = await call<Db[]>("live_mine", {}, "Loading your groups");
  return rows.map(({ created_at, ...g }) => ({ ...g, createdAt: created_at }));
}

interface DbView {
  id: number;
  code: string;
  joining_open: boolean;
  ends_at: string;
  ended: boolean;
  now: string;
  task_id: number | null;
  task_started_at: string | null;
  together: boolean;
  released: boolean;
  shown: boolean;
  students: { id: number; name: string; removed: boolean; joined_at: string; active: boolean }[];
  answers: { student_id: number; part_id: number; response: PartResponse; correct: boolean; hidden: boolean; at: string }[];
}

export async function getLiveView(groupId: number): Promise<LiveView> {
  const v = await call<DbView>("live_view", { p_group: groupId }, "Loading the group");
  return {
    id: v.id,
    code: v.code,
    joiningOpen: v.joining_open,
    endsAt: v.ends_at,
    ended: v.ended,
    now: v.now,
    taskId: v.task_id,
    taskStartedAt: v.task_started_at,
    together: v.together,
    released: v.released,
    shown: v.shown,
    students: v.students.map(({ joined_at, ...s }) => ({ ...s, joinedAt: joined_at })),
    answers: v.answers.map((a) => ({
      studentId: a.student_id,
      partId: a.part_id,
      response: a.response,
      correct: a.correct,
      hidden: a.hidden,
      at: a.at,
    })),
  };
}

/** The list on now, with its keys by part id. */
export async function getLiveTask(groupId: number): Promise<{ set: LiveSet; keys: Map<number, { key: PartKey }> } | null> {
  const r = await call<{ set: DbSet; keys: Record<string, PartKey> } | null>("live_view_task", { p_group: groupId }, "Loading the list");
  return r && { set: toSet(r.set), keys: new Map(Object.entries(r.keys).map(([id, key]) => [Number(id), { key }])) };
}

/** Starts a copy of the list. `together`: answers are checked for everyone at the end. */
export const startLiveTask = (groupId: number, setId: number, together: boolean) =>
  call<number>("live_start", { p_group: groupId, p_set: setId, p_together: together }, "Starting the list");
/** Check for everyone: answers lock, every device shows its results. */
export const checkLiveTask = (taskId: number) => call<void>("live_check", { p_task: taskId }, "Checking");
/** The class's answers on the students' devices, or no longer. */
export const showLiveAnswers = (taskId: number, shown: boolean) =>
  call<void>("live_show", { p_task: taskId, p_shown: shown }, "Changing this");
/** Keeps this student's typed answer, and all equal to it, off the students' devices. */
export const hideLiveAnswer = (partId: number, studentId: number, hidden: boolean) =>
  call<void>("live_hide", { p_part: partId, p_student: studentId, p_hidden: hidden }, "Hiding the answer");
export const setLiveJoining = (groupId: number, open: boolean) =>
  call<void>("live_joining", { p_group: groupId, p_open: open }, "Changing this");
export const endLiveGroup = (groupId: number) => call<void>("live_end", { p_group: groupId }, "Ending the group");
/** The name as it is now: with -1 when another student has it. */
export const renameLiveStudent = (studentId: number, name: string) =>
  call<string>("live_rename", { p_student: studentId, p_name: name }, "Changing the name");
export const removeLiveStudent = (studentId: number, removed: boolean) =>
  call<void>("live_remove", { p_student: studentId, p_removed: removed }, "Changing this");

// --- the student ---

/** Joins, or comes back on the same device; the name in this group. */
export const joinLiveGroup = (code: string, name: string) =>
  call<string>("live_join", { p_code: code, p_name: name }, "Joining");
export const leaveLiveGroup = (code: string) => call<void>("live_leave", { p_code: code }, "Leaving");

/** Null: this device is not in the group, or there is none with this code. */
export async function getLiveSeat(code: string): Promise<LiveSeat | null> {
  const r = await call<{ state: LiveSeat["state"]; name: string; task_id: number | null; released: boolean; shown: boolean } | null>(
    "live_me",
    { p_code: code },
    "Loading the group"
  );
  return r && { state: r.state, name: r.name, taskId: r.task_id, released: r.released, shown: r.shown };
}

interface DbWork {
  released: boolean;
  feedback: DbFeedback[];
  submitted: { part_id: number; response: PartResponse }[];
}
const toWork = (r: DbWork): LiveWork => ({
  released: r.released,
  feedback: r.feedback.map(toFeedback),
  submitted: r.submitted.map((s) => ({ partId: s.part_id, response: s.response })),
});

export async function openLiveTask(taskId: number): Promise<LiveWork & { set: LiveSet; together: boolean }> {
  const r = await call<DbWork & { set: DbSet; together: boolean }>("live_task_open", { p_task: taskId }, "Loading the list");
  return { ...toWork(r), set: toSet(r.set), together: r.together };
}

/** Sends answers; everything this student has sent so far, graded if released. */
export async function submitLive(taskId: number, answers: { partId: number; response: PartResponse }[]): Promise<LiveWork> {
  return toWork(
    await call<DbWork>(
      "live_submit",
      { p_task: taskId, p_answers: answers.map((a) => ({ part_id: a.partId, response: a.response })) },
      "Sending your answers"
    )
  );
}

/** What the class answered; empty while the teacher doesn't show it. */
export async function getLiveStats(taskId: number): Promise<PartStats[]> {
  type Db = { part_id: number } & PartStats;
  const rows = await call<Db[]>("live_stats", { p_task: taskId }, "Loading the answers");
  return rows.map(({ part_id, ...s }) => ({ ...s, partId: part_id }));
}
