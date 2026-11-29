// Teacher-moderated comments.
import type { Comment, ModerationStatus } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId } from "./common";

interface DbCommentRow {
  id: number;
  post_id: number;
  body: string;
  status: ModerationStatus;
  user_id: string;
  created_at: string;
}

function mapComment(r: DbCommentRow, myId: string): Comment {
  return {
    id: r.id,
    postId: r.post_id,
    body: r.body,
    status: r.status,
    mine: r.user_id === myId,
    authorName: null,
    createdAt: r.created_at,
  };
}

export async function getComments(postId: number): Promise<Comment[]> {
  await ensureAuth();
  const myId = await currentUserId();
  const { data, error } = await supabase
    .from("comment")
    .select("id,post_id,body,status,user_id,created_at")
    .eq("post_id", postId)
    .order("created_at", { ascending: true });
  if (error) return [];
  return ((data ?? []) as DbCommentRow[]).map((r) => mapComment(r, myId));
}

/** Post a comment. It lands as 'pending' — RLS forbids any other status on insert. */
export async function postComment(postId: number, tenantId: number, body: string): Promise<Comment | null> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("comment")
    .insert({ post_id: postId, tenant_id: tenantId, body })
    .select("id,post_id,body,status,user_id,created_at")
    .single();
  if (error) {
    console.warn("postComment:", error.message);
    return null;
  }
  return mapComment(data as DbCommentRow, data.user_id);
}

/** Teacher/staff moderation (RLS restricts the UPDATE to staff of the tenant). */
export async function moderateComment(id: number, status: "approved" | "rejected"): Promise<void> {
  await ensureAuth();
  const { error } = await supabase.from("comment").update({ status }).eq("id", id);
  if (error) console.warn("moderateComment:", error.message);
}
