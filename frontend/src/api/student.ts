// The student side. Keys never reach a student: they read task.content and
// get feedback from my_task_feedback() / submit_answers(), which only reveal
// answered parts.
import type { PartFeedback, Task } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId, fail } from "./common";
import { mapTask, TASK_COLS, type DbTask } from "./rows";

/** Number of answer fields in a list. */
export function partCount(questions: { parts: unknown[] }[]): number {
  return questions.reduce((n, q) => n + q.parts.length, 0);
}


/** Tasks the student can see (started, in their groups), with how many parts
 *  they have answered. */
/** A student's list on their home. `archived`: their own choice (null: automatic,
 *  two weeks after the due date). */
export interface MyTask {
  task: Task;
  answered: number;
  parts: number;
  archived: boolean | null;
}

export async function getMyTasks(): Promise<MyTask[]> {
  await ensureAuth();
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
export async function setMyTaskArchived(taskId: number, archived: boolean): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("set_my_task_archived", { p_task: taskId, p_archived: archived });
  if (error) fail(error, archived ? "Archiving the list" : "Restoring the list");
}

export async function getTask(taskId: number): Promise<Task | null> {
  await ensureAuth();
  const { data, error } = await supabase.from("task").select(TASK_COLS).eq("id", taskId).maybeSingle();
  if (error || !data) return null;
  return mapTask(data as unknown as DbTask);
}

interface DbFeedback {
  part_id: number;
  response: { value?: string; choices?: string[] };
  correct: boolean;
  earned: number;
  points: number;
  key: string | string[] | null;
  solution: string | null;
}

function mapFeedback(rows: DbFeedback[]): PartFeedback[] {
  return rows.map((r) => ({
    partId: r.part_id,
    response: r.response,
    correct: r.correct,
    earned: Number(r.earned),
    points: r.points,
    key: r.key,
    solution: r.solution,
  }));
}

export async function getMyFeedback(taskId: number): Promise<PartFeedback[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("my_task_feedback", { p_task: taskId });
  if (error) fail(error, "Loading your answers");
  return mapFeedback((data ?? []) as DbFeedback[]);
}

export async function submitAnswers(
  taskId: number,
  answers: { partId: number; response: { value?: string; choices?: string[] } }[]
): Promise<PartFeedback[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("submit_answers", {
    p_task: taskId,
    p_answers: answers.map((a) => ({ part_id: a.partId, response: a.response })),
  });
  if (error) fail(error, "Sending your answers");
  return mapFeedback((data ?? []) as DbFeedback[]);
}
