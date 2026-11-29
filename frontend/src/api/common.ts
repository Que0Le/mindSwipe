// Row shapes and mappers shared by the API modules.
import type { Playlist, Post } from "../types";
import { supabase } from "../supabase";

/** The signed-in user's id from the locally cached session ("" if none). Reads
 *  the session rather than hitting /auth/v1/user, so callers stay single-round-trip. */
export async function currentUserId(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.user?.id ?? "";
}

// Columns we read for a card. Exercise mode ships the answer for instant grading.
export const POST_COLS =
  "id,public_id,subject,topic,difficulty,locale,question_type,prompt,choices,answer,detail,content_version,created_at";

export interface DbPost {
  id: number;
  public_id: string;
  subject: string | null;
  topic: string | null;
  difficulty: number | null;
  locale: string | null;
  question_type: string;
  prompt: string;
  choices: { id: string; text: string }[] | null;
  answer: { correct: string[]; explanation: string } | null;
  detail: Record<string, string | null> | null;
  content_version: number | null;
  created_at: string | null;
}

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function composeDetailHtml(detail: DbPost["detail"]): string {
  if (!detail) return "";
  const parts: string[] = [];
  if (detail.more_info) parts.push(`<p><strong>Hintergrund.</strong> ${esc(detail.more_info)}</p>`);
  if (detail.example) parts.push(`<p><strong>Beispiel.</strong> ${esc(detail.example)}</p>`);
  if (detail.open_question)
    parts.push(`<p class="open-q"><strong>Denkanstoß.</strong> ${esc(detail.open_question)}</p>`);
  if (detail.reference) parts.push(`<p class="ref"><em>${esc(detail.reference)}</em></p>`);
  return parts.join("");
}

export function mapPost(r: DbPost): Post {
  return {
    id: r.id,
    publicId: r.public_id,
    kind: "text",
    topic: r.topic ?? "",
    difficulty: r.difficulty ?? 0,
    questionType: r.question_type === "mcq" ? "mcq" : "reading",
    prompt: r.prompt ?? "",
    bodyHtml: "",
    choices: Array.isArray(r.choices) ? r.choices : [],
    answer: r.answer ?? { correct: [], explanation: "" },
    detailHtml: composeDetailHtml(r.detail),
    tags: r.subject ? [r.subject] : [],
    likeCount: 0,
    createdAt: r.created_at ?? "",
  };
}

export interface DbPlaylistRow {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  created_by: string | null;
  visibility: "tenant" | "public" | string;
  color: string | null;
  playlist_item: { count: number }[];
}

export function mapPlaylistRow(r: DbPlaylistRow): Playlist {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    count: r.playlist_item?.[0]?.count ?? 0,
    createdBy: r.created_by,
    visibility: r.visibility === "public" ? "public" : "tenant",
    color: r.color,
  };
}

export const PLAYLIST_COLS = "id,slug,title,description,created_by,visibility,color,playlist_item(count)";
