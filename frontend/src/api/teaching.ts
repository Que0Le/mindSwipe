// Class and content analytics for staff.
import type { CardInsight, ClassTopic, StudentEffort, StudentTopic, Role } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId } from "./common";

/** Per-card content analytics for a playlist: difficulty, time, distractors.
 *  RLS scopes the aggregates to attempts the caller may read (their own context). */
export async function getPlaylistInsights(playlistId: number): Promise<CardInsight[]> {
  await ensureAuth();
  const { data: items } = await supabase
    .from("playlist_item")
    .select(`position, post:post(id,prompt,choices)`)
    .eq("playlist_id", playlistId)
    .order("position", { ascending: true });
  const cards = ((items ?? []) as unknown as {
    position: number;
    post: { id: number; prompt: string; choices: { id: string; text: string }[] } | null;
  }[]).filter((r) => r.post);
  const postIds = cards.map((r) => (r.post as { id: number }).id);
  if (postIds.length === 0) return [];

  const [diffRes, distRes] = await Promise.all([
    supabase
      .from("playlist_difficulty")
      .select("post_id,attempts,students,correct_rate,median_ms")
      .eq("playlist_id", playlistId),
    supabase.from("card_distractors").select("post_id,choice_id,pick_rate,is_correct").in("post_id", postIds),
  ]);

  const diffMap = new Map<number, { attempts: number; students: number; correct_rate: number | null; median_ms: number | null }>();
  for (const d of (diffRes.data ?? []) as { post_id: number; attempts: number; students: number; correct_rate: number | null; median_ms: number | null }[]) {
    diffMap.set(d.post_id, d);
  }
  const distMap = new Map<number, { choice_id: string; pick_rate: number; is_correct: boolean }[]>();
  for (const d of (distRes.data ?? []) as { post_id: number; choice_id: string; pick_rate: number; is_correct: boolean }[]) {
    const arr = distMap.get(d.post_id) ?? [];
    arr.push(d);
    distMap.set(d.post_id, arr);
  }

  return cards.map((r) => {
    const post = r.post as { id: number; prompt: string; choices: { id: string; text: string }[] };
    const dm = diffMap.get(post.id);
    const text = new Map(post.choices.map((c) => [c.id, c.text]));
    const distractors = (distMap.get(post.id) ?? [])
      .map((x) => ({ choiceId: x.choice_id, text: text.get(x.choice_id) ?? x.choice_id, pickRate: x.pick_rate, isCorrect: x.is_correct }))
      .sort((a, b) => b.pickRate - a.pickRate);
    return {
      postId: post.id,
      position: r.position,
      prompt: post.prompt,
      attempts: dm?.attempts ?? 0,
      students: dm?.students ?? 0,
      correctRate: dm?.correct_rate ?? null,
      medianMs: dm?.median_ms ?? null,
      distractors,
    };
  });
}

/** Per-student effort × outcome for the teacher dashboard (RLS: staff only). */
export async function getStudentEffort(tenantId: number): Promise<StudentEffort[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("student_effort")
    .select("user_id,display_name,role,answered,accuracy,median_ms,last_at")
    .eq("tenant_id", tenantId)
    .order("display_name");
  if (error) return [];
  return ((data ?? []) as {
    user_id: string;
    display_name: string | null;
    role: Role;
    answered: number;
    accuracy: number | null;
    median_ms: number | null;
    last_at: string | null;
  }[]).map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    role: r.role,
    answered: r.answered,
    accuracy: r.accuracy,
    medianMs: r.median_ms,
    lastAt: r.last_at,
  }));
}

/** Subjects the current teacher teaches (for the dashboard's subject lens). */
export async function getTeacherSubjects(): Promise<string[]> {
  await ensureAuth();
  const uid = await currentUserId();
  if (!uid) return [];
  const { data } = await supabase.from("group_member").select("subject").eq("user_id", uid).not("subject", "is", null);
  const set = new Set<string>();
  for (const r of (data ?? []) as { subject: string | null }[]) if (r.subject) set.add(r.subject);
  return [...set].sort();
}

