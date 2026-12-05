import type { PartFeedback, PartResponse, TaskQuestion, TaskPart } from "../../types";
import MathText from "../MathText";

interface Props {
  question: TaskQuestion;
  responses: Record<number, PartResponse>;
  feedback: Record<number, PartFeedback>;
  onChange?: (partId: number, r: PartResponse) => void;
  /** Teacher preview: show the key under each part. */
  keys?: Record<number, string>;
}

function keyText(p: TaskPart, key: string | string[] | null): string {
  if (key == null) return "";
  if (p.type === "number") return String(key);
  if (p.type === "text") return (Array.isArray(key) ? key : [key]).join(" / ");
  const ids = Array.isArray(key) ? key : [key];
  return ids.map((id) => p.choices.find((c) => c.id === id)?.text ?? id).join(", ");
}

/** One question as a student sees it: the shared text, then parts a, b, c,
 *  each with its own answer field. Answered parts are locked and show the
 *  verdict, the right answer and the worked solution. */
export default function QuestionView({ question, responses, feedback, onChange, keys }: Props) {
  return (
    <div className="qv">
      <div className="qv-text">
        <span className="qv-no">{question.no}.</span> <MathText text={question.text} />
      </div>
      {question.parts.map((p) => {
        const fb = feedback[p.id];
        const r = fb ? fb.response : responses[p.id] ?? {};
        const locked = Boolean(fb) || !onChange;
        const set = (next: PartResponse) => onChange?.(p.id, next);
        const single = question.parts.length === 1 && !p.prompt;
        return (
          <div key={p.id} className={`qv-part ${fb ? (fb.correct ? "is-right" : "is-wrong") : ""}`}>
            <div className="qv-head">
              {!single && <span className="qv-label">{p.label})</span>}
              <span className="qv-prompt">
                <MathText text={p.prompt} />
              </span>
              <span className="qv-points">
                {fb ? `${fb.earned}/${fb.points}` : p.points} {p.points === 1 && !fb ? "pt" : "pts"}
              </span>
            </div>

            {p.type !== "choice" ? (
              <input
                className={`qv-input ${p.type === "text" ? "qv-input-text" : ""}`}
                inputMode={p.type === "number" ? "decimal" : "text"}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={p.type === "text" ? 200 : 60}
                placeholder="Answer"
                aria-label={`Answer ${question.no}${p.label}`}
                value={r.value ?? ""}
                disabled={locked}
                onChange={(e) => set({ value: e.target.value })}
              />
            ) : (
              <div className="qv-choices" role="group">
                {p.choices.map((c) => {
                  const picked = (r.choices ?? []).includes(c.id);
                  const right = fb && Array.isArray(fb.key) && fb.key.includes(c.id);
                  // always checkboxes: how many are right shows only if the question says so
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="checkbox"
                      aria-checked={picked}
                      disabled={locked}
                      className={`qv-choice ${picked ? "picked" : ""} ${right ? "right" : ""} ${fb && picked && !right ? "wrong" : ""}`}
                      onClick={() => {
                        const cur = r.choices ?? [];
                        set({ choices: picked ? cur.filter((x) => x !== c.id) : [...cur, c.id] });
                      }}
                    >
                      <span className="qv-box" aria-hidden="true">
                        {picked ? "☑" : "☐"}
                      </span>
                      <MathText text={c.text} />
                    </button>
                  );
                })}
              </div>
            )}

            {fb && (
              <div className="qv-feedback">
                <strong>{fb.correct ? "Right ✓" : "Not right ✗"}</strong>
                {!fb.correct && fb.key != null && (
                  <span>
                    {" "}
                    · Answer: <MathText text={keyText(p, fb.key)} />
                  </span>
                )}
                {fb.trap != null && (
                  <p className="qv-trap">
                    <strong>🪤 You fell for it.</strong>
                    {fb.trap && (
                      <>
                        {" "}
                        <MathText text={fb.trap} />
                      </>
                    )}
                  </p>
                )}
                {fb.solution && (
                  <p className="qv-solution">
                    <MathText text={fb.solution} />
                  </p>
                )}
              </div>
            )}
            {keys && keys[p.id] != null && (
              <div className="qv-key">
                Answer: <MathText text={keys[p.id]} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
