import type { PartFeedback, PartResponse, PlayerPart, PlayerQuestion, ReactionKind, Reactions } from "../../types";
import RichText from "../RichText";

interface Props {
  question: PlayerQuestion;
  responses: Record<number, PartResponse>;
  feedback: Record<number, PartFeedback>;
  onChange?: (partId: number, r: PartResponse) => void;
  /** Teacher preview: show the key under each part. */
  keys?: Record<number, string>;
  /** Teacher view of the key: `feedback` holds the right answers; no verdict,
   *  plain points, the right fields green, other accepted answers named. */
  teacher?: boolean;
  /** Reveal parts: the learner reacts to what was revealed (null: take it back). */
  onReact?: (partId: number, kind: ReactionKind | null) => void;
}

const REACTIONS: { kind: ReactionKind; emoji: string; label: string }[] = [
  { kind: "groan", emoji: "😩", label: "Groan" },
  { kind: "lol", emoji: "😂", label: "LOL" },
  { kind: "heard", emoji: "🙄", label: "Heard it" },
];

/** A revealed card: the solution, big, then the reactions. */
function Revealed({ fb, onReact }: { fb: PartFeedback; onReact?: (kind: ReactionKind | null) => void }) {
  const r: Reactions = fb.reactions ?? { groan: 0, lol: 0, heard: 0, mine: null };
  return (
    <div className="qv-revealed">
      <p className="qv-punchline">
        <RichText text={fb.solution ?? ""} />
      </p>
      {onReact && (
        <div className="qv-reactions" role="group" aria-label="Your reaction">
          {REACTIONS.map((x) => (
            <button
              key={x.kind}
              type="button"
              className={`qv-react ${r.mine === x.kind ? "on" : ""}`}
              aria-pressed={r.mine === x.kind}
              onClick={() => onReact(r.mine === x.kind ? null : x.kind)}
            >
              <span className="qv-react-emoji" aria-hidden="true">
                {x.emoji}
              </span>
              {x.label}
              {r[x.kind] > 0 && <span className="qv-react-n">{r[x.kind]}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function keyText(p: PlayerPart, key: string | string[] | null): string {
  if (key == null) return "";
  if (p.type === "number") return String(key);
  if (p.type === "text") return (Array.isArray(key) ? key : [key]).join(" / ");
  const ids = Array.isArray(key) ? key : [key];
  return ids.map((id) => p.choices.find((c) => c.id === id)?.text ?? id).join(", ");
}

/** Under a part in the teacher's view: other accepted answers, the
 *  tolerance, a missing key, and the worked solution. */
function TeacherNote({ p, fb }: { p: PlayerPart; fb: PartFeedback }) {
  const key = fb.key;
  const missing = key == null || (Array.isArray(key) ? key.length === 0 : String(key).trim() === "");
  const others = p.type === "text" && Array.isArray(key) ? key.slice(1) : [];
  if (!missing && others.length === 0 && !fb.tolerance && !fb.solution) return null;
  return (
    <div className="qv-tnote">
      {missing && <span className="cls-warn">No answer set yet</span>}
      {others.length > 0 && <span className="qv-also">Also accepted: {others.join(" · ")}</span>}
      {fb.tolerance && <span className="qv-also">Tolerance ± {fb.tolerance}</span>}
      {fb.solution && (
        <p className="qv-solution">
          <RichText text={fb.solution} />
        </p>
      )}
    </div>
  );
}

/** A wrong choice answer that still picked at least one right choice. */
function partlyRight(p: PlayerPart, fb: PartFeedback): boolean {
  if (p.type !== "choice" || fb.correct || !Array.isArray(fb.key)) return false;
  const key = fb.key;
  return (fb.response.choices ?? []).some((id) => key.includes(id));
}

/** One question as a student sees it: the shared text, then parts a, b, c,
 *  each with its own answer field. Answered parts are locked and show the
 *  verdict, the right answer and the worked solution. */
export default function QuestionView({ question, responses, feedback, onChange, keys, onReact, teacher = false }: Props) {
  return (
    <div className={`qv ${teacher ? "qv-teacher" : ""}`}>
      <div className="qv-text">
        <span className="qv-no">{question.no}.</span> <RichText text={question.text} />
      </div>
      {question.parts.map((p) => {
        const fb = feedback[p.id];
        const r = fb ? fb.response : responses[p.id] ?? {};
        const locked = Boolean(fb) || !onChange;
        const set = (next: PartResponse) => onChange?.(p.id, next);
        const single = question.parts.length === 1 && !p.prompt;
        if (p.type === "reveal") {
          // nothing to answer: the player's button reveals, then this shows it
          return (
            <div key={p.id} className="qv-part qv-reveal">
              {p.prompt && (
                <div className="qv-head">
                  {!single && <span className="qv-label">{p.label})</span>}
                  <span className="qv-prompt">
                    <RichText text={p.prompt} />
                  </span>
                </div>
              )}
              {fb && <Revealed fb={fb} onReact={onReact && ((k) => onReact(p.id, k))} />}
            </div>
          );
        }
        return (
          <div key={p.id} className={`qv-part ${fb ? (fb.correct ? "is-right" : "is-wrong") : ""}`}>
            <div className="qv-head">
              {!single && <span className="qv-label">{p.label})</span>}
              <span className="qv-prompt">
                <RichText text={p.prompt} />
              </span>
              <span className="qv-points">
                {fb && !teacher ? `${fb.earned}/${fb.points}` : p.points} {p.points === 1 && (!fb || teacher) ? "pt" : "pts"}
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
                  const right = Boolean(fb && Array.isArray(fb.key) && fb.key.includes(c.id));
                  // After the check: picked and right is green, picked and wrong is
                  // red, a right one left out is only outlined ("missed"), so a
                  // half-right answer does not look like a full one.
                  const verdict = !fb ? "" : picked ? (right ? "right" : "wrong") : right ? "missed" : "";
                  // always checkboxes: how many are right shows only if the question says so
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="checkbox"
                      aria-checked={picked}
                      disabled={locked}
                      className={`qv-choice ${picked ? "picked" : ""} ${verdict}`}
                      onClick={() => {
                        const cur = r.choices ?? [];
                        set({ choices: picked ? cur.filter((x) => x !== c.id) : [...cur, c.id] });
                      }}
                    >
                      <span className="qv-box" aria-hidden="true">
                        {picked ? "☑" : "☐"}
                      </span>
                      <span className="qv-ctext">
                        <RichText text={c.text} compact />
                      </span>
                      {verdict === "missed" && <span className="qv-missed">missed</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {fb && teacher && <TeacherNote p={p} fb={fb} />}
            {fb && !teacher && (
              <div className="qv-feedback">
                <strong>{fb.correct ? "Right ✓" : partlyRight(p, fb) ? "Partly right ✗ (no points)" : "Not right ✗"}</strong>
                {!fb.correct && fb.key != null && (
                  <span>
                    {" "}
                    · Answer: <RichText text={keyText(p, fb.key)} />
                  </span>
                )}
                {fb.trap != null && (
                  <p className="qv-trap">
                    <strong>🪤 You fell for it.</strong>
                    {fb.trap && (
                      <>
                        {" "}
                        <RichText text={fb.trap} />
                      </>
                    )}
                  </p>
                )}
                {fb.solution && (
                  <p className="qv-solution">
                    <RichText text={fb.solution} />
                  </p>
                )}
              </div>
            )}
            {keys && keys[p.id] != null && (
              <div className="qv-key">
                Answer: <RichText text={keys[p.id]} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
