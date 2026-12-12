import { useEffect, useMemo, useState } from "react";
import type { ClassGroup, GroupPerson, PartKey, Task, TaskAnswer, TaskQuestion } from "../../types";
import { getGroupPeople } from "../../api";
import { byPart, groupAnswers } from "../../answerStats";
import { LETTERS } from "./QuestionResults";
import RichText from "../RichText";
import { useEscape } from "./useEscape";
import { NAMES_WARNING, partKeyText, pct } from "./format";
import { errText } from "../../errors";

/** What an expanded list or an overlay needs: every answer, and the keys. */
export interface Details {
  answers: TaskAnswer[];
  keys: Map<number, { key: PartKey }>;
}

export type Overlay = { kind: "progress"; task: Task } | { kind: "who"; task: Task; question: TaskQuestion };

/** The overlays with names: who answered what, progress per student. */
export default function AnswersOverlay({
  overlay,
  group,
  details,
  onClose,
}: {
  overlay: Overlay;
  group: ClassGroup;
  details?: Details;
  onClose: () => void;
}) {
  const [students, setStudents] = useState<GroupPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = overlay.task;
  useEscape(onClose);

  useEffect(() => {
    getGroupPeople(group.id)
      .then((p) => setStudents(p.filter((x) => x.role === "student")))
      .catch((e) => setError(errText(e, "Could not load the class.")));
  }, [group.id]);

  const names = useMemo(() => new Map((students ?? []).map((s) => [s.userId, s.name])), [students]);
  const name = (id: string) => names.get(id) ?? "Former member";

  return (
    <div className="tool-scrim" onClick={onClose}>
      <div className="tool-modal cls-overlay" role="dialog" aria-label="Answers" onClick={(e) => e.stopPropagation()}>
        <div className="cls-row">
          <h2>{overlay.kind === "who" ? `${t.title}: question ${overlay.question.no}` : `${t.title}: progress`}</h2>
          <button className="btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="cls-warn">{NAMES_WARNING}</p>
        {error && <p className="form-error">{error}</p>}
        {!students || !details ? (
          <p className="cls-muted">Loading…</p>
        ) : overlay.kind === "who" ? (
          <WhoAnswered question={overlay.question} details={details} students={students} name={name} />
        ) : (
          <Progress task={t} answers={details.answers} students={students} name={name} />
        )}
      </div>
    </div>
  );
}

function WhoAnswered({
  question: q,
  details,
  students,
  name,
}: {
  question: TaskQuestion;
  details: Details;
  students: GroupPerson[];
  name: (id: string) => string;
}) {
  const answers = byPart(details.answers);
  return (
    <div className="cls-who">
      <div className="cls-qtext">
        <RichText text={q.text} />
      </div>
      {q.parts.map((p) => {
        const mine = answers.get(p.id) ?? [];
        const done = new Set(mine.map((a) => a.userId));
        const missing = students.filter((s) => !done.has(s.userId));
        let letter = 0;
        return (
          <div key={p.id} className="cls-who-part">
            <strong>
              {q.parts.length > 1 ? `${p.label}) ` : ""}
              <RichText text={p.prompt} />
            </strong>
            <span className="cls-muted">
              {" "}
              answer: <RichText text={partKeyText(p, details.keys)} />
            </span>
            <table className="cls-table">
              <tbody>
                {groupAnswers(p.type, p.choices, mine).map((g, i) => (
                  <tr key={i}>
                    <td className={g.correct ? "cls-right" : ""}>
                      {g.correct ? "✓" : `${LETTERS[letter++]}.`} <RichText text={g.text} compact />
                    </td>
                    <td className="cls-num">{g.count}</td>
                    <td>{g.userIds.map(name).sort().join(", ")}</td>
                  </tr>
                ))}
                {missing.length > 0 && (
                  <tr>
                    <td className="cls-muted">not answered</td>
                    <td />
                    <td className="cls-muted">{missing.map((s) => s.name).join(", ")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

function Progress({
  task,
  answers,
  students,
  name,
}: {
  task: Task;
  answers: TaskAnswer[];
  students: GroupPerson[];
  name: (id: string) => string;
}) {
  const parts = task.questions.flatMap((q) => q.parts.map((p) => ({ id: p.id, label: `${q.no}${q.parts.length > 1 ? p.label : ""}` })));
  const byUser = new Map<string, Map<number, TaskAnswer>>();
  for (const a of answers) byUser.set(a.userId, (byUser.get(a.userId) ?? new Map()).set(a.partId, a));
  // Everyone in the class, plus anyone who answered and has left since.
  const rows = [...new Set([...students.map((s) => s.userId), ...byUser.keys()])]
    .map((id) => {
      const m = byUser.get(id) ?? new Map<number, TaskAnswer>();
      return { id, name: name(id), m, earned: [...m.values()].reduce((n, a) => n + a.earned, 0) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="cls-table-wrap">
      <table className="cls-table cls-progress">
        <thead>
          <tr>
            <th>Student</th>
            {parts.map((p) => (
              <th key={p.id}>{p.label}</th>
            ))}
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              {parts.map((p) => {
                const a = r.m.get(p.id);
                return (
                  <td key={p.id} className={a ? (a.correct ? "cls-right" : "cls-bad") : "cls-muted"}>
                    {a ? (a.correct ? "✓" : "✗") : "·"}
                  </td>
                );
              })}
              <td className="cls-num">{r.m.size === 0 ? "–" : `${pct(r.earned, task.totalPoints) ?? 0}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cls-muted">✓ right, ✗ wrong, · not answered yet</p>
    </div>
  );
}
