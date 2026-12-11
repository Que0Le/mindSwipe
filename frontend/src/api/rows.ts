// Row shapes and payloads the classroom modules share; not part of the
// api surface (index.ts does not re-export this file).
import type { PartKey, QPart, Task, TaskKind, TaskQuestion } from "../types";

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
export function partPayload(p: QPart) {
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


export interface DbTask {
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

export const TASK_COLS =
  "id,group_id,set_id,title,kind,starts_at,due_at,subject,topics,total_points,content,modified,archived_at,created_at,learning_group(name)";

export function mapTask(r: DbTask): Task {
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
