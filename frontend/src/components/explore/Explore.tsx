import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PartFeedback, PartResponse, PublicSet, ReactionKind, Reactions } from "../../types";
import { checkPractice, exploreSets, exploreTags, getPracticeSet, reactPart } from "../../api";
import TopBar from "../TopBar";
import QuestionPlayer from "../classroom/QuestionPlayer";
import { Unavailable } from "../classroom/BackBar";
import { shuffleQuestions } from "../../shuffle";
import { errText } from "../../errors";
import { useLoad } from "../useLoad";
import { navigate, useOnBack, usePath } from "../../nav";

interface Props {
  onClose: () => void;
}

/** /explore/<id>: practising set <id>; /explore?q=…: the search. */
function setIdOf(path: string): number | null {
  const m = /^\/explore\/(\d+)/.exec(path);
  return m ? Number(m[1]) : null;
}
const queryFromUrl = () => new URLSearchParams(window.location.search).get("q") ?? "";
const searchUrl = (q: string) => (q.trim() ? `/explore?q=${encodeURIComponent(q.trim())}` : "/explore");

/** Public sets anyone signed in can find and practise: search a word or a
 *  tag, open a set, swipe through it. Answers are graded on the server. */
export default function Explore({ onClose }: Props) {
  const setId = setIdOf(usePath());
  const [query, setQuery] = useState(queryFromUrl);
  // whether the set was opened from the search here, so "back" can go back
  const fromSearch = useRef(false);

  useOnBack(() => setQuery(queryFromUrl()));

  const openSet = (id: number) => {
    fromSearch.current = true;
    navigate(`/explore/${id}`);
  };
  const backToSearch = () => {
    if (fromSearch.current) window.history.back();
    else navigate(searchUrl(query), true);
  };

  if (setId != null) return <Practice key={setId} setId={setId} onBack={backToSearch} />;
  return (
    <Search
      query={query}
      onQuery={(q) => {
        setQuery(q);
        navigate(searchUrl(q), true);
      }}
      onOpen={openSet}
      onClose={onClose}
    />
  );
}

