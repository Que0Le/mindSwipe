// Groups I teach, their members, class logins and the school year.
import type { ClassGroup, Credentials, GroupPerson } from "../types";
import { supabase } from "../supabase";
import { currentUserId, queryRows, rpc, rpcRows } from "./common";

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

/** The groups I teach, archived ones included, with student counts and the
 *  year before and after. */
export async function getMyGroups(): Promise<ClassGroup[]> {
  const uid = await currentUserId();
  if (!uid) return [];
  const all = await queryRows<{ subjects: string[] | null; learning_group: DbGroup | null }>(
    () =>
      supabase
        .from("group_member")
        .select("subjects, role, learning_group(id, tenant_id, name, kind, period, archived_at, previous_id)")
        .eq("user_id", uid)
        .neq("role", "student"),
    "Loading groups"
  );
  const rows = all.filter((r) => r.learning_group);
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

export const renameGroup = (groupId: number, name: string, period: string) =>
  rpc("rename_group", { p_group: groupId, p_name: name, p_period: period }, "Renaming the group");

/** The subjects I teach in a group. */
export const setMySubjects = (groupId: number, subjects: string[]) =>
  rpc("set_my_subjects", { p_group: groupId, p_subjects: subjects }, "Saving your subjects");

/** Archive a group. `readable`: students can still look at its lists, closed. */
export const archiveGroup = (groupId: number, readable: boolean) =>
  rpc("archive_group", { p_group: groupId, p_readable: readable }, "Archiving the group");

export const restoreGroup = (groupId: number) => rpc("restore_group", { p_group: groupId }, "Restoring the group");

/** The group's next school year: a new group (its id is returned); the old one is archived. */
export const newSchoolYear = (
  groupId: number,
  input: { name: string; period: string; students: string[]; tasks: number[]; readable: boolean }
) =>
  rpc<number>(
    "new_school_year",
    {
      p_group: groupId,
      p_name: input.name,
      p_period: input.period,
      p_students: input.students,
      p_tasks: input.tasks,
      p_readable: input.readable,
    },
    "Starting the new school year"
  );

export const createGroup = (tenantId: number, name: string, kind: string, subject: string) =>
  rpc<number>("create_group", { p_tenant: tenantId, p_name: name, p_kind: kind, p_subject: subject }, "Creating the group");

/** Teachers and students of a group (its teachers only). */
export async function getGroupPeople(groupId: number): Promise<GroupPerson[]> {
  type Db = { user_id: string; name: string; role: "student" | "teacher"; username: string | null; has_own_account: boolean };
  const rows = await rpcRows<Db>("group_people", { p_group: groupId }, "Loading members");
  return rows.map((r) => ({ userId: r.user_id, name: r.name, role: r.role, username: r.username, hasOwnAccount: r.has_own_account }));
}

/** People of the school who could join this group. */
export async function getAddablePeople(groupId: number): Promise<{ userId: string; name: string; role: "student" | "teacher" }[]> {
  const rows = await rpcRows<{ user_id: string; name: string; role: "student" | "teacher" }>(
    "addable_people",
    { p_group: groupId },
    "Loading people"
  );
  return rows.map((r) => ({ userId: r.user_id, name: r.name, role: r.role }));
}

export const addGroupMember = (groupId: number, userId: string) =>
  rpc("add_group_member", { p_group: groupId, p_user: userId }, "Adding");

/** Out of the class; the account and its answers stay. */
export const removeGroupMember = (groupId: number, userId: string) =>
  rpc("remove_group_member", { p_group: groupId, p_user: userId }, "Removing");

type DbLogin = { user_id: string; username: string; password: string; name?: string };

export async function addStudent(groupId: number, name: string): Promise<Credentials> {
  const d = await rpc<Required<DbLogin>>("add_student", { p_group: groupId, p_name: name }, "Adding the student");
  return { userId: d.user_id, username: d.username, password: d.password, name: d.name };
}

/** A class login for a student, or a new password for an existing one. */
export async function issueLogin(userId: string): Promise<Credentials> {
  const d = await rpc<DbLogin>("issue_login", { p_user: userId }, "Creating the login");
  return { userId: d.user_id, username: d.username, password: d.password };
}
