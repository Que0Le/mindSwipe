// Groups I teach, their members, class logins and the school year.
import type { ClassGroup, Credentials, GroupPerson } from "../types";
import { supabase } from "../supabase";
import { ensureAuth } from "../auth";
import { currentUserId, fail } from "./common";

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
