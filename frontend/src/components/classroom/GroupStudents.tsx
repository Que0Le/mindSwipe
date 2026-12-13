import { useState } from "react";
import { useLoad } from "../useLoad";
import type { ClassGroup, Credentials, GroupPerson } from "../../types";
import { addGroupMember, addStudent, getAddablePeople, getGroupPeople, issueLogin, removeGroupMember } from "../../api";
import type { ClassCtx } from "./Classroom";
import Kebab, { type KebabItem } from "./Kebab";
import SearchPick from "./SearchPick";
import { errText } from "../../errors";
import { ask } from "../Ask";

interface Props {
  ctx: ClassCtx;
  group: ClassGroup;
}

type Addable = { userId: string; name: string; role: "student" | "teacher" };

/** The Members tab: teachers and students of the class, adding people of the
 *  school, new students with a user name and password. */
export default function GroupStudents({ ctx, group }: Props) {
  const [creds, setCreds] = useState<Credentials[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = ctx.identity.userId;

  const loaded = useLoad(
    () => Promise.all([getGroupPeople(group.id), getAddablePeople(group.id)]),
    [group.id],
    "Could not load the members."
  );
  const people: GroupPerson[] | null = loaded.data?.[0] ?? (loaded.error ? [] : null);
  const addable: Addable[] = loaded.data?.[1] ?? [];

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e, "Something went wrong."));
    } finally {
      setBusy(false);
      loaded.reload();
      void ctx.reloadGroups();
    }
  }

  const add = (p: Addable) => run(() => addGroupMember(group.id, p.userId));

  const addNew = (names: string[]) =>
    run(async () => {
      const made: Credentials[] = [];
      for (const n of names) made.push(await addStudent(group.id, n));
      setCreds((c) => [...made, ...c]);
      setNewOpen(false);
    });

  const newLogin = async (s: GroupPerson) => {
    if (s.username && !(await ask({ title: `Give ${s.name} a new password?`, message: "The old one stops working.", confirm: "New password" }))) return;
    void run(async () => {
      const c = await issueLogin(s.userId);
      setCreds((prev) => [{ ...c, name: s.name }, ...prev.filter((p) => p.userId !== s.userId)]);
    });
  };

  const remove = async (s: GroupPerson) => {
    const self = s.userId === me;
    const ok = await ask(
      self
        ? { title: `Leave ${group.name}?`, message: "You won't see this class any more.", confirm: "Leave", danger: true }
        : {
            title: `Remove ${s.name} from ${group.name}?`,
            message: s.role === "student" ? "Their account and answers stay." : undefined,
            confirm: "Remove",
            danger: true,
          }
    );
    if (!ok) return;
    void run(async () => {
      await removeGroupMember(group.id, s.userId);
      if (self) ctx.go({ page: "home" });
    });
  };

  const teachers = (people ?? []).filter((p) => p.role === "teacher");
  const students = (people ?? []).filter((p) => p.role === "student");

  const row = (p: GroupPerson) => {
    const items: KebabItem[] = [];
    if (p.role === "student" && !p.hasOwnAccount)
      items.push({ label: p.username ? "New password" : "Create login", onClick: () => newLogin(p) });
    items.push({ label: p.userId === me ? "Leave this class" : "Remove from class", onClick: () => remove(p), danger: true });
    return (
      <div className="cls-member" key={p.userId}>
        <span className="cls-grow">
          {p.name}
          {p.userId === me ? <span className="cls-muted"> (you)</span> : null}
        </span>
        <span className="cls-muted">
          {p.role === "teacher" ? "" : p.hasOwnAccount ? "own account" : p.username ? <code>{p.username}</code> : "no login"}
        </span>
        <Kebab label={`Actions for ${p.name}`} items={items} />
      </div>
    );
  };

  return (
    <>
      <div className="cls-search">
        <SearchPick
          items={addable}
          label="Search people at this school …"
          text={(p) => p.name}
          sub={(p) => p.role}
          keyOf={(p) => p.userId}
          empty="Nobody found. New to the school? Use “New student”."
          disabled={busy}
          onAdd={add}
        />
        <button className="btn-secondary" disabled={busy} onClick={() => setNewOpen((v) => !v)}>
          New student
        </button>
      </div>
      {newOpen && <NewStudents busy={busy} onAdd={addNew} onCancel={() => setNewOpen(false)} />}
      {(error ?? loaded.error) && <p className="form-error">{error ?? loaded.error}</p>}

      {creds.length > 0 && (
        <div className="cls-box cls-creds">
          <div className="cls-row">
            <strong>New logins: hand these out</strong>
            <span className="cls-actions">
              <button className="btn-secondary btn-sm" onClick={() => window.print()}>
                Print
              </button>
              <button className="btn-secondary btn-sm" onClick={() => setCreds([])}>
                Done
              </button>
            </span>
          </div>
          <p className="cls-muted">Passwords are shown only now. A lost one can be replaced with ⋮ → New password.</p>
          <div className="cls-cred-grid">
            {creds.map((c) => (
              <div className="cls-cred" key={c.userId}>
                <strong>{c.name}</strong>
                <span>
                  User name: <code>{c.username}</code>
                </span>
                <span>
                  Password: <code>{c.password}</code>
                </span>
                <small>{window.location.host} · “Class login” in the menu</small>
              </div>
            ))}
          </div>
        </div>
      )}

      {people === null ? (
        <p className="sec-empty">Loading…</p>
      ) : (
        <>
          <h2 className="cls-h2">Teachers ({teachers.length})</h2>
          <div className="cls-members">{teachers.map(row)}</div>
          <h2 className="cls-h2">Students ({students.length})</h2>
          {students.length === 0 ? (
            <p className="cls-muted">No students yet. Search the school above, or add a new student.</p>
          ) : (
            <div className="cls-members">{students.map(row)}</div>
          )}
        </>
      )}
    </>
  );
}

/** New students get an account at the school with a user name and password. */
function NewStudents({ busy, onAdd, onCancel }: { busy: boolean; onAdd: (names: string[]) => void; onCancel: () => void }) {
  const [names, setNames] = useState("");
  const list = names
    .split(/\n|,|;/)
    .map((n) => n.trim())
    .filter(Boolean);
  return (
    <div className="cls-box cls-form">
      <label className="fld">
        <span>New students, one per line</span>
        <textarea autoFocus rows={3} value={names} placeholder={"Amir K.\nBea S."} onChange={(e) => setNames(e.target.value)} />
      </label>
      <p className="cls-muted">
        Each gets a user name and password, no email address. Use first names and an initial, nothing more. Already at the
        school? Search for them instead, so they keep one account.
      </p>
      <div className="author-actions">
        <button className="btn-primary" disabled={busy || list.length === 0} onClick={() => onAdd(list)}>
          {busy ? "Adding…" : list.length > 1 ? `Add ${list.length} with logins` : "Add with login"}
        </button>
        <button className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
