// The classroom (Phase 3): groups, class logins, the library of sets, tasks.
// Keys never reach a student: they read task.content and get feedback from
// my_task_feedback() / submit_answers(), which only reveal answered parts.
import type {
  AnswerType,
  Choice,
  ClassGroup,
  Credentials,
  GroupPerson,
  PartFeedback,
  PartKey,
  QPart,
  QSet,
  Question,
  SetDraft,
  Task,
  TaskKind,
  TaskOverview,
  TaskAnswer,
  TaskQuestion,
} from "../types";
import { asAnswerType } from "../answers";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId } from "./common";

/** Number of answer fields in a list. */
export function partCount(questions: { parts: unknown[] }[]): number {
  return questions.reduce((n, q) => n + q.parts.length, 0);
}

/** Turn a Postgres error into a sentence for the teacher. */
function fail(error: { message: string } | null, what: string): never {
  const msg = error?.message ?? "unknown error";
  throw new Error(msg.length < 140 ? msg : `${what} failed`);
}

// ---------------------------------------------------------------------------
// Groups and students
// ---------------------------------------------------------------------------

/** Groups the caller teaches, with student counts. */
/** "7A · 2026/27": a group's name with its period. */
export function groupLabel(g: { name: string; period: string | null }): string {
  return g.period ? `${g.name} · ${g.period}` : g.name;
}

interface DbGroup {
  id: number;
  tenant_id: number;
  name: string;
  kind: string;
  period: string | null;
  archived_at: string | null;
  previous_id: number | null;
}

/** The groups I teach, archived ones included, with the year before and after. */
export async function getMyGroups(): Promise<ClassGroup[]> {
  await ensureAuth();
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from("group_member")
    .select("subjects, role, learning_group(id, tenant_id, name, kind, period, archived_at, previous_id)")
    .eq("user_id", uid)
    .neq("role", "student");
  if (error) fail(error, "Loading groups");
  const rows = ((data ?? []) as unknown as { subjects: string[] | null; learning_group: DbGroup | null }[]).filter(
    (r) => r.learning_group
  );
  const ids = rows.map((r) => r.learning_group!.id);
  const counts = new Map<number, number>();
  const linked = new Map<number, DbGroup>(); // groups before and after mine
  if (ids.length) {
    const prevIds = rows.map((r) => r.learning_group!.previous_id).filter((x): x is number => x != null);
    const [{ data: members }, { data: links }] = await Promise.all([
      supabase.from("group_member").select("group_id").in("group_id", ids).eq("role", "student"),
      supabase
        .from("learning_group")
        .select("id, tenant_id, name, kind, period, archived_at, previous_id")
        .or(`previous_id.in.(${ids.join(",")})${prevIds.length ? `,id.in.(${prevIds.join(",")})` : ""}`),
    ]);
    for (const m of (members ?? []) as { group_id: number }[]) counts.set(m.group_id, (counts.get(m.group_id) ?? 0) + 1);
    for (const g of (links ?? []) as DbGroup[]) linked.set(g.id, g);
  }
  const link = (g: DbGroup | undefined) => (g ? { id: g.id, label: groupLabel(g) } : null);
  return rows
    .map(({ subjects, learning_group: g }) => ({
      id: g!.id,
      tenantId: g!.tenant_id,
      name: g!.name,
      kind: g!.kind,
      subjects: subjects ?? [],
      students: counts.get(g!.id) ?? 0,
      period: g!.period,
      archivedAt: g!.archived_at,
      previous: g!.previous_id != null ? link(linked.get(g!.previous_id)) : null,
      next: link([...linked.values()].find((x) => x.previous_id === g!.id)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export async function renameGroup(groupId: number, name: string, period: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("rename_group", { p_group: groupId, p_name: name, p_period: period });
  if (error) fail(error, "Renaming the group");
}

/** The subjects I teach in a group. */
export async function setMySubjects(groupId: number, subjects: string[]): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("set_my_subjects", { p_group: groupId, p_subjects: subjects });
  if (error) fail(error, "Saving your subjects");
}

/** Archive a group. `readable`: students can still look at its lists, closed. */
export async function archiveGroup(groupId: number, readable: boolean): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("archive_group", { p_group: groupId, p_readable: readable });
  if (error) fail(error, "Archiving the group");
}

export async function restoreGroup(groupId: number): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("restore_group", { p_group: groupId });
  if (error) fail(error, "Restoring the group");
}

/** The group's next school year: a new group (its id is returned); the old one is archived. */
export async function newSchoolYear(
  groupId: number,
  input: { name: string; period: string; students: string[]; tasks: number[]; readable: boolean }
): Promise<number> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("new_school_year", {
    p_group: groupId,
    p_name: input.name,
    p_period: input.period,
    p_students: input.students,
    p_tasks: input.tasks,
    p_readable: input.readable,
  });
  if (error) fail(error, "Starting the new school year");
  return data as number;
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

/** Teachers and students of a group (its teachers only). */
export async function getGroupPeople(groupId: number): Promise<GroupPerson[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("group_people", { p_group: groupId });
  if (error) fail(error, "Loading members");
  return ((data ?? []) as { user_id: string; name: string; role: "student" | "teacher"; username: string | null; has_own_account: boolean }[]).map(
    (r) => ({ userId: r.user_id, name: r.name, role: r.role, username: r.username, hasOwnAccount: r.has_own_account })
  );
}

/** People of the school who could join this group. */
export async function getAddablePeople(groupId: number): Promise<{ userId: string; name: string; role: "student" | "teacher" }[]> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("addable_people", { p_group: groupId });
  if (error) fail(error, "Loading people");
  return ((data ?? []) as { user_id: string; name: string; role: "student" | "teacher" }[]).map((r) => ({
    userId: r.user_id,
    name: r.name,
    role: r.role,
  }));
}

export async function addGroupMember(groupId: number, userId: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("add_group_member", { p_group: groupId, p_user: userId });
  if (error) fail(error, "Adding");
}

/** Out of the class; the account and its answers stay. */
export async function removeGroupMember(groupId: number, userId: string): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.rpc("remove_group_member", { p_group: groupId, p_user: userId });
  if (error) fail(error, "Removing");
}