/** Per-student effort for one subject (client left-merges onto the full roster). */
export async function getStudentSubjectEffort(
  tenantId: number,
  subject: string
): Promise<Record<string, { answered: number; accuracy: number | null; medianMs: number | null }>> {
  await ensureAuth();
  const { data } = await supabase
    .from("student_subject_effort")
    .select("user_id,answered,accuracy,median_ms")
    .eq("tenant_id", tenantId)
    .eq("subject", subject);
  const map: Record<string, { answered: number; accuracy: number | null; medianMs: number | null }> = {};
  for (const r of (data ?? []) as { user_id: string; answered: number; accuracy: number | null; median_ms: number | null }[]) {
    map[r.user_id] = { answered: r.answered, accuracy: r.accuracy, medianMs: r.median_ms };
  }
  return map;
}

/** The tenant's classes (learning_group kind='class'). */
export async function getClasses(tenantId: number): Promise<{ id: number; name: string }[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("learning_group")
    .select("id,name")
    .eq("tenant_id", tenantId)
    .eq("kind", "class")
    .order("name");
  if (error) return [];
  return (data ?? []) as { id: number; name: string }[];
}

/** Map each student to their class (for the dashboard's class filter). */
export async function getStudentClasses(): Promise<Record<string, { classId: number; className: string }>> {
  await ensureAuth();
  const { data } = await supabase
    .from("group_member")
    .select("user_id, role, learning_group(id,name,kind)")
    .eq("role", "student");
  const map: Record<string, { classId: number; className: string }> = {};
  for (const r of (data ?? []) as unknown as {
    user_id: string;
    learning_group: { id: number; name: string; kind: string } | null;
  }[]) {
    const g = r.learning_group;
    if (g && g.kind === "class") map[r.user_id] = { classId: g.id, className: g.name };
  }
  return map;
}

/** One student's per-topic accuracy (RLS: staff may read their students'). */
export async function getStudentTopics(userId: string): Promise<StudentTopic[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("student_topic_mastery")
    .select("subject,topic,answered,accuracy")
    .eq("user_id", userId)
    .order("accuracy", { ascending: true });
  if (error) return [];
  return (data ?? []) as StudentTopic[];
}

/** A too-easy / too-hard verdict per playlist, from its cards' correct-rates. */
export async function getPlaylistVerdicts(): Promise<
  { playlistId: number; cards: number; verdict: "easy" | "hard" | "balanced" | "nodata" }[]
> {
  await ensureAuth();
  const { data } = await supabase.from("playlist_difficulty").select("playlist_id,correct_rate");
  const byList = new Map<number, number[]>();
  for (const r of (data ?? []) as { playlist_id: number; correct_rate: number | null }[]) {
    if (r.correct_rate == null) continue;
    const arr = byList.get(r.playlist_id) ?? [];
    arr.push(r.correct_rate);
    byList.set(r.playlist_id, arr);
  }
  const out: { playlistId: number; cards: number; verdict: "easy" | "hard" | "balanced" | "nodata" }[] = [];
  for (const [playlistId, rates] of byList) {
    const easy = rates.filter((r) => r >= 85).length;
    const hard = rates.filter((r) => r <= 40).length;
    const verdict =
      rates.length === 0
        ? "nodata"
        : hard > easy && hard >= rates.length / 3
          ? "hard"
          : easy > hard && easy >= rates.length / 3
            ? "easy"
            : "balanced";
    out.push({ playlistId, cards: rates.length, verdict });
  }
  return out;
}

/** Class accuracy per subject/topic (RLS scopes to the caller's students). */
export async function getClassTopics(): Promise<ClassTopic[]> {
  await ensureAuth();
  const { data, error } = await supabase
    .from("class_topic_mastery")
    .select("subject,topic,attempts,students,accuracy")
    .order("accuracy", { ascending: true });
  if (error) return [];
  return (data ?? []) as ClassTopic[];
}
