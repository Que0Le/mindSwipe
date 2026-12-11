import { useState, type FormEvent } from "react";
import { signInClassLogin } from "../auth";
import { errText } from "../errors";

interface Props {
  onClose: () => void;
  onSignedIn: () => void;
}

/** Sign in with the user name and password from the teacher. */
export default function ClassLogin({ onClose, onSignedIn }: Props) {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInClassLogin(user, password);
      onSignedIn();
    } catch (err) {
      setError(errText(err, "Sign-in failed."));
      setBusy(false);
    }
  }

  return (
    <div className="tool-scrim" onClick={onClose}>
      <form className="tool-modal cls-dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-label="Class login">
        <h2>Class login</h2>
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
          <button className="btn-ghost" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
