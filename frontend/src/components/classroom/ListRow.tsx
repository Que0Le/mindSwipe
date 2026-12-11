import { useMemo } from "react";
import type { QSet, Task, TaskOverview, TaskQuestion } from "../../types";
import { byPart } from "../../answerStats";
import type { Details } from "./AnswersOverlay";
import Kebab, { type KebabItem } from "./Kebab";
import QuestionResults from "./QuestionResults";
import { dayLabel, KIND_LABEL, pct, plural, relDay, whenLabel } from "./format";

/** Where a handed-out list came from, in a few words. */
export function originOf(t: Task, sets: Map<number, QSet>): string {
  const s = t.setId != null ? sets.get(t.setId) : undefined;
  const template = s?.clonedFrom != null ? sets.get(s.clonedFrom) : undefined;
  if (!s) return t.setId == null ? "library list deleted" : "";
  if (s.packId) return `from template ${s.title}`;
  return template ? `from template ${template.title}` : `from my list ${s.title}`;
}

/** The status column: "due today 18:00", "open", "closed", "starts Mon 7 Dec". */
function statusOf(t: Task): { text: string; tone: string; sub: string } {
  const now = Date.now();
  if (t.archivedAt) return { text: "archived", tone: "cls-st-muted", sub: dayLabel(t.archivedAt) };
  if (!t.startsAt) return { text: "not handed out", tone: "cls-st-muted", sub: "students don't see it" };
  if (Date.parse(t.startsAt) > now)
    return { text: `starts ${dayLabel(t.startsAt)}`, tone: "cls-st-muted", sub: t.dueAt ? `due ${dayLabel(t.dueAt)}` : "" };
  if (t.dueAt && Date.parse(t.dueAt) <= now) return { text: "closed", tone: "cls-st-muted", sub: `was due ${dayLabel(t.dueAt)}` };
  const given = `given ${relDay(t.startsAt)}`;
  if (!t.dueAt) return { text: "open", tone: "cls-st-open", sub: given };
  const today = new Date(t.dueAt).toDateString() === new Date().toDateString();
  return { text: whenLabel(t.dueAt), tone: today ? "cls-st-today" : "cls-st-open", sub: given };
}

/** One handed-out list: its head row (title, done, status, average, menu)
 *  and, expanded, its questions with the class's answers. */
export default function ListRow(props: {
  task: Task;
  origin: string;
  overview?: TaskOverview;
  open: boolean;
  details?: Details;
  menu: KebabItem[];
  onToggle: () => void;
  onWho: (q: TaskQuestion) => void;
  onRemoveQuestion: (q: TaskQuestion) => void;
  isShown: (q: TaskQuestion) => boolean;
  onToggleAnswer: (q: TaskQuestion) => void;
}) {
  const { task: t, overview: o, open } = props;
  const avg = o ? pct(o.earned, o.possible) : null;
  const status = statusOf(t);
  const students = o?.students ?? 0;
  const done = o?.finished ?? 0;
  const n = t.questions.length;
  return (
    <div className={`cls-xlist ${t.archivedAt ? "cls-archived" : ""}`}>
      <div className="cls-xlist-head">
        <button className="cls-expand" aria-expanded={open} aria-label={open ? "Collapse" : "Expand"} onClick={props.onToggle}>
          {open ? "▾" : "▸"}
        </button>
        <button className="cls-xlist-title" onClick={props.onToggle}>
          <span className="cls-xlist-name">
            <strong>{t.title}</strong>
            <span className={`cls-tag cls-k-${t.kind}`}>{KIND_LABEL[t.kind]}</span>
            {t.modified && (
              <span className="cls-tag" title="Changed for this class after it was handed out">
                edited
              </span>
            )}
          </span>
          <span className="cls-muted">
            {[props.origin, plural(n, "question")].filter(Boolean).join(" · ")}
          </span>
        </button>
        {t.startsAt ? (
          <div className="cls-xlist-col" title={`${done} of ${students} students answered every question`}>
            <span>
              {done} / {students} done
            </span>
            <span className="cls-done-bar">
              <b style={{ width: `${students ? Math.round((done / students) * 100) : 0}%` }} />
            </span>
          </div>
        ) : (
          <div className="cls-xlist-col" />
        )}
        <div className="cls-xlist-col">
          <span className={status.tone}>{status.text}</span>
          <small>{status.sub}</small>
        </div>
        <div className="cls-xlist-col cls-xlist-avg">
          <span>{avg == null ? "–" : `${avg}%`}</span>
          <small>average</small>
        </div>
        <Kebab label={`Actions for ${t.title}`} items={props.menu} />
      </div>
      {open &&
        (props.details ? (
          <ListQuestions
            task={t}
            details={props.details}
            students={students}
            isShown={props.isShown}
            onToggleAnswer={props.onToggleAnswer}
            onWho={props.onWho}
            onRemove={props.onRemoveQuestion}
          />
        ) : (
          <p className="cls-muted cls-pad">Loading…</p>
        ))}
    </div>
  );
}

function ListQuestions({
  task,
  details,
  students,
  isShown,
  onToggleAnswer,
  onWho,
  onRemove,
}: {
  task: Task;
  details: Details;
  students: number;
  isShown: (q: TaskQuestion) => boolean;
  onToggleAnswer: (q: TaskQuestion) => void;
  onWho: (q: TaskQuestion) => void;
  onRemove: (q: TaskQuestion) => void;
}) {
  const answers = useMemo(() => byPart(details.answers), [details.answers]);
  return (
    <div className="cls-qlist">
      {task.questions.map((q) => (
        <QuestionResults
          key={q.id}
          question={q}
          answers={answers}
          keys={details.keys}
          students={students}
          shown={isShown(q)}
          onToggle={() => onToggleAnswer(q)}
          menu={
            <Kebab
              label={`Actions for question ${q.no}`}
              items={[
                { label: "Who answered what", onClick: () => onWho(q) },
                { label: "Remove from this list", onClick: () => onRemove(q), danger: true },
              ]}
            />
          }
        />
      ))}
    </div>
  );
}
