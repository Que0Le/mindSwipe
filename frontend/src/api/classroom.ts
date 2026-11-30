// The classroom (Phase 3): groups, class logins, the library of sets, tasks.
// Keys never reach a student: they read task.content and get feedback from
// my_task_feedback() / submit_answers(), which only reveal answered parts.
import type {
  AnswerType,
  Choice,
  ClassGroup,
  Credentials,
  PartFeedback,
  PartKey,
  QSet,
  Question,
  RosterStudent,
  SetDraft,
  Task,
  TaskKind,
  TaskOverview,
  TaskPartStat,
  TaskQuestion,
} from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId } from "./common";

/** Turn a Postgres error into a sentence for the teacher. */
function fail(error: { message: string } | null, what: string): never {
  const msg = error?.message ?? "unknown error";
  throw new Error(msg.length < 140 ? msg : `${what} failed`);
}

// ---------------------------------------------------------------------------
// Groups and students
// ---------------------------------------------------------------------------

/** Groups the caller teaches, with student counts. */
export async function getMyGroups(): Promise<ClassGroup[]> {
  await ensureAuth();
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from("group_member")
    .select("subject, role, learning_group(id, tenant_id, name, kind)")
    .eq("user_id", uid)
    .neq("role", "student");
  if (error) fail(error, "Loading groups");
  const rows = (data ?? []) as unknown as {
    subject: string | null;
    learning_group: { id: number; tenant_id: number; name: string; kind: string } | null;
  }[];
  const groups = rows.filter((r) => r.learning_group);
  const ids = groups.map((r) => r.learning_group!.id);
  const counts = new Map<number, number>();
  if (ids.length) {
    const { data: members } = await supabase
      .from("group_member")
      .select("group_id")
      .in("group_id", ids)
      .eq("role", "student");
    for (const m of (members ?? []) as { group_id: number }[]) counts.set(m.group_id, (counts.get(m.group_id) ?? 0) + 1);
  }
  return groups
    .map((r) => ({
      id: r.learning_group!.id,
      tenantId: r.learning_group!.tenant_id,
      name: r.learning_group!.name,
      kind: r.learning_group!.kind,
      subject: r.subject,
      students: counts.get(r.learning_group!.id) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export async function createGroup(tenantId: number, name: string, kind: string, subject: string): Promise<number> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("create_group", {
    p_tenant: tenantId,
    p_name: name,
    p_kind: kind,
    p_subject: subject,
  });
  if (error) fail(error, "Creating the group");
  return data as number;
}

export async function renameGroup(groupId: number, name: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("learning_group").update({ name: name.trim() }).eq("id", groupId);
  if (error) fail(error, "Renaming the group");
}

export async function getRoster(groupId: number): Promise<RosterStudent[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("group_roster", { p_group: groupId });
  if (error) fail(error, "Loading students");
  return ((data ?? []) as { user_id: string; name: string; username: string | null; has_own_account: boolean }[]).map(
    (r) => ({ userId: r.user_id, name: r.name, username: r.username, hasOwnAccount: r.has_own_account })
  );
}

/** Students of the school who are not in this group yet. */
export async function getOtherStudents(tenantId: number, groupId: number): Promise<{ userId: string; name: string }[]> {
  await ensureAuth();
  const [all, inGroup] = await Promise.all([
    supabase.from("membership").select("user_id, display_name").eq("tenant_id", tenantId).eq("role", "student"),
    supabase.from("group_member").select("user_id").eq("group_id", groupId),
  ]);
  if (all.error) fail(all.error, "Loading students");
  const taken = new Set(((inGroup.data ?? []) as { user_id: string }[]).map((r) => r.user_id));
  return ((all.data ?? []) as { user_id: string; display_name: string | null }[])
    .filter((r) => !taken.has(r.user_id))
    .map((r) => ({ userId: r.user_id, name: r.display_name ?? "Student" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function addStudent(groupId: number, name: string): Promise<Credentials> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("add_student", { p_group: groupId, p_name: name });
  if (error) fail(error, "Adding the student");
  const d = data as { user_id: string; username: string; password: string; name: string };
  return { userId: d.user_id, username: d.username, password: d.password, name: d.name };
}

export async function addExistingStudent(groupId: number, userId: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("group_member").insert({ group_id: groupId, user_id: userId, role: "student" });
  if (error && error.code !== "23505") fail(error, "Adding the student");
}

export async function removeFromGroup(groupId: number, userId: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("group_member").delete().eq("group_id", groupId).eq("user_id", userId);
  if (error) fail(error, "Removing the student");
}

/** A class login for a student, or a new password for an existing one. */
export async function issueLogin(userId: string): Promise<Credentials> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("issue_login", { p_user: userId });
  if (error) fail(error, "Creating the login");
  const d = data as { user_id: string; username: string; password: string };
  return { userId: d.user_id, username: d.username, password: d.password };
}

export async function getGroupNote(groupId: number): Promise<string> {
  await ensureAuth();
  const { data } = await supabase.from("group_note").select("body").eq("group_id", groupId).maybeSingle();
  return (data?.body as string) ?? "";
}

export async function saveGroupNote(groupId: number, body: string): Promise<void> {
  await ensureAuth();
  const uid = await currentUserId();
  const { error } = await supabase
    .from("group_note")
    .upsert({ group_id: groupId, user_id: uid, body, updated_at: new Date().toISOString() });
  if (error) fail(error, "Saving the note");
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

interface DbSet {
  id: number;
  title: string;
  folder: string | null;
  description: string | null;
  pack_id: number | null;
  owner_id: string | null;
  version: number;
  cloned_from: number | null;
  cloned_version: number | null;
  updated_at: string;
  pack: { title: string } | null;
  question_set_item: { count: number }[];
}

/** Our templates and the caller's own sets. */
export async function getLibrary(): Promise<QSet[]> {
  await ensureAuth();
  const uid = await currentUserId();
  const { data, error } = await supabase
    .from("question_set")
    .select(
      "id,title,folder,description,pack_id,owner_id,version,cloned_from,cloned_version,updated_at,pack(title),question_set_item(count)"
    )
    .order("title");
  if (error) fail(error, "Loading the library");
  return ((data ?? []) as unknown as DbSet[]).map((r) => ({
    id: r.id,
    title: r.title,
    folder: r.folder,
    description: r.description,
    packId: r.pack_id,
    packTitle: r.pack?.title ?? null,
    mine: r.owner_id === uid,
    version: r.version,
    clonedFrom: r.cloned_from,
    clonedVersion: r.cloned_version,
    questionCount: r.question_set_item?.[0]?.count ?? 0,
    updatedAt: r.updated_at,
  }));
}

interface DbPart {
  id: number;
  position: number;
  prompt: string;
  answer_type: AnswerType;
  choices: Choice[] | null;
  key: PartKey | null;
  solution: string | null;
  points: number;
}

/** A set's questions with their parts and keys (teachers only, by RLS). */
export async function getSetQuestions(setId: number): Promise<Question[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("question_set_item")
    .select("position, question(id, text, topic, question_part(id,position,prompt,answer_type,choices,key,solution,points))")
    .eq("set_id", setId)
    .order("position");
  if (error) fail(error, "Loading the set");
  return ((data ?? []) as unknown as {
    question: { id: number; text: string; topic: string | null; question_part: DbPart[] } | null;
  }[])
    .filter((r) => r.question)
    .map((r) => ({
      id: r.question!.id,
      text: r.question!.text,
      topic: r.question!.topic ?? "",
      parts: [...r.question!.question_part]
        .sort((a, b) => a.position - b.position)
        .map((p) => ({
          id: p.id,
          prompt: p.prompt,
          answerType: p.answer_type,
          choices: Array.isArray(p.choices) ? p.choices : [],
          key: p.key ?? {},
          solution: p.solution ?? "",
          points: p.points,
        })),
    }));
}

/** Save the whole set from the editor; returns its id. */
export async function saveSet(tenantId: number, draft: SetDraft): Promise<number> {
  await ensureAuth();
  const payload = {
    id: draft.id ?? null,
    tenant_id: tenantId,
    title: draft.title,
    folder: draft.folder,
    description: draft.description,
    questions: draft.questions.map((q) => ({
      id: q.id ?? null,
      text: q.text,
      topic: q.topic,
      parts: q.parts.map((p) => ({
        id: p.id ?? null,
        prompt: p.prompt,
        answer_type: p.answerType,
        choices: p.answerType === "number" ? [] : p.choices,
        key:
          p.answerType === "number"
            ? { value: (p.key.value ?? "").trim(), ...(p.key.tolerance?.trim() ? { tolerance: p.key.tolerance.trim() } : {}) }
            : { correct: p.key.correct ?? [] },
        solution: p.solution,
        points: p.points,
      })),
    })),
  };
  const { data, error } = await supabase.rpc("save_set", { p: payload });
  if (error) fail(error, "Saving the set");
  return data as number;
}

export async function deleteSet(setId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("delete_set", { p_set: setId });
  if (error) fail(error, "Deleting the set");
}

export async function cloneSet(setId: number, tenantId: number): Promise<number> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("clone_set", { p_set: setId, p_tenant: tenantId });
  if (error) fail(error, "Copying the set");
  return data as number;
}

export async function refreshClone(setId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("refresh_clone", { p_set: setId });
  if (error) fail(error, "Updating the copy");
}

export async function setFromQuestions(tenantId: number, title: string, questionIds: number[]): Promise<number> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("set_from_questions", {
    p_tenant: tenantId,
    p_title: title,
    p_questions: questionIds,
  });
  if (error) fail(error, "Saving the set");
  return data as number;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

interface DbTask {
  id: number;
  group_id: number;
  set_id: number | null;
  title: string;
  kind: TaskKind;
  starts_at: string;
  due_at: string | null;
  topics: string[] | null;
  total_points: number;
  content: { questions?: TaskQuestion[] } | null;
  created_at: string;
  learning_group?: { name: string } | null;
}

const TASK_COLS = "id,group_id,set_id,title,kind,starts_at,due_at,topics,total_points,content,created_at,learning_group(name)";

function mapTask(r: DbTask): Task {
  return {
    id: r.id,
    groupId: r.group_id,
    groupName: r.learning_group?.name ?? null,
    setId: r.set_id,
    title: r.title,
    kind: r.kind,
    startsAt: r.starts_at,
    dueAt: r.due_at,
    topics: r.topics ?? [],
    totalPoints: r.total_points,
    questions: r.content?.questions ?? [],
    createdAt: r.created_at,
  };
}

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

export async function getTaskOverviews(taskIds: number[]): Promise<Map<number, TaskOverview>> {
  await ensureAuth();
  const out = new Map<number, TaskOverview>();
  if (taskIds.length === 0) return out;
  const { data, error } = await supabase.from("task_overview").select("*").in("task_id", taskIds);
  if (error) fail(error, "Loading results");
  for (const r of (data ?? []) as {
    task_id: number;
    students: number;
    parts: number;
    started: number;
    finished: number;
    earned: number;
    possible: number;
  }[]) {
    out.set(r.task_id, {
      taskId: r.task_id,
      students: r.students,
      parts: r.parts,
      started: r.started,
      finished: r.finished,
      earned: Number(r.earned),
      possible: Number(r.possible),
    });
  }
  return out;
}

export async function getTaskPartStats(taskId: number): Promise<TaskPartStat[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("task_part_stats")
    .select("part_id,question_no,label,answer_type,key,points,answers,correct")
    .eq("task_id", taskId)
    .order("question_no")
    .order("label");
  if (error) fail(error, "Loading results");
  return ((data ?? []) as {
    part_id: number;
    question_no: number;
    label: string;
    answer_type: AnswerType;
    key: PartKey;
    points: number;
    answers: number;
    correct: number;
  }[]).map((r) => ({
    partId: r.part_id,
    questionNo: r.question_no,
    label: r.label,
    answerType: r.answer_type,
    key: r.key ?? {},
    points: r.points,
    answers: r.answers,
    correct: r.correct,
  }));
}

/** Fix a key in a handed-out task; every answer is regraded. */
export async function updateTaskKey(taskId: number, partId: number, key: PartKey): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("task_key").update({ key }).eq("task_id", taskId).eq("part_id", partId);
  if (error) fail(error, "Saving the answer");
}

export async function updateTask(taskId: number, patch: { title?: string; dueAt?: string | null }): Promise<void> {
  await ensureAuth();
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.dueAt !== undefined) row.due_at = patch.dueAt;
  const { error } = await supabase.from("task").update(row).eq("id", taskId);
  if (error) fail(error, "Saving the task");
}

export async function deleteTask(taskId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("task").delete().eq("id", taskId);
  if (error) fail(error, "Deleting the task");
}

// ---------------------------------------------------------------------------
// Student side
// ---------------------------------------------------------------------------

/** Tasks the student can see (started, in their groups), with how many parts
 *  they have answered. */
export async function getMyTasks(): Promise<{ task: Task; answered: number; parts: number }[]> {
  await ensureAuth();
  const uid = await currentUserId();
  if (!uid) return [];
  const [tasks, answers] = await Promise.all([
    supabase.from("task").select(TASK_COLS).order("starts_at", { ascending: false }).limit(50),
    supabase.from("task_answer").select("task_id").eq("user_id", uid),
  ]);
  if (tasks.error) return [];
  const count = new Map<number, number>();
  for (const a of (answers.data ?? []) as { task_id: number }[]) count.set(a.task_id, (count.get(a.task_id) ?? 0) + 1);
  return ((tasks.data ?? []) as unknown as DbTask[]).map((r) => {
    const task = mapTask(r);
    const parts = task.questions.reduce((n, q) => n + q.parts.length, 0);
    return { task, answered: count.get(task.id) ?? 0, parts };
  });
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
