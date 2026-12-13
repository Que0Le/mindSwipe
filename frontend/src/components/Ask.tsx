import { useEffect, useRef, useState } from "react";
import Dialog from "./classroom/Dialog";

/* The app's own confirm, prompt and alert: a styled dialog in place of the
   browser's pop-ups. Call ask / askText / tell from anywhere and await the
   answer; <AskHost /> (mounted once, in App) shows them one at a time. */

interface Request {
  title: string;
  message?: string;
  /** The button that says yes; without it there is only "OK" (tell). */
  confirm?: string;
  /** A Danger button (delete, remove, leave) instead of Primary. */
  danger?: boolean;
  /** A text field, for askText. */
  input?: { label: string; initial: string; secret?: boolean };
  resolve: (answer: string | boolean | null) => void;
}

let open: ((r: Request) => void) | null = null;
const waiting: Request[] = [];

function request(r: Omit<Request, "resolve">): Promise<string | boolean | null> {
  return new Promise((resolve) => {
    const full = { ...r, resolve };
    if (open) open(full);
    else waiting.push(full); // before the host is mounted: shown when it is
  });
}

/** Yes or no. Resolves true only on the confirm button. */
export async function ask(o: { title: string; message?: string; confirm: string; danger?: boolean }): Promise<boolean> {
  return (await request(o)) === true;
}

/** A line of text, or null when cancelled or left empty. */
export async function askText(o: {
  title: string;
  message?: string;
  label: string;
  initial?: string;
  confirm: string;
  /** A password field: hidden, and kept exactly as typed. */
  secret?: boolean;
}): Promise<string | null> {
  const r = await request({ title: o.title, message: o.message, confirm: o.confirm, input: { label: o.label, initial: o.initial ?? "", secret: o.secret } });
  if (typeof r !== "string" || !r.trim()) return null;
  return o.secret ? r : r.trim();
}

/** A message with an OK button. */
export async function tell(title: string, message?: string): Promise<void> {
  await request({ title, message });
}

export default function AskHost() {
  const [queue, setQueue] = useState<{ id: number; req: Request }[]>([]);

  useEffect(() => {
    let next = 0;
    const add = (rs: Request[]) => setQueue((q) => [...q, ...rs.map((req) => ({ id: next++, req }))]);
    open = (r) => add([r]);
    if (waiting.length) add(waiting.splice(0));
    return () => {
      open = null;
    };
  }, []);

  const first = queue[0];
  if (!first) return null;
  // a new component per request, so its text field starts with its own text
  return (
    <AskDialog
      key={first.id}
      current={first.req}
      onAnswer={(value) => {
        first.req.resolve(value);
        setQueue((q) => q.slice(1));
      }}
    />
  );
}

function AskDialog({ current, onAnswer: answer }: { current: Request; onAnswer: (value: string | boolean | null) => void }) {
  const [text, setText] = useState(current.input?.initial ?? "");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []); // focused with the suggestion selected, to type over it
  const yes = () => answer(current.input ? text : true);
  const no = () => answer(current.input ? null : false);

  return (
    <Dialog title={current.title} onClose={no}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          yes();
        }}
      >
        {current.message && <p className="ask-message">{current.message}</p>}
        {current.input && (
          <label className="fld">
            <span>{current.input.label}</span>
            <input
              type={current.input.secret ? "password" : "text"}
              autoComplete={current.input.secret ? "current-password" : "off"}
              ref={field}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}
        <div className="author-actions">
          {current.confirm ? (
            <>
              <button
                type="submit"
                className={current.danger ? "btn-danger" : "btn-primary"}
                disabled={!!current.input && !text.trim()}
                autoFocus={!current.input && !current.danger}
              >
                {current.confirm}
              </button>
              {/* a delete is never one Enter away: Cancel has the focus */}
              <button type="button" className="btn-secondary" onClick={no} autoFocus={current.danger}>
                Cancel
              </button>
            </>
          ) : (
            <button type="submit" className="btn-primary" autoFocus>
              OK
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
