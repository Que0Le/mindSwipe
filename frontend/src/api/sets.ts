// The library: my exercise lists and the templates, their questions.
import type { AnswerType, Choice, PartKey, QSet, Question, SetDraft, Visibility } from "../types";
import { asAnswerType } from "../answers";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId, fail } from "./common";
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
  await ensureAuth();
  const uid = await currentUserId();
  const { data, error } = await supabase.from("question_set").select(SET_COLS).order("title");
  if (error) fail(error, "Loading the library");
  return ((data ?? []) as unknown as DbSet[]).map((r) => toQSet(r, uid));
}

/** One set of the library; null when it is gone or not visible to the caller. */
export async function getSet(setId: number): Promise<QSet | null> {
  await ensureAuth();
  const uid = await currentUserId();
  const { data, error } = await supabase.from("question_set").select(SET_COLS).eq("id", setId).maybeSingle();
  if (error) fail(error, "Loading the list");
  return data ? toQSet(data as unknown as DbSet, uid) : null;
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

/** Who can find the list (owner only; the server refuses an unfinished list). */
export async function setVisibility(setId: number, visibility: Visibility): Promise<{ visibility: Visibility; publishedAt: string | null }> {
  await ensureAuth();
  const { data, error } = await supabase.rpc("set_visibility", { p_set: setId, p_visibility: visibility });
  if (error) fail(error, "Sharing the list");
  const r = data as { visibility: Visibility; published_at: string | null };
  return { visibility: r.visibility, publishedAt: r.published_at };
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
