// The student side. Keys never reach a student: they read task.content and
// get feedback from my_task_feedback() / submit_answers(), which only reveal
// answered parts.
import type { PartFeedback, Task } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId, rpc, rpcRows, toFeedback, type DbFeedback } from "./common";
import { mapTask, TASK_COLS, type DbTask } from "./rows";

/** Number of answer fields in a list. */
export function partCount(questions: { parts: unknown[] }[]): number {
  return questions.reduce((n, q) => n + q.parts.length, 0);
}

/** A student's list on their home. `archived`: their own choice (null: automatic,
 *  two weeks after the due date). */
export interface MyTask {
  task: Task;
  answered: number;
  parts: number;
  archived: boolean | null;
}

/** Tasks the student can see (started, in their groups), with how many parts
 *  they have answered. */
export async function getMyTasks(): Promise<MyTask[]> {
  const uid = await currentUserId();
  if (!uid) return [];
  const [tasks, answers, states] = await Promise.all([
    supabase.from("task").select(TASK_COLS).order("starts_at", { ascending: false }).limit(200),
    supabase.from("task_answer").select("task_id").eq("user_id", uid),
    supabase.from("task_student_state").select("task_id, archived").eq("user_id", uid),
  ]);
  if (tasks.error) return [];
  const count = new Map<number, number>();
  for (const a of (answers.data ?? []) as { task_id: number }[]) count.set(a.task_id, (count.get(a.task_id) ?? 0) + 1);
  const choice = new Map(((states.data ?? []) as { task_id: number; archived: boolean }[]).map((s) => [s.task_id, s.archived]));
  return ((tasks.data ?? []) as unknown as DbTask[]).map((r) => {
    const task = mapTask(r);
    const parts = partCount(task.questions);
    return { task, answered: count.get(task.id) ?? 0, parts, archived: choice.get(task.id) ?? null };
  });
}

/** Archive one of my lists (after its due date), or bring it back. */
export const setMyTaskArchived = (taskId: number, archived: boolean) =>
  rpc("set_my_task_archived", { p_task: taskId, p_archived: archived }, archived ? "Archiving the list" : "Restoring the list");

export async function getTask(taskId: number): Promise<Task | null> {
  await ensureAuth();
  const { data, error } = await supabase.from("task").select(TASK_COLS).eq("id", taskId).maybeSingle();
  if (error || !data) return null;
  return mapTask(data as unknown as DbTask);
}

export async function getMyFeedback(taskId: number): Promise<PartFeedback[]> {
  const rows = await rpcRows<DbFeedback>("my_task_feedback", { p_task: taskId }, "Loading your answers");
  return rows.map(toFeedback);
}

export async function submitAnswers(
  taskId: number,
  answers: { partId: number; response: { value?: string; choices?: string[] } }[]
): Promise<PartFeedback[]> {
  const rows = await rpcRows<DbFeedback>(
    "submit_answers",
    { p_task: taskId, p_answers: answers.map((a) => ({ part_id: a.partId, response: a.response })) },
    "Sending your answers"
  );
  return rows.map(toFeedback);
}
