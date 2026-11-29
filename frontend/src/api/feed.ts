// Cards: the feed engine, deep links and topics.
import type { FeedPage, FeedSource, Post } from "../types";
import { supabase } from "../supabase";
import { POST_COLS, DbPost, mapPost } from "./common";

interface FeedParams {
  source: FeedSource;
  cursor?: number;
  limit?: number;
}

const REVIEW_SESSION = 20;

/**
 * The one feed engine. Large open-ended sources (all / topic / random) are
 * keyset-paginated (id > cursor); bounded curated sources (playlist / assignment)
 * return their whole set in one page.
 */
export async function getFeed({ source, cursor = 0, limit = 8 }: FeedParams): Promise<FeedPage> {
  if (source.type === "playlist") {
    const { data, error } = await supabase
      .from("playlist_item")
      .select(`position, post:post(${POST_COLS},status)`)
      .eq("playlist_id", source.playlistId)
      .order("position", { ascending: true });
    if (error) throw error;
    // Deliver approved cards only — a curator may add a card that later leaves
    // 'approved', and post_read returns drafts to staff, so pin it here too.
    const items = ((data ?? []) as unknown as { post: (DbPost & { status: string }) | null }[])
      .map((r) => r.post)
      .filter((p): p is DbPost & { status: string } => !!p && p.status === "approved")
      .map(mapPost);
    return { items, nextCursor: null, hasMore: false };
  }

  if (source.type === "review") {
    // my_review (migration 0018) is the caller's schedule; most overdue first.
    const { data: due, error: dueErr } = await supabase
      .from("my_review")
      .select("post_id")
      .eq("is_due", true)
      .order("due_on", { ascending: true })
      .order("post_id", { ascending: true })
      .limit(REVIEW_SESSION);
    if (dueErr) throw dueErr;
    const postIds = ((due ?? []) as { post_id: number }[]).map((r) => r.post_id);
    if (postIds.length === 0) return { items: [], nextCursor: null, hasMore: false };
    const { data, error } = await supabase
      .from("post")
      .select(POST_COLS)
      .in("id", postIds)
      .eq("status", "approved");
    if (error) throw error;
    const byId = new Map(((data ?? []) as unknown as DbPost[]).map((p) => [p.id, p]));
    const items = postIds.flatMap((id) => (byId.has(id) ? [mapPost(byId.get(id)!)] : []));
    return { items, nextCursor: null, hasMore: false };
  }

  if (source.type === "assignment") {
    // assignment_post is a view (no FK), so PostgREST can't embed the post here;
    // fetch the ids, then the cards. Both sets are small (one assignment).
    const { data: idRows, error: idErr } = await supabase
      .from("assignment_post")
      .select("post_id")
      .eq("assignment_id", source.assignmentId);
    if (idErr) throw idErr;
    const postIds = ((idRows ?? []) as { post_id: number }[]).map((r) => r.post_id);
    if (postIds.length === 0) return { items: [], nextCursor: null, hasMore: false };
    const { data, error } = await supabase
      .from("post")
      .select(POST_COLS)
      .in("id", postIds)
      .eq("status", "approved")
      .order("id", { ascending: true });
    if (error) throw error;
    return { items: ((data ?? []) as unknown as DbPost[]).map(mapPost), nextCursor: null, hasMore: false };
  }

  // Open-ended: keyset pagination over approved posts. post_read now also returns
  // the caller's own drafts + (for staff) the tenant review queue, so the feed
  // must pin status explicitly or an author/teacher would see pending cards here.
  let query = supabase
    .from("post")
    .select(POST_COLS)
    .eq("status", "approved")
    .gt("id", cursor)
    .order("id", { ascending: true })
    .limit(limit + 1);
  if (source.type === "topic") query = query.eq("topic", source.topic);
  if (source.type === "random") {
    if (source.topics.length === 0) return { items: [], nextCursor: null, hasMore: false };
    query = query.in("topic", source.topics);
  }

  const { data, error } = await query;
  if (error) throw error;
  const rows = (data ?? []) as unknown as DbPost[];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = page.length ? page[page.length - 1].id : null;
  return { items: page.map(mapPost), nextCursor, hasMore };
}

/** A card by its opaque public id (deep links). */
export async function getPostByPublicId(pid: string): Promise<Post | null> {
  const { data, error } = await supabase
    .from("post")
    .select(POST_COLS)
    .eq("public_id", pid)
    .eq("status", "approved")
    .maybeSingle();
  if (error || !data) return null;
  return mapPost(data as unknown as DbPost);
}

/** Topics with counts (the topic_count view), optionally filtered by a query. */
export async function getTopics(q?: string): Promise<{ topic: string; count: number }[]> {
  let query = supabase.from("topic_count").select("topic,count").order("count", { ascending: false });
  if (q && q.trim()) query = query.ilike("topic", `%${q.trim()}%`);
  const { data, error } = await query.limit(200);
  if (error) return [];
  return (data ?? []) as { topic: string; count: number }[];
}
