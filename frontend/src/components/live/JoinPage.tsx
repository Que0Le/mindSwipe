import { useEffect, useState, type FormEvent } from "react";
import type { Identity, LiveSeat } from "../../types";
import { getLiveSeat, joinLiveGroup, leaveLiveGroup, myLiveGroups, newLiveGroup } from "../../api";
import { cleanCode, liveDraftKey, showCode } from "../../liveGroup";
import { navigate } from "../../nav";
import { errText } from "../../errors";
import { readText, writeText } from "../../storage";
import { ask, tell } from "../Ask";
import TopBar from "../TopBar";
import { useLoad } from "../useLoad";
import { dayTimeLabel, plural } from "../classroom/format";
import { startPresenting } from "../classroom/usePresenting";
import LivePlayer from "./LivePlayer";
import { usePoll } from "./usePoll";

const POLL_MS = 6000;
/** The last live practice joined on this device: the way back in from /join. */
const LAST_KEY = "ms_join_code";

/** Not in the live practice (until the form is sent), or over with nothing to read. */
const settled = (s: LiveSeat | null) => s === null || (s.state === "ended" && s.taskId == null);

interface Props {
  /** From the address (the QR code's link); null on /join itself. */
  code: string | null;
  identity: Identity;
  onClose: () => void;
}

/** Live practice: type the code and a name, then wait for the teacher and
 *  practise. Open to anyone; a teacher also starts one here. */
