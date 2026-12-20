import { useState } from "react";
import type { LiveView } from "../../types";
import { checkLiveTask, endLiveGroup, getLiveTask, getLiveView, setLiveJoining, showLiveAnswers, startLiveTask } from "../../api";
import { gradedParts, showCode, studentRows } from "../../liveGroup";
import { navigate } from "../../nav";
import { errText } from "../../errors";
import { ask } from "../Ask";
import Switch from "../Switch";
import TopBar from "../TopBar";
import { useLoad } from "../useLoad";
import { Unavailable } from "../classroom/BackBar";
import { DAY, dayLabel, plural } from "../classroom/format";
import { usePresenting } from "../classroom/usePresenting";
import LiveResults from "./LiveResults";
import QrCode from "./QrCode";
import RunningList from "./RunningList";
import StartList from "./StartList";
import Students from "./Students";
import { usePoll } from "./usePoll";

const POLL_MS = 4000;
/** Groups are deleted this many days after they were opened (migration 0039). */
const KEPT_DAYS = 14;

/** A teacher's group: the QR code and the code to join, who is in, the
 *  exercise list on now and how it goes. Presenting (on for a new group) hides
 *  the names and, until asked for, the answers. */
export default function HostPage({ groupId, onClose }: { groupId: number; onClose: () => void }) {
  const group = usePoll(
    () => getLiveView(groupId),
    POLL_MS,
    (v) => v.ended
  );
  const [presenting, setPresenting] = usePresenting();
  const [error, setError] = useState<string | null>(null);
  const [joinShown, setJoinShown] = useState<boolean | null>(null);
  const v = group.data;
  const taskId = v?.taskId ?? null;
  const task = useLoad(taskId != null ? () => getLiveTask(groupId) : null, [taskId]);

  if (!v)
    return group.error ? (
      <Unavailable backLabel="← Live practice" onBack={() => navigate("/join")} message={group.error} />
    ) : (
      <div className="splash">Loading…</div>
    );

  /** Does a change, then shows the group as it is now. */
  async function act(change: () => Promise<unknown>) {
    setError(null);
    try {
      await change();
    } catch (e) {
      setError(errText(e, "That did not work. Check the connection and try again."));
    }
    await group.refresh();
  }
  async function end() {
    const ok = await ask({
      title: "End this live practice?",
      message: `Students can't answer any more${v?.released === false && taskId != null ? ", and see their results" : ""}. You can still look at the answers.`,
      confirm: "End live practice",
      danger: true,
    });
    if (ok) await act(() => endLiveGroup(groupId));
  }

  const questions = task.data?.set.questions ?? [];
  const parts = gradedParts(questions.flatMap((q) => q.parts));
  const rows = studentRows(v, parts);
  const present = v.students.filter((s) => !s.removed).length;
  // large until a list is on, then out of the way: latecomers can still join
  const showJoin = !v.ended && v.joiningOpen && (joinShown ?? taskId == null);
  const problem = error ?? group.error;

  return (
    <div className="cls">
      <TopBar
        onHome={onClose}
        here="join"
        navLabel="Live practice"
        nav={
          <button className="cls-tab" onClick={() => navigate("/join")}>
            ← Live practice
          </button>
        }
      />
      <main className="cls-body">
        <div className="cls-page">
          <div className="cls-box cls-head jn-head">
            <h1 className="cls-h1">Live practice {showCode(v.code)}</h1>
            <span className="cls-muted">
              {plural(present, "student")} ·{" "}
              {v.ended ? "ended" : `ends ${new Date(v.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
            </span>
            <span className="cls-grow" />
            <Switch on={presenting} label="Presenting" title="For the projector: no names, answers hidden, larger text" onChange={setPresenting} />
          </div>

          {v.ended ? (
            <p className="cls-notice">This live practice has ended. Its names and answers are deleted on {deletedOn(v)}.</p>
          ) : (
            <div className="cls-actions">
              {v.joiningOpen && taskId != null && (
                <button className="btn-secondary btn-sm" onClick={() => setJoinShown(!showJoin)}>
                  {showJoin ? "Hide code" : "Show code"}
                </button>
              )}
              <button className="btn-secondary btn-sm" onClick={() => void act(() => setLiveJoining(groupId, !v.joiningOpen))}>
                {v.joiningOpen ? "Close joining" : "Open joining"}
              </button>
              <button className="btn-secondary btn-sm" onClick={() => void end()}>
                End live practice
              </button>
            </div>
          )}
          {problem && (
            <p className="form-error" role="alert">
              {problem}
            </p>
          )}
          {!v.joiningOpen && !v.ended && <p className="cls-notice">Joining is closed. Students who are in can go on.</p>}

          {showJoin && <JoinBox code={v.code} />}
          {taskId != null && (
            <RunningList
              view={v}
              finished={task.data ? rows.filter((r) => !r.removed && r.answered === parts.length).length : null}
              present={present}
              onCheck={() => act(() => checkLiveTask(taskId))}
              onShow={(on) => act(() => showLiveAnswers(taskId, on))}
            />
          )}
          {!v.ended && <StartList view={v} onStart={(setId, together) => act(() => startLiveTask(groupId, setId, together))} />}

          <h2 className="cls-h2">Students</h2>
          {presenting ? (
            <div className="cls-box cls-row">
              <span>
                <strong className="jn-count">{present}</strong> joined
              </span>
              <span className="cls-muted">Names are hidden while presenting.</span>
              <button className="btn-secondary btn-sm" onClick={() => setPresenting(false)}>
                Show names
              </button>
            </div>
          ) : (
            <Students rows={rows} answers={v.answers} questions={questions} act={act} />
          )}

          {task.error && <p className="form-error">{task.error}</p>}
          {task.data && (
            <LiveResults
              key={taskId}
              view={v}
              set={task.data.set}
              keys={task.data.keys}
              students={present}
              presenting={presenting}
              act={act}
            />
          )}
        </div>
      </main>
    </div>
  );
}

/** A group runs 90 minutes at most, so its end gives the day it was opened. */
function deletedOn(v: LiveView): string {
  return dayLabel(new Date(Date.parse(v.endsAt) + KEPT_DAYS * DAY).toISOString());
}

function JoinBox({ code }: { code: string }) {
  const { origin, host } = window.location;
  return (
    <section className="cls-box jn-join" aria-label="How to join">
      <QrCode text={`${origin}/join/${code}`} label={`QR code to join live practice ${showCode(code)}`} />
      <div>
        <p>Scan, or go to</p>
        <p className="jn-address">{host}/join</p>
        <p>and type</p>
        <p className="jn-bigcode">{showCode(code)}</p>
      </div>
    </section>
  );
}