function Search(props: {
  query: string;
  onQuery: (q: string) => void;
  onOpen: (id: number) => void;
  onClose: () => void;
}) {
  const { query } = props;
  const [sets, setSets] = useState<PublicSet[] | null>(null);
  const [tags, setTags] = useState<{ tag: string; sets: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    exploreTags().then(setTags, () => {});
  }, []);

  // search as they type, a moment after the last key
  useEffect(() => {
    const n = ++latest.current;
    const timer = window.setTimeout(() => {
      exploreSets(query).then(
        (r) => {
          if (n !== latest.current) return;
          setSets(r);
          setError(null);
        },
        (e) => n === latest.current && setError(errText(e, "Could not search."))
      );
    }, query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query]);

  const words = query.trim().toLowerCase();
  return (
    <div className="cls">
      <TopBar
        onHome={props.onClose}
        navLabel="Explore"
        nav={<span className="cls-tab on">Explore</span>}
      />
      <div className="cls-body">
        <div className="ex-page">
          <input
            className="ex-search"
            type="search"
            placeholder="Search sets: a topic, a tag, a word…"
            aria-label="Search public sets"
            value={query}
            onChange={(e) => props.onQuery(e.target.value)}
          />
          {tags.length > 0 && (
            <div className="ex-tags" aria-label="Popular tags">
              {tags.map((t) => (
                <button
                  key={t.tag}
                  className={`ex-tag ${words === t.tag.toLowerCase() ? "on" : ""}`}
                  onClick={() => props.onQuery(words === t.tag.toLowerCase() ? "" : t.tag)}
                >
                  #{t.tag} <small>{t.sets}</small>
                </button>
              ))}
            </div>
          )}

          {error && <p className="form-error">{error}</p>}
          {sets === null ? (
            <p className="sec-empty">Loading…</p>
          ) : sets.length === 0 ? (
            <p className="sec-empty">{query.trim() ? `No public sets for “${query.trim()}”.` : "No public sets yet."}</p>
          ) : (
            <>
              <p className="cls-muted ex-count">
                {sets.length} {sets.length === 1 ? "set" : "sets"}
                {query.trim() ? ` for “${query.trim()}”` : ", most practised first"}
              </p>
              {sets.map((s) => (
                <SetCard key={s.id} set={s} onOpen={() => props.onOpen(s.id)} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SetCard({ set: s, onOpen }: { set: PublicSet; onOpen: () => void }) {
  const meta = [
    `${s.questions} ${s.questions === 1 ? "question" : "questions"}`,
    s.author && `by ${s.author}`,
    s.learners > 0 ? `${s.learners} ${s.learners === 1 ? "learner" : "learners"}` : "new",
  ].filter(Boolean);
  return (
    <button className="ex-card" onClick={onOpen}>
      <span className="ex-card-head">
        <strong>{s.title}</strong>
        {s.subject && <span className="ex-subject">{s.subject}</span>}
      </span>
      {s.description && <span className="ex-desc">{s.description}</span>}
      <span className="ex-meta">
        {meta.join(" · ")}
        {s.mine > 0 && <span className="ex-mine"> · you answered {s.mine}</span>}
      </span>
      {s.tags.length > 0 && (
        <span className="ex-card-tags">
          {s.tags.map((t) => (
            <span key={t}>#{t}</span>
          ))}
        </span>
      )}
    </button>
  );
}

/** Practise one set in the shared player. Every Check is graded on the
 *  server; nothing here counts for a class, and "Start over" begins again.
 *  Questions and choices come in a random order each run (shuffle.ts), and
 *  questions with changing numbers show other numbers (migration 0041). */
function Practice({ setId, onBack }: { setId: number; onBack: () => void }) {
  // where this visit starts among the variants; each run takes the next
  const [start] = useState(() => Math.floor(Math.random() * 1_000_000));
  const [round, setRound] = useState(0);
  // null: gone, not public, or could not load
  const loaded = useLoad(() => getPracticeSet(setId, start + round).catch(() => null), [setId, start, round]);
  const set = loaded.data;
  const [feedback, setFeedback] = useState<Record<number, PartFeedback>>({});

  // the variant each part belongs to, so it is graded against the numbers shown
  const variantOf = useMemo(() => {
    const out = new Map<number, number>();
    for (const q of set?.questions ?? []) if (q.variant) for (const p of q.parts) out.set(p.id, q.variant);
    return out;
  }, [set]);
  const changing = (set?.questions ?? []).some((q) => (q.variants ?? 0) > 1);

  const onCheck = useCallback(
    async (answers: { partId: number; response: PartResponse }[]) => {
      try {
        const fb = await checkPractice(setId, answers.map((a) => ({ ...a, variant: variantOf.get(a.partId) })));
        setFeedback((cur) => {
          const next = { ...cur };
          for (const f of fb) next[f.partId] = f;
          return next;
        });
      } catch (e) {
        throw new Error(errText(e, "Could not check. Try again."));
      }
    },
    [setId, variantOf]
  );

  // A new order of questions and choices on every run ("Start over" too).
  const questions = useMemo(() => (set ? shuffleQuestions(set.questions) : []), [set, round]);

  /** Show the reaction at once, then the server's counts; undo if it fails. */
  const onReact = useCallback(
    (partId: number, kind: ReactionKind | null) => {
      const setReactions = (r: Reactions) =>
        setFeedback((cur) => (cur[partId] ? { ...cur, [partId]: { ...cur[partId], reactions: r } } : cur));
      const before = feedback[partId]?.reactions ?? { groan: 0, lol: 0, heard: 0, mine: null };
      const guess = { ...before };
      if (before.mine) guess[before.mine] = Math.max(0, guess[before.mine] - 1);
      if (kind) guess[kind] += 1;
      guess.mine = kind;
      setReactions(guess);
      reactPart(setId, partId, kind).then(setReactions, () => setReactions(before));
    },
    [setId, feedback]
  );

  if (set === undefined) return <div className="splash">Loading…</div>;
  if (set === null || set.questions.length === 0)
    return <Unavailable backLabel="← Explore" onBack={onBack} message="This set is not available." />;

  const traps = Object.values(feedback).filter((f) => f.trap != null).length;
  const mine = Object.values(feedback).map((f) => f.reactions?.mine).filter(Boolean);
  const reacted = (k: ReactionKind) => mine.filter((m) => m === k).length;
  return (
    <QuestionPlayer
      key={round}
      title={set.title}
      sub={[set.subject, set.author && `by ${set.author}`, changing && "new numbers every run"].filter(Boolean).join(" · ")}
      questions={questions}
      totalPoints={set.totalPoints}
      feedback={feedback}
      summaryNote={
        <>
          {traps > 0 && <p className="cls-muted">🪤 You fell for {traps === 1 ? "one trap" : `${traps} traps`}.</p>}
          {mine.length > 0 && (
            <p className="cls-muted">
              😩 {reacted("groan")} · 😂 {reacted("lol")} · 🙄 {reacted("heard")}
            </p>
          )}
        </>
      }
      summaryActions={
        Object.keys(feedback).length > 0 && (
          <button
            className="btn-secondary"
            onClick={() => {
              setFeedback({});
              setRound((r) => r + 1);
            }}
          >
            {changing ? "New numbers" : "Start over"}
          </button>
        )
      }
      onCheck={onCheck}
      onReact={onReact}
      onClose={onBack}
      backLabel="← Explore"
      closeLabel="Back to Explore"
    />
  );
}
