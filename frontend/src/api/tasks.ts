// Lists handed out to a class (tasks): creating, editing, results.
// Keys never reach a student: see student.ts.
import type { PartKey, SetDraft, Task, TaskKind, TaskOverview, TaskAnswer } from "../types";
import { asAnswerType } from "../answers";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { fail } from "./common";
import { mapTask, TASK_COLS, partPayload, type DbTask } from "./rows";
import { getTask } from "./student";

export async function createTask(input: {
  setId: number;
  groupId: number;
  kind: TaskKind;
  title: string;
  startsAt: string | null;
  dueAt: string | null;
}): Promise<number> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("create_task", {
    p_set: input.setId,
    p_group: input.groupId,
    p_kind: input.kind,
    p_title: input.title,
    p_starts_at: input.startsAt,
    p_due_at: input.dueAt,
  });
  if (error) fail(error, "Assigning");
  return data as number;
}

/** Which list went to which group when: no content (for counts and "used recently"). */
export async function getListUse(groupIds: number[]): Promise<{ groupId: number; setId: number | null; createdAt: string }[]> {
  await ensureAuth();
  if (groupIds.length === 0) return [];
  const { data, error } = await supabase.from("task").select("group_id,set_id,created_at").in("group_id", groupIds);
  if (error) fail(error, "Loading lists");
  return ((data ?? []) as { group_id: number; set_id: number | null; created_at: string }[]).map((r) => ({
    groupId: r.group_id,
    setId: r.set_id,
    createdAt: r.created_at,
  }));
}

/** Tasks of some groups (teacher), newest first. */
export async function getGroupTasks(groupIds: number[]): Promise<Task[]> {
  await ensureAuth();
  if (groupIds.length === 0) return [];
  const { data, error } = await supabase
    .from("task")
    .select(TASK_COLS)
    .in("group_id", groupIds)
    .order("starts_at", { ascending: false });
  if (error) fail(error, "Loading tasks");
  return ((data ?? []) as unknown as DbTask[]).map(mapTask);
}

/** Per list of a group, everyone together: how many are done, points, and
 *  how many answers there are. No names. */
export async function getTaskOverviews(groupId: number): Promise<Map<number, TaskOverview>> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("task_overview")
    .select("task_id,students,finished,earned,possible,answers")
    .eq("group_id", groupId);
  if (error) fail(error, "Loading results");
  type Row = { task_id: number; students: number; finished: number; earned: number; possible: number; answers: number };
  return new Map(
    ((data ?? []) as Row[]).map((r) => [
      r.task_id,
      {
        taskId: r.task_id,
        students: Number(r.students),
        finished: Number(r.finished),
        earned: Number(r.earned),
        possible: Number(r.possible),
        answers: Number(r.answers),
      },
    ])
  );
}

/** Archive a handed-out list (students no longer see it), or bring it back. */
export async function setTaskArchived(taskId: number, archived: boolean): Promise<void> {
  await ensureAuth();
  const { error } = await supabase
    .from("task")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", taskId);
  if (error) fail(error, archived ? "Archiving the list" : "Restoring the list");
}

/** A new due date: later than now reopens a closed list. */
export async function setTaskDue(taskId: number, dueAt: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("task").update({ due_at: dueAt }).eq("id", taskId);
  if (error) fail(error, "Changing the due date");
}

/** Hand out a list that was copied into a new group. */
export async function handOutTask(taskId: number, startsAt: string, dueAt: string | null): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("task").update({ starts_at: startsAt, due_at: dueAt }).eq("id", taskId);
  if (error) fail(error, "Handing out the list");
}

export async function deleteTask(taskId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("task").delete().eq("id", taskId);
  if (error) fail(error, "Removing the list");
}

/** The keys and solutions of a handed-out list, by part id (teachers only). */
export async function getTaskKeys(taskId: number): Promise<Map<number, { key: PartKey; solution: string }>> {
  await ensureAuth();
  const { data, error } = await supabase.from("task_key").select("part_id,key,solution").eq("task_id", taskId);
  if (error) fail(error, "Loading the answers");
  return new Map(
    ((data ?? []) as { part_id: number; key: PartKey; solution: string | null }[]).map((k) => [
      k.part_id,
      { key: k.key ?? {}, solution: k.solution ?? "" },
    ])
  );
}

/** A handed-out list as an editable draft: its content plus the keys. */
export async function getTaskDraft(taskId: number): Promise<{ task: Task; draft: SetDraft; answered: boolean } | null> {
  await ensureAuth();
  const [task, keys, answers] = await Promise.all([
    getTask(taskId),
    getTaskKeys(taskId),
    supabase.from("task_answer").select("id", { count: "exact", head: true }).eq("task_id", taskId),
  ]);
  if (!task) return null;
  const draft: SetDraft = {
    title: task.title,
    folder: "",
    description: "",
    tags: [],
    subject: "",
    questions: task.questions.map((q) => ({
      id: q.id,
      text: q.text,
      topic: "",
      parts: q.parts.map((p) => ({
        id: p.id,
        prompt: p.prompt,
        answerType: asAnswerType(p.type),
        choices: p.choices,
        key: keys.get(p.id)?.key ?? {},
        solution: keys.get(p.id)?.solution ?? "",
        points: p.points,
      })),
    })),
  };
  return { task, draft, answered: (answers.count ?? 0) > 0 };
}

/** Save the class's copy of a list. Once students answered, only wording,
 *  keys, solutions and points may change (the database checks). */
export async function editTask(taskId: number, draft: SetDraft): Promise<void> {
  await ensureAuth();
  const payload = {
    title: draft.title,
    questions: draft.questions.map((q) => ({
      id: q.id ?? null,
      text: q.text,
      parts: q.parts.map(partPayload),
    })),
  };
  const { error } = await supabase.rpc("edit_task", { p_task: taskId, p: payload });
  if (error) fail(error, "Saving the list");
}

export async function removeTaskQuestion(taskId: number, questionNo: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("remove_task_question", { p_task: taskId, p_no: questionNo });
  if (error) fail(error, "Removing the question");
}

/** Per student and list: parts answered, points earned (teachers only). */
export async function getStudentResults(
  taskIds: number[]
): Promise<{ taskId: number; userId: string; answered: number; earned: number; possible: number }[]> {
  await ensureAuth();
  if (taskIds.length === 0) return [];
  const { data, error } = await supabase
    .from("task_student_result")
    .select("task_id,user_id,answered,earned,possible")
    .in("task_id", taskIds);
  if (error) fail(error, "Loading results");
  return ((data ?? []) as { task_id: number; user_id: string; answered: number; earned: number; possible: number }[]).map((r) => ({
    taskId: r.task_id,
    userId: r.user_id,
    answered: Number(r.answered),
    earned: Number(r.earned),
    possible: Number(r.possible),
  }));
}

/** Every answer to a list, graded (teachers of the group only). */
export async function getTaskAnswers(taskId: number): Promise<TaskAnswer[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("task_answer_score")
    .select("user_id,part_id,response,correct,earned,points")
    .eq("task_id", taskId)
    .order("created_at");
  if (error) fail(error, "Loading answers");
  return ((data ?? []) as {
    user_id: string;
    part_id: number;
    response: { value?: string; choices?: string[] };
    correct: boolean;
    earned: number;
    points: number;
  }[]).map((r) => ({
    userId: r.user_id,
    partId: r.part_id,
    response: r.response,
    correct: r.correct,
    earned: Number(r.earned),
    points: r.points,
  }));
}