export default function JoinPage({ code, identity, onClose }: Props) {
  const seat = usePoll(code ? () => getLiveSeat(code) : null, POLL_MS, settled);
  const me = seat.data;
  const isIn = me != null;
  useEffect(() => {
    if (code && isIn) writeText(LAST_KEY, code);
  }, [code, isIn]);

  async function notYou() {
    if (!code || !me) return;
    const ok = await ask({
      title: `Not ${me.name}?`,
      message: `Someone else can then join on this device under their own name. ${me.name} can't go on here.`,
      confirm: "Not me",
    });
    if (!ok) return;
    try {
      await leaveLiveGroup(code);
      writeText(LAST_KEY, null);
      // the next person must not find half-typed answers
      if (me.taskId != null) writeText(liveDraftKey(me.taskId), null);
      await seat.refresh();
    } catch (e) {
      await tell("That did not work", errText(e, "Check the connection and try again."));
    }
  }

  if (me?.taskId != null)
    return <LivePlayer key={me.taskId} taskId={me.taskId} me={me} onNotYou={notYou} onRefused={seat.refresh} onClose={onClose} />;

  return (
    <div className="cls">
      <TopBar
        onHome={onClose}
        here="join"
        navLabel="Live practice"
        nav={
          <span className="cls-tab on" aria-current="page">
            Live practice
          </span>
        }
      />
      <main className="cls-body">
        <div className="cls-page jn-page">
          {code && me === undefined ? (
            <p className="sec-empty">{seat.error ?? "Loading…"}</p>
          ) : code && me ? (
            <Waiting me={me} code={code} onNotYou={notYou} />
          ) : (
            <>
              <JoinForm code={code} onJoined={(c) => (c === code ? void seat.refresh() : navigate(`/join/${c}`, code != null))} />
              {!code && <BackIn />}
              <Teacher identity={identity} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Waiting({ me, code, onNotYou }: { me: LiveSeat; code: string; onNotYou: () => void }) {
  if (me.state === "removed")
    return (
      <div className="cls-box jn-box">
        <h1>You are not in this live practice any more</h1>
        <p className="cls-muted">Your teacher took this device out. Talk to your teacher if that was a mistake.</p>
      </div>
    );
  if (me.state === "ended")
    return (
      <div className="cls-box jn-box">
        <h1>This live practice has ended</h1>
        <button className="btn-secondary" onClick={() => navigate("/join", true)}>
          Join with another code
        </button>
      </div>
    );
  return (
    <div className="cls-box jn-box" role="status">
      <h1>You're in. Waiting for the teacher.</h1>
      <p>
        You are <strong>{me.name}</strong>{" "}
        <button className="link" onClick={onNotYou}>
          Not you?
        </button>
      </p>
      <p className="cls-muted">Code {showCode(code)}. The questions appear here by themselves.</p>
    </div>
  );
}

function JoinForm({ code, onJoined }: { code: string | null; onJoined: (code: string) => void }) {
  const [typed, setTyped] = useState(code ? showCode(code) : "");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = cleanCode(typed) !== "" && name.trim().length >= 2;

  async function join(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await joinLiveGroup(cleanCode(typed), name);
      onJoined(cleanCode(typed));
    } catch (err) {
      setError(errText(err, "Could not join. Check the connection and try again."));
      setBusy(false);
    }
  }

  return (
    <form className="cls-box jn-box" onSubmit={join}>
      <h1>Live practice</h1>
      <p className="cls-muted">The whole class at once. No account, no marks.</p>
      <label className="fld">
        <span>Code</span>
        <input
          className="jn-code"
          value={typed}
          autoFocus={!code}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={12}
          onChange={(e) => setTyped(e.target.value.toUpperCase())}
        />
      </label>
      <label className="fld">
        <span>Your name</span>
        <input
          value={name}
          autoFocus={code != null}
          autoComplete="off"
          spellCheck={false}
          maxLength={30}
          placeholder="Michael D."
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <p className="cls-muted">First name and one letter are enough. Your teacher sees your name and your answers.</p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn-primary" disabled={!ready || busy}>
        {busy ? "Joining…" : "Join"}
      </button>
    </form>
  );
}

/** Left the page by accident: one click back in. */
function BackIn() {
  const last = readText(LAST_KEY);
  const me = useLoad(last ? () => getLiveSeat(last) : null, [last]).data;
  const ended = me?.state === "ended";
  if (!last || !me || me.state === "removed" || (ended && me.taskId == null)) return null;
  return (
    <div className="cls-box jn-back">
      <span>
        You {ended ? "were" : "are"} in live practice {showCode(last)} as <strong>{me.name}</strong>
      </span>
      <button className="btn-secondary btn-sm" onClick={() => navigate(`/join/${last}`)}>
        {ended ? "See my answers" : "Go back in"}
      </button>
    </div>
  );
}

/** Starting live practice, and the ones of the last two weeks. */
function Teacher({ identity }: { identity: Identity }) {
  const isTeacher = identity.role === "teacher" || identity.role === "tenant_admin";
  const groups = useLoad(isTeacher ? myLiveGroups : null, [isTeacher]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isTeacher) return identity.isAnonymous ? <p className="cls-muted">Teacher? Sign in to start live practice.</p> : null;

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const id = await newLiveGroup();
      startPresenting(); // the QR code is for the projector
      navigate(`/join/host/${id}`);
    } catch (e) {
      setError(errText(e, "Could not start live practice."));
      setBusy(false);
    }
  }

  const problem = error ?? groups.error;
  return (
    <section className="cls-box jn-teacher" aria-labelledby="jn-teacher">
      <div className="cls-row">
        <h2 id="jn-teacher">For teachers</h2>
        <button className="btn-primary" disabled={busy} onClick={open}>
          Start live practice
        </button>
      </div>
      <p className="cls-muted">
        Shows a QR code and a code to type. Students join with a name; you start an exercise list and see who needs help.
      </p>
      {problem && <p className="form-error">{problem}</p>}
      {groups.data?.map((g) => (
        <button key={g.id} className="jn-group" onClick={() => navigate(`/join/host/${g.id}`)}>
          <span>
            <strong>{g.title ?? `Live practice ${showCode(g.code)}`}</strong>
            <span className="cls-muted">
              {dayTimeLabel(g.createdAt)} · {plural(g.students, "student")}
            </span>
          </span>
          <span className={g.ended ? "cls-muted" : "jn-on"}>{g.ended ? "ended" : "open"}</span>
        </button>
      ))}
    </section>
  );
}
