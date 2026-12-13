import { useState } from "react";
import type { Visibility } from "../../types";
import { setVisibility } from "../../api";
import { errText } from "../../errors";
import Dialog from "./Dialog";
import { copyText } from "./format";

/** What each choice means, in the words a teacher decides by. */
const OPTIONS: { value: Visibility; label: string; text: string }[] = [
  { value: "private", label: "Private", text: "Only you. Your classes see it only when you hand it out." },
  { value: "unlisted", label: "Link only", text: "Anyone with the link can practise it. It isn't listed or searchable." },
  { value: "public", label: "Public", text: "Listed and searchable in Explore: anyone with mindSwipe can find and practise it." },
];

export const visibilityLabel = (v: Visibility) => OPTIONS.find((o) => o.value === v)!.label;

/** The link visitors open. */
export const practiceLink = (setId: number) => `${window.location.origin}/explore/${setId}`;

/** "Private ▾" / "Public ▾": opens the sharing dialog. Lists not saved yet can't be shared. */
export function ShareButton(props: {
  setId: number | null;
  visibility: Visibility;
  onClick: () => void;
}) {
  const { setId, visibility } = props;
  return (
    <button
      className={`btn-secondary btn-sm cls-share cls-share-${visibility}`}
      disabled={setId == null}
      title={setId == null ? "Save the list first, then share it" : "Who can find this list"}
      onClick={props.onClick}
    >
      {visibility === "private" ? "Share…" : `${visibilityLabel(visibility)} ▾`}
    </button>
  );
}

/** Choose who can find a list: private, by link, or public in Explore. Takes
 *  effect at once; the server refuses a list with unanswered questions. */
export default function ShareDialog(props: {
  setId: number;
  title: string;
  visibility: Visibility;
  note: string;
  /** the editor has changes that aren't saved yet */
  unsaved?: boolean;
  onChanged: (v: Visibility, publishedAt: string | null) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<Visibility>(props.visibility);
  const [current, setCurrent] = useState<Visibility>(props.visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const link = practiceLink(props.setId);
  const note = props.note.trim();

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const r = await setVisibility(props.setId, choice);
      setCurrent(r.visibility);
      props.onChanged(r.visibility, r.publishedAt);
    } catch (e) {
      setError(errText(e, "Could not change who can see the list."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Share “${props.title || "Untitled"}”`} onClose={props.onClose}>
      <div className="cls-share-options" role="radiogroup" aria-label="Who can find this list">
        {OPTIONS.map((o) => (
          <label key={o.value} className={`cls-share-option ${choice === o.value ? "on" : ""}`}>
            <input type="radio" name="visibility" checked={choice === o.value} onChange={() => setChoice(o.value)} />
            <span>
              <b>{o.label}</b>
              {current === o.value && <span className="cls-muted"> · now</span>}
              <br />
              <span className="cls-muted">{o.text}</span>
            </span>
          </label>
        ))}
      </div>

      {choice !== "private" && (
        <ul className="cls-tips-list">
          <li>Visitors see the list as it's saved, and every change you save later. Answers stay hidden until they answer.</li>
          {note ? (
            <li>
              Your note is shown with it: <i>“{note.length > 160 ? note.slice(0, 160) + " …" : note}”</i>. Change the note in the
              editor if it's only for you.
            </li>
          ) : (
            <li>Tip: the note under the title is shown with the list. A sentence on what it practises helps people find it.</li>
          )}
          {props.unsaved && <li className="form-error">You have unsaved changes: visitors see the last saved version.</li>}
        </ul>
      )}

      {current !== "private" && (
        <p className="cls-share-link">
          <code>{link}</code>{" "}
          <button className="btn-secondary btn-sm" onClick={() => void copyText(link).then(setCopied)}>
            {copied ? "Copied ✓" : "Copy link"}
          </button>
        </p>
      )}

      {error && <p className="form-error">{error}</p>}
      <div className="author-actions">
        <button className="btn-primary" disabled={busy || choice === current} onClick={apply}>
          {busy ? "Saving…" : choice === "private" ? "Make private" : choice === "unlisted" ? "Share by link" : "Publish"}
        </button>
        <button className="btn-secondary" onClick={props.onClose}>
          {choice === current ? "Done" : "Cancel"}
        </button>
      </div>
    </Dialog>
  );
}
