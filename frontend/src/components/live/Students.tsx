import { useRef, useState } from "react";
import type { LiveAnswer, PlayerQuestion } from "../../types";
import { removeLiveStudent, renameLiveStudent } from "../../api";
import { groupAnswers } from "../../answerStats";
import { gradedParts, type StudentRow } from "../../liveGroup";
import { ask } from "../Ask";
import RichText from "../RichText";
import Kebab from "../classroom/Kebab";
import { NAMES_WARNING, plural } from "../classroom/format";

interface Props {
  rows: StudentRow[];
  answers: LiveAnswer[];
  /** The list on now; empty before one is started. */
  questions: PlayerQuestion[];
  /** Does a change, shows its error, loads the group again. */
  act: (change: () => Promise<unknown>) => Promise<void>;
}

/** Who is in, one line each. Double-click a name (or the pencil) to change it. */
export default function Students({ rows, answers, questions, act }: Props) {
  const [editing, setEditing] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const inGroup = rows.filter((r) => !r.removed);
  const removed = rows.filter((r) => r.removed);
  const total = gradedParts(questions.flatMap((q) => q.parts)).length;
  const help = inGroup.filter((r) => r.help).length;

  async function remove(r: StudentRow) {
    const ok = await ask({
      title: `Remove ${r.name}?`,
      message: "Their answers are deleted, and their device can't join this live practice again unless you let it back in.",
      confirm: "Remove",
      danger: true,
    });
    if (ok) await act(() => removeLiveStudent(r.id, true));
  }

  if (rows.length === 0) return <p className="sec-empty">Nobody has joined yet. Names appear here by themselves.</p>;
  return (
    <section className="cls-box jn-students" aria-label="Students">
      <p className="cls-muted">
        {NAMES_WARNING} Double-click a name to change it.
        {help > 0 && <span className="jn-help"> {plural(help, "student")} may need help.</span>}
      </p>
      <ul>
        {inGroup.map((r) => (
          <li key={r.id}>
            <div className="jn-line">
              {editing === r.id ? (
                <NameField
                  name={r.name}
                  onDone={(name) => {
                    setEditing(null);
                    if (name && name !== r.name) void act(() => renameLiveStudent(r.id, name));
                  }}
                />
              ) : (
                <span className="jn-name">
                  <span title="Double-click to change" onDoubleClick={() => setEditing(r.id)}>
                    {r.name}
                  </span>
                  <button className="jn-pencil" aria-label={`Change the name ${r.name}`} title="Change the name" onClick={() => setEditing(r.id)}>
                    ✎
                  </button>
                </span>
              )}
              {r.help && <span className="jn-help">{r.help}</span>}
              {!r.active && <span className="cls-muted">not active</span>}
              <span className="jn-end">
                {total > 0 && (
                  <button
                    className="cls-ans"
                    aria-expanded={open === r.id}
                    title={open === r.id ? "Hide the answers" : "Show the answers"}
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                  >
                    {r.answered} of {total} · {r.right} right
                  </button>
                )}
                <Kebab
                  label={`More for ${r.name}`}
                  items={[
                    { label: "Change name", onClick: () => setEditing(r.id) },
                    { label: "Remove …", danger: true, onClick: () => void remove(r) },
                  ]}
                />
              </span>
            </div>
            {open === r.id && <Answers answers={answers.filter((a) => a.studentId === r.id)} questions={questions} />}
          </li>
        ))}
      </ul>
      {removed.length > 0 && (
        <p className="cls-muted jn-removed">
          Removed:
          {removed.map((r) => (
            <span key={r.id}>
              {r.name}{" "}
              <button className="link" onClick={() => void act(() => removeLiveStudent(r.id, false))}>
                let back in
              </button>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/** The name as a field: Enter or clicking elsewhere saves, Escape doesn't. */
function NameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name);
  const done = useRef(false); // leaving the field after Enter or Escape is no second answer
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <span className="fld jn-name">
      <input
        value={value}
        aria-label={`New name for ${name}`}
        autoFocus
        maxLength={30}
        spellCheck={false}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(value.trim())}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(value.trim());
          if (e.key === "Escape") finish(null);
        }}
      />
    </span>
  );
}

/** One student's answers, question by question. */
function Answers({ answers, questions }: { answers: LiveAnswer[]; questions: PlayerQuestion[] }) {
  if (answers.length === 0) return <p className="cls-muted">No answers yet.</p>;
  return (
    <ul className="jn-answers">
      {questions.flatMap((q) =>
        q.parts.map((p) => {
          const a = answers.find((x) => x.partId === p.id);
          if (!a || p.type === "reveal") return null;
          const [given] = groupAnswers(p.type, p.choices, [{ userId: "", response: a.response, correct: a.correct }]);
          return (
            <li key={p.id}>
              <span className="cls-muted">
                {q.no}.{q.parts.length > 1 ? ` ${p.label})` : ""}
              </span>
              <RichText text={given.text} compact />
              <span className={a.correct ? "jn-right" : "jn-wrong"}>{a.correct ? "✓ right" : "✗ wrong"}</span>
            </li>
          );
        })
      )}
    </ul>
  );
}
