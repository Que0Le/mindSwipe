import type { LiveView } from "../../types";
import { ask } from "../Ask";
import Switch from "../Switch";
import { plural } from "../classroom/format";

/** The list on now: checking it for everyone, and showing the class's answers. */
export default function RunningList(props: {
  view: LiveView;
  /** Students who answered everything; null until the list is loaded. */
  finished: number | null;
  present: number;
  onCheck: () => Promise<void>;
  onShow: (on: boolean) => Promise<void>;
}) {
  const { view: v, finished, present, onCheck, onShow } = props;
  async function check() {
    const open = finished == null ? null : present - finished;
    const note =
      open == null ? "How many have finished is not known. " : open > 0 ? `${plural(open, "student")} ${open === 1 ? "has" : "have"} not finished. ` : "";
    const ok = await ask({
      title: "Check for everyone?",
      message: `${note}Nobody can change an answer after this, and every student sees their results.`,
      confirm: "Check",
    });
    if (ok) await onCheck();
  }
  if (!v.released)
    return (
      <div className="cls-box cls-row">
        <span>
          {finished != null && (
            <>
              <strong>
                {finished} of {present}
              </strong>{" "}
              have submitted everything.{" "}
            </>
          )}
          Students see no results yet.
        </span>
        <button className="btn-primary" onClick={() => void check()}>
          Check for everyone
        </button>
      </div>
    );
  return (
    <div className="cls-box cls-row">
      <span>
        {v.together && "Checked. "}
        {v.shown ? "Students see the class's answers" : "Students see only their own answers"}
        <span className="cls-muted"> {v.shown && "(from 5 answers on, no names)"}</span>
      </span>
      <Switch on={v.shown} label="Show to students" onChange={(on) => void onShow(on)} />
    </div>
  );
}
