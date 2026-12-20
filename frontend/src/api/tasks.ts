// Lists handed out to a class (tasks): creating, editing, results.
// Keys never reach a student: see student.ts.
import type { PartKey, SetDraft, Task, TaskKind, TaskOverview, TaskAnswer } from "../types";
import { asAnswerType } from "../answers";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { query, queryRows, rpc } from "./common";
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
  return rpc<number>(
    "create_task",
    {
      p_set: input.setId,
      p_group: input.groupId,
      p_kind: input.kind,
      p_title: input.title,
      p_starts_at: input.startsAt,
      p_due_at: input.dueAt,
    },
    "Assigning"
  );
}

/** Which list went to which group when: no content (for counts and "used recently"). */
export async function getListUse(groupIds: number[]): Promise<{ groupId: number; setId: number | null; createdAt: string }[]> {
  if (groupIds.length === 0) return [];
  const rows = await queryRows<{ group_id: number; set_id: number | null; created_at: string }>(
    () => supabase.from("task").select("group_id,set_id,created_at").in("group_id", groupIds),
    "Loading lists"
  );
  return rows.map((r) => ({
    groupId: r.group_id,
    setId: r.set_id,
    createdAt: r.created_at,
  }));
}

/** Tasks of some groups (teacher), newest first. */
export async function getGroupTasks(groupIds: number[]): Promise<Task[]> {
  if (groupIds.length === 0) return [];
  const rows = await queryRows<DbTask>(
    () => supabase.from("task").select(TASK_COLS).in("group_id", groupIds).order("starts_at", { ascending: false }),
    "Loading tasks"
  );
  return rows.map(mapTask);
}

/** Per list of a group, everyone together: how many are done, points, and
 *  how many answers there are. No names. */
export async function getTaskOverviews(groupId: number): Promise<Map<number, TaskOverview>> {
  type Row = { task_id: number; students: number; finished: number; earned: number; possible: number; answers: number };
  const rows = await queryRows<Row>(
    () => supabase.from("task_overview").select("task_id,students,finished,earned,possible,answers").eq("group_id", groupId),
    "Loading results"
  );
  return new Map(
    rows.map((r) => [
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
export const setTaskArchived = (taskId: number, archived: boolean) =>
  query<void>(
    () => supabase.from("task").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", taskId),
    archived ? "Archiving the list" : "Restoring the list"
  );

/** A new due date: later than now reopens a closed list. */
export const setTaskDue = (taskId: number, dueAt: string) =>
  query<void>(() => supabase.from("task").update({ due_at: dueAt }).eq("id", taskId), "Changing the due date");

/** Hand out a list that was copied into a new group. */
export const handOutTask = (taskId: number, startsAt: string, dueAt: string | null) =>
  query<void>(() => supabase.from("task").update({ starts_at: startsAt, due_at: dueAt }).eq("id", taskId), "Handing out the list");

export const deleteTask = (taskId: number) =>
  query<void>(() => supabase.from("task").delete().eq("id", taskId), "Removing the list");

/** The keys and solutions of a handed-out list, by part id (teachers only). */
export async function getTaskKeys(taskId: number): Promise<Map<number, { key: PartKey; solution: string }>> {
  const rows = await queryRows<{ part_id: number; key: PartKey; solution: string | null }>(
    () => supabase.from("task_key").select("part_id,key,solution").eq("task_id", taskId),
    "Loading the answers"
  );
  return new Map(
    rows.map((k) => [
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
export function editTask(taskId: number, draft: SetDraft): Promise<void> {
  const payload = {
    title: draft.title,
    questions: draft.questions.map((q) => ({
      id: q.id ?? null,
      text: q.text,
      parts: q.parts.map(partPayload),
    })),
  };
  return rpc("edit_task", { p_task: taskId, p: payload }, "Saving the list");
}

export const removeTaskQuestion = (taskId: number, questionNo: number) =>
  rpc("remove_task_question", { p_task: taskId, p_no: questionNo }, "Removing the question");

/** Per student and list: parts answered, points earned (teachers only). */
export async function getStudentResults(
  taskIds: number[]
): Promise<{ taskId: number; userId: string; answered: number; earned: number; possible: number }[]> {
  if (taskIds.length === 0) return [];
  const rows = await queryRows<{ task_id: number; user_id: string; answered: number; earned: number; possible: number }>(
    () => supabase.from("task_student_result").select("task_id,user_id,answered,earned,possible").in("task_id", taskIds),
    "Loading results"
  );
  return rows.map((r) => ({
    taskId: r.task_id,
    userId: r.user_id,
    answered: Number(r.answered),
    earned: Number(r.earned),
    possible: Number(r.possible),
  }));
}

/** Every answer to a list, graded (teachers of the group only). */
export async function getTaskAnswers(taskId: number): Promise<TaskAnswer[]> {
  const rows = await queryRows<{
    user_id: string;
    part_id: number;
    response: { value?: string; choices?: string[] };
    correct: boolean;
    earned: number;
    points: number;
  }>(
    () =>
      supabase
        .from("task_answer_score")
        .select("user_id,part_id,response,correct,earned,points")
        .eq("task_id", taskId)
        .order("created_at"),
    "Loading answers"
  );
  return rows.map((r) => ({
    userId: r.user_id,
    partId: r.part_id,
    response: r.response,
    correct: r.correct,
    earned: Number(r.earned),
    points: r.points,
  }));
}
