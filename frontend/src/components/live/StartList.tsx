import { useState } from "react";
import type { LiveView, QSet } from "../../types";
import { getLibrary } from "../../api";
import { ask } from "../Ask";
import { useLoad } from "../useLoad";
import { plural } from "../classroom/format";
import SearchPick from "../classroom/SearchPick";

/** Choosing the next exercise list, and when its answers are checked. */
export default function StartList({ view, onStart }: { view: LiveView; onStart: (setId: number, together: boolean) => Promise<void> }) {
  const library = useLoad(getLibrary, []);
  const [busy, setBusy] = useState(false);
  const [together, setTogether] = useState(view.together); // as the last list
  const running = view.taskId != null;

  async function start(set: QSet) {
    const notes = [
      running && !view.released && "The list on now has not been checked: students won't see its results.",
      running && "It replaces the current list on every device, and its answers are no longer shown here.",
      together && set.visibility === "public" && "This list is public: students can look up the answers in Explore.",
    ].filter(Boolean);
    if (notes.length > 0 && !(await ask({ title: `Start "${set.title}"?`, message: notes.join(" "), confirm: "Start" }))) return;
    setBusy(true);
    await onStart(set.id, together);
    setBusy(false);
  }

  const mode = (value: boolean, name: string, note: string) => (
    <label>
      <input type="radio" name="jn-mode" checked={together === value} onChange={() => setTogether(value)} />
      <span>
        {name}
        <small>{note}</small>
      </span>
    </label>
  );
  return (
    <section className="cls-box jn-start" aria-label="Start a list">
      <p>{running ? "Start another exercise list" : "Choose an exercise list. It starts on every device at once."}</p>
      <div className="jn-modes" role="radiogroup" aria-label="When answers are checked">
        {mode(false, "Check at once", "Result and solution after each answer")}
        {mode(true, "Check together", "Students submit, you check for everyone")}
      </div>
      {library.error && <p className="form-error">{library.error}</p>}
      <div className="cls-search">
        <SearchPick
          items={library.data ?? []}
          label="Search your lists …"
          text={(s) => s.title}
          extra={(s) => `${s.packTitle ?? ""} ${s.tags.join(" ")}`}
          sub={(s) =>
            `${plural(s.questionCount, "question")}${s.packTitle ? ` · ${s.packTitle}` : ""}${s.visibility === "public" ? " · public" : ""}`
          }
          keyOf={(s) => s.id}
          empty={library.loading ? "Loading your lists …" : "No list matches."}
          action="Start"
          disabled={busy}
          onAdd={(s) => void start(s)}
        />
      </div>
    </section>
  );
}
