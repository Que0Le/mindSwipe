import type { AnswerType, QPart } from "../../types";
import { keyIsComplete, parseNumber, PART_LABELS } from "../../answers";
import MathField from "./MathField";

const TYPE_LABEL: Record<AnswerType, string> = {
  number: "Number",
  text: "Text",
  choice: "Choice",
};

function nextChoiceId(p: QPart): string {
  const n = p.choices.reduce((m, c) => Math.max(m, Number(/^c(\d+)$/.exec(c.id)?.[1] ?? 0)), 0);
  return `c${n + 1}`;
}

interface Props {
  part: QPart;
  /** 0 for a), 1 for b) … */
  index: number;
  questionNo: number;
  /** Parts in the question: the last one can't be removed. */
  partCount: number;
  /** Students have answered: no type change, no choices added or removed. */
  locked: boolean;
  onChange: (fn: (p: QPart) => QPart) => void;
  onRemove: () => void;
}

/** One part a), b), c) of a question in the editor: its text, answer type,
 *  points, the answer key for that type, and the worked solution. */
export default function PartEditor({ part: p, index: pi, questionNo, partCount, locked, onChange, onRemove }: Props) {
  const label = `${questionNo}${PART_LABELS[pi]}`;
  const numberBad = p.answerType === "number" && (p.key.value ?? "").trim() !== "" && parseNumber(p.key.value) == null;
  return (
    <div className="cls-pedit">
      <div className="cls-pedit-row">
        <span className="qv-label">{PART_LABELS[pi]})</span>
        <MathField
          className="cls-grow"
          value={p.prompt}
          placeholder={partCount === 1 ? "Part text (optional)" : "Cost of 30 minutes in €?"}
          aria-label={`Part ${label}`}
          onChange={(v) => onChange((x) => ({ ...x, prompt: v }))}
        />
        <select
          value={p.answerType}
          disabled={locked}
          aria-label={`Answer type ${label}`}
          onChange={(e) => {
            const t = e.target.value as AnswerType;
            onChange((x) => ({
              ...x,
              answerType: t,
              // the other types' fields stay, so switching back loses nothing; saving keeps only this type's
              key: x.key,
              choices:
                t === "choice" && x.choices.length === 0
                  ? [
                      { id: "c1", text: "" },
                      { id: "c2", text: "" },
                    ]
                  : x.choices,
            }));
          }}
        >
          {(Object.keys(TYPE_LABEL) as AnswerType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <input
          className="cls-points"
          type="number"
          min={0}
          max={100}
          value={p.points}
          aria-label={`Points ${label}`}
          onChange={(e) => onChange((x) => ({ ...x, points: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
        />
        <span className="cls-muted">pt</span>
        <button
          className="choice-x"
          disabled={locked || partCount === 1}
          aria-label={`Remove part ${label}`}
          onClick={onRemove}
        >
          ×
        </button>
      </div>

      {p.answerType === "number" ? (
        <div className="cls-pedit-row">
          <span className="cls-muted cls-key-label">Answer</span>
          <input
            className={`cls-key ${numberBad ? "bad" : ""}`}
            value={p.key.value ?? ""}
            placeholder="8   or 7/8   or 0,875"
            aria-label={`Answer ${label}`}
            onChange={(e) => onChange((x) => ({ ...x, key: { ...x.key, value: e.target.value } }))}
          />
          <span className="cls-muted">±</span>
          <input
            className="cls-points"
            value={p.key.tolerance ?? ""}
            placeholder="0"
            aria-label={`Tolerance ${label}`}
            onChange={(e) => onChange((x) => ({ ...x, key: { ...x.key, tolerance: e.target.value } }))}
          />
          {numberBad && <span className="cls-warn">not a number the app can check</span>}
          {!numberBad && !(p.key.value ?? "").trim() && <span className="cls-warn">missing</span>}
        </div>
      ) : p.answerType === "text" ? (
        <div className="cls-pedit-row cls-text-key">
          <span className="cls-muted cls-key-label">Answer</span>
          <textarea
            className="cls-key cls-grow"
            rows={Math.max(1, Math.min(4, (p.key.accepted ?? []).length))}
            value={(p.key.accepted ?? []).join("\n")}
            placeholder={"ja\nyes   (one accepted answer per line)"}
            aria-label={`Accepted answers ${label}`}
            onChange={(e) => onChange((x) => ({ ...x, key: { ...x.key, accepted: e.target.value.split("\n") } }))}
          />
          <label className="cls-check">
            <input
              type="checkbox"
              checked={p.key.match_case === true}
              onChange={(e) => onChange((x) => ({ ...x, key: { ...x.key, match_case: e.target.checked } }))}
            />
            Case matters
          </label>
          {!keyIsComplete("text", p.key) && <span className="cls-warn">missing</span>}
        </div>
      ) : (
        <div className="choices-edit">
          {p.choices.map((c) => {
            const on = (p.key.correct ?? []).includes(c.id);
            return (
              <div className="choice-edit" key={c.id}>
                <input
                  type="checkbox"
                  checked={on}
                  aria-label="Correct"
                  onChange={() =>
                    onChange((x) => {
                      const cur = x.key.correct ?? [];
                      const next = on ? cur.filter((id) => id !== c.id) : [...cur, c.id];
                      return { ...x, key: { ...x.key, correct: next } };
                    })
                  }
                />
                <MathField
                  className="cls-grow"
                  value={c.text}
                  placeholder="Choice"
                  aria-label={`Choice ${label}`}
                  onChange={(v) =>
                    onChange((x) => ({
                      ...x,
                      choices: x.choices.map((y) => (y.id === c.id ? { ...y, text: v } : y)),
                    }))
                  }
                />
                <button
                  className="choice-x"
                  disabled={locked || p.choices.length <= 2}
                  aria-label="Remove choice"
                  onClick={() =>
                    onChange((x) => ({
                      ...x,
                      choices: x.choices.filter((y) => y.id !== c.id),
                      key: { ...x.key, correct: (x.key.correct ?? []).filter((id) => id !== c.id) },
                    }))
                  }
                >
                  ×
                </button>
              </div>
            );
          })}
          {/* right-aligned, under the choices, so it is not taken for "+ Sub-question" */}
          <div className="cls-choice-foot">
            {(p.key.correct ?? []).length === 0 && <span className="cls-warn">tick the correct choice(s)</span>}
            {!locked && (
              <button
                className="link"
                onClick={() => onChange((x) => ({ ...x, choices: [...x.choices, { id: nextChoiceId(x), text: "" }] }))}
              >
                + Choice
              </button>
            )}
          </div>
        </div>
      )}

      <MathField
        value={p.solution}
        placeholder="Worked solution, shown after answering (optional)"
        aria-label={`Solution ${label}`}
        onChange={(v) => onChange((x) => ({ ...x, solution: v }))}
      />
    </div>
  );
}
