import { useState, type FormEvent } from "react";
import { signInClassLogin } from "../auth";
import Dialog from "./classroom/Dialog";
import { useAction } from "./useAction";

interface Props {
  onClose: () => void;
  onSignedIn: () => void;
}

/** Sign in with the user name and password from the teacher. */
export default function ClassLogin({ onClose, onSignedIn }: Props) {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    await run(
      async () => {
        await signInClassLogin(user, password);
        onSignedIn();
      },
      "Sign-in failed.",
      { leaving: true }
    );
  }

  return (
    <Dialog title="Class login" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="tool-note">Use the user name and password your teacher gave you.</p>
        <label className="fld">
          <span>User name</span>
          <input
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={user}
            placeholder="amir4821"
            onChange={(e) => setUser(e.target.value)}
          />
        </label>
        <label className="fld">
          <span>Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="form-error">{error}</p>}
        <div className="author-actions">
          <button className="btn-primary" type="submit" disabled={busy || !user || !password}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <button className="btn-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