export async function addStudent(groupId: number, name: string): Promise<Credentials> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("add_student", { p_group: groupId, p_name: name });
  if (error) fail(error, "Adding the student");
  const d = data as { user_id: string; username: string; password: string; name: string };
  return { userId: d.user_id, username: d.username, password: d.password, name: d.name };
}

/** A class login for a student, or a new password for an existing one. */
export async function issueLogin(userId: string): Promise<Credentials> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("issue_login", { p_user: userId });
  if (error) fail(error, "Creating the login");
  const d = data as { user_id: string; username: string; password: string };
  return { userId: d.user_id, username: d.username, password: d.password };
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

interface DbSet {
  id: number;
  title: string;
  folder: string | null;
  description: string | null;
  tags: string[] | null;
  subject: string | null;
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
      "id,title,folder,description,tags,subject,pack_id,owner_id,version,cloned_from,cloned_version,updated_at,pack(title),question_set_item(count)"
    )
    .order("title");
  if (error) fail(error, "Loading the library");
  return ((data ?? []) as unknown as DbSet[]).map((r) => ({
    id: r.id,
    title: r.title,
    folder: r.folder,
    description: r.description,
    tags: r.tags ?? [],
    subject: r.subject,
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
          answerType: asAnswerType(p.answer_type),
          choices: Array.isArray(p.choices) ? p.choices : [],
          key: p.key ?? {},
          solution: p.solution ?? "",
          points: p.points,
        })),
    }));
}

/** Only the key fields of the part's type, tidied. */
function keyPayload(p: QPart): PartKey {
  const k = p.key;
  if (p.answerType === "number")
    return { value: (k.value ?? "").trim(), ...(k.tolerance?.trim() ? { tolerance: k.tolerance.trim() } : {}) };
  if (p.answerType === "text")
    return {
      accepted: (k.accepted ?? []).map((a) => a.trim()).filter((a) => a !== ""),
      ...(k.match_case ? { match_case: true } : {}),
    };
  return { correct: k.correct ?? [] };
}

/** A part as the save_set / edit_task functions take it. */
function partPayload(p: QPart) {
  return {
    id: p.id ?? null,
    prompt: p.prompt,
    answer_type: p.answerType,
    choices: p.answerType === "choice" ? p.choices : [],
    key: keyPayload(p),
    solution: p.solution,
    points: p.points,
  };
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
    tags: draft.tags,
    subject: draft.subject,
    questions: draft.questions.map((q) => ({
      id: q.id ?? null,
      text: q.text,
      topic: q.topic,
      parts: q.parts.map(partPayload),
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

/** Copy picked questions onto the end of one of my lists; returns how many. */
export async function addToSet(setId: number, questionIds: number[]): Promise<number> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("add_to_set", { p_set: setId, p_questions: questionIds });
  if (error) fail(error, "Adding the questions");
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
  starts_at: string | null;
  due_at: string | null;
  subject?: string | null;
  topics: string[] | null;
  total_points: number;
  content: { questions?: TaskQuestion[] } | null;
  modified?: boolean;
  archived_at?: string | null;
  created_at: string;
  learning_group?: { name: string } | null;
}

const TASK_COLS =
  "id,group_id,set_id,title,kind,starts_at,due_at,subject,topics,total_points,content,modified,archived_at,created_at,learning_group(name)";

function mapTask(r: DbTask): Task {
  return {
    id: r.id,
    groupId: r.group_id,
    groupName: r.learning_group?.name ?? null,
    setId: r.set_id,
    title: r.title,
    kind: r.kind,
    startsAt: r.starts_at,
    subject: r.subject ?? null,
    dueAt: r.due_at,
    topics: r.topics ?? [],
    totalPoints: r.total_points,
    questions: r.content?.questions ?? [],
    modified: r.modified ?? false,
    archivedAt: r.archived_at ?? null,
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

// ---------------------------------------------------------------------------
// Student side
// ---------------------------------------------------------------------------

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
