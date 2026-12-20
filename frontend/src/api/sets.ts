// The library: my exercise lists and the templates, their questions.
import type { AnswerType, Choice, PartKey, QSet, Question, SetDraft, Visibility } from "../types";
import { asAnswerType } from "../answers";
import { supabase } from "../supabase";
import { currentUserId, query, queryRows, rpc } from "./common";
import { partPayload } from "./rows";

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
  visibility: Visibility;
  published_at: string | null;
  pack: { title: string } | null;
  question_set_item: { count: number }[];
}

const SET_COLS =
  "id,title,folder,description,tags,subject,pack_id,owner_id,version,cloned_from,cloned_version,updated_at,visibility,published_at,pack(title),question_set_item(count)";

function toQSet(r: DbSet, uid: string | null): QSet {
  return {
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
    visibility: r.visibility ?? "private",
    publishedAt: r.published_at,
  };
}

/** Our templates and the caller's own sets. */
export async function getLibrary(): Promise<QSet[]> {
  const uid = await currentUserId();
  const rows = await queryRows<DbSet>(() => supabase.from("question_set").select(SET_COLS).order("title"), "Loading the library");
  return rows.map((r) => toQSet(r, uid));
}

/** One set of the library; null when it is gone or not visible to the caller. */
export async function getSet(setId: number): Promise<QSet | null> {
  const uid = await currentUserId();
  const r = await query<DbSet | null>(
    () => supabase.from("question_set").select(SET_COLS).eq("id", setId).maybeSingle(),
    "Loading the list"
  );
  return r ? toQSet(r, uid) : null;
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
  const rows = await queryRows<{
    question: { id: number; text: string; topic: string | null; question_part: DbPart[] } | null;
  }>(
    () =>
      supabase
        .from("question_set_item")
        .select("position, question(id, text, topic, question_part(id,position,prompt,answer_type,choices,key,solution,points))")
        .eq("set_id", setId)
        .order("position"),
    "Loading the set"
  );
  return rows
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

/** Save the whole set from the editor; returns its id. */
export function saveSet(tenantId: number, draft: SetDraft): Promise<number> {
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
  return rpc<number>("save_set", { p: payload }, "Saving the set");
}

/** Who can find the list (owner only; the server refuses an unfinished list). */
export async function setVisibility(setId: number, visibility: Visibility): Promise<{ visibility: Visibility; publishedAt: string | null }> {
  const r = await rpc<{ visibility: Visibility; published_at: string | null }>(
    "set_visibility",
    { p_set: setId, p_visibility: visibility },
    "Sharing the list"
  );
  return { visibility: r.visibility, publishedAt: r.published_at };
}

export const deleteSet = (setId: number) => rpc("delete_set", { p_set: setId }, "Deleting the set");

export const cloneSet = (setId: number, tenantId: number) =>
  rpc<number>("clone_set", { p_set: setId, p_tenant: tenantId }, "Copying the set");

export const refreshClone = (setId: number) => rpc("refresh_clone", { p_set: setId }, "Updating the copy");

export const setFromQuestions = (tenantId: number, title: string, questionIds: number[]) =>
  rpc<number>("set_from_questions", { p_tenant: tenantId, p_title: title, p_questions: questionIds }, "Saving the set");

/** Copy picked questions onto the end of one of my lists; returns how many. */
export const addToSet = (setId: number, questionIds: number[]) =>
  rpc<number>("add_to_set", { p_set: setId, p_questions: questionIds }, "Adding the questions");
