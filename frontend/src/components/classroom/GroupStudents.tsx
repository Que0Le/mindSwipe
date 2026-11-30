import { useCallback, useEffect, useState } from "react";
import type { ClassGroup, Credentials, RosterStudent } from "../../types";
import { addExistingStudent, addStudent, getOtherStudents, getRoster, issueLogin, removeFromGroup } from "../../api";
import type { ClassCtx } from "./Classroom";

interface Props {
  ctx: ClassCtx;
  group: ClassGroup;
}

/** Who is in the group, and their class logins. Shows names: not for the projector. */
export default function GroupStudents({ ctx, group }: Props) {
  const [roster, setRoster] = useState<RosterStudent[] | null>(null);
  const [others, setOthers] = useState<{ userId: string; name: string }[]>([]);
  const [names, setNames] = useState("");
  const [creds, setCreds] = useState<Credentials[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [r, o] = await Promise.all([getRoster(group.id), getOtherStudents(ctx.tenantId, group.id)]);
      setRoster(r);
      setOthers(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load students.");
      setRoster([]);
    }
  }, [group.id, ctx.tenantId]);
  useEffect(() => {
    void reload();
  }, [reload]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      await reload();
      void ctx.reloadGroups();
    }
  }

  const addAll = () =>
    run(async () => {
      const list = names
        .split(/\n|,|;/)
        .map((n) => n.trim())
        .filter(Boolean);
      const made: Credentials[] = [];
      for (const n of list) made.push(await addStudent(group.id, n));
      setCreds((c) => [...made, ...c]);
      setNames("");
    });

  const newLogin = (s: RosterStudent) =>
    run(async () => {
      if (s.username && !window.confirm(`Give ${s.name} a new password? The old one stops working.`)) return;
      const c = await issueLogin(s.userId);
      setCreds((prev) => [{ ...c, name: s.name }, ...prev.filter((p) => p.userId !== s.userId)]);
    });

  const remove = (s: RosterStudent) =>
    run(async () => {
      if (!window.confirm(`Remove ${s.name} from ${group.name}? Their answers stay.`)) return;
      await removeFromGroup(group.id, s.userId);
    });

  return (
    <div className="cls-page">
      <div className="cls-row">
        <div>
          <h1 className="cls-h1">{group.name} · students</h1>
          <div className="cls-warn">Shows names: don't project this screen.</div>
        </div>
        <button className="btn-ghost btn-sm" onClick={() => ctx.go({ page: "group", groupId: group.id })}>
          ← Group
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}

      {creds.length > 0 && (
        <div className="cls-box cls-creds">
          <div className="cls-row">
            <strong>New logins: hand these out</strong>
            <span className="cls-actions">
              <button className="btn-ghost btn-sm" onClick={() => window.print()}>
                Print
              </button>
              <button className="btn-ghost btn-sm" onClick={() => setCreds([])}>
                Done
              </button>
            </span>
          </div>
          <p className="cls-muted">Passwords are shown only now. A lost one can be replaced here.</p>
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

      <h2 className="cls-h2">In this group ({roster?.length ?? 0})</h2>
      {roster === null ? (
        <p className="sec-empty">Loading…</p>
      ) : roster.length === 0 ? (
        <p className="sec-empty">No students yet.</p>
      ) : (
        <div className="cls-box cls-roster">
          {roster.map((s) => (
            <div className="cls-roster-row" key={s.userId}>
              <span>{s.name}</span>
              <span className="cls-muted">
                {s.hasOwnAccount ? "own account" : s.username ? <code>{s.username}</code> : "no login"}
              </span>
              <span className="cls-actions">
                {!s.hasOwnAccount && (
                  <button className="link" disabled={busy} onClick={() => newLogin(s)}>
                    {s.username ? "new password" : "create login"}
                  </button>
                )}
                <button className="link danger" disabled={busy} onClick={() => remove(s)}>
                  remove
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      <h2 className="cls-h2">Add students</h2>
      <div className="cls-box cls-form">
        <label className="fld">
          <span>New students, one per line</span>
          <textarea rows={3} value={names} placeholder={"Amir K.\nBea S."} onChange={(e) => setNames(e.target.value)} />
        </label>
        <p className="cls-muted">
          Each gets a user name and password, no email address. Use first names and an initial, nothing more.
        </p>
        <div className="author-actions">
          <button className="btn-primary" disabled={busy || !names.trim()} onClick={addAll}>
            {busy ? "Adding…" : "Add with logins"}
          </button>
        </div>
        {others.length > 0 && (
          <label className="fld">
            <span>Or add someone already at the school</span>
            <select
              value=""
              disabled={busy}
              onChange={(e) => {
                const id = e.target.value;
                if (id) void run(() => addExistingStudent(group.id, id));
              }}
            >
              <option value="">Choose…</option>
              {others.map((o) => (
                <option key={o.userId} value={o.userId}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
