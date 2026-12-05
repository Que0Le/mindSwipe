import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_FLAGS, type FeedSource, type Identity, type Post } from "./types";
import {
  clearUserActivity,
  getPostByPublicId,
  getUserState,
  recordAttempt,
  recordView,
  setReaction,
} from "./api";
import { ensureAuth, getIdentity, signInAs, type Persona } from "./auth";
import {
  loadAnswers,
  loadLikes,
  loadSaves,
  saveAnswers,
  saveLikes,
  saveSaves,
  type AnswerMap,
  type BoolMap,
} from "./localState";
import Dashboard from "./components/Dashboard";
import TeachDashboard from "./components/TeachDashboard";
import AuthorDashboard from "./components/AuthorDashboard";
import Feed from "./components/Feed";
import Detail from "./components/Detail";
import Classroom from "./components/classroom/Classroom";
import TaskPlayer from "./components/classroom/TaskPlayer";
import Explore from "./components/explore/Explore";
import { isClassPath } from "./components/classroom/routes";
import ClassLogin from "./components/ClassLogin";

type View = "dashboard" | "swipe" | "teach" | "author" | "class" | "task" | "explore";

function sourceTitle(s: FeedSource): string {
  switch (s.type) {
    case "topic":
      return s.topic;
    case "playlist":
      return s.title ?? "Playlist";
    case "assignment":
      return s.title ?? "Assignment";
    case "random":
      return "My topics";
    case "review":
      return "Due today";
    default:
      return "All cards";
  }
}

// Deep links carry an opaque public token (/swipe?c=<token>), not the integer
// PK — so the library can't be walked by id. Access is still RLS-gated.
function parseCardToken(): string | null {
  const raw = new URLSearchParams(window.location.search).get("c");
  return raw && /^[A-Za-z0-9]{6,32}$/.test(raw) ? raw : null;
}

// Each top-level view has its own real URL path, so pages are linkable,
// refreshable, and unwound one step at a time by the browser Back button.
function pathView(): View {
  const p = window.location.pathname;
  if (p.startsWith("/teach")) return "teach";
  if (p.startsWith("/author")) return "author"; // incl. /author/<tab>
  if (p.startsWith("/swipe")) return "swipe";
  if (isClassPath(p)) return "class"; // /classes/..., /lists/...
  if (/^\/task\/\d+/.test(p)) return "task";
  if (p === "/explore" || p.startsWith("/explore/")) return "explore";
  return "dashboard";
}

function pathTaskId(): number | null {
  const m = /^\/task\/(\d+)/.exec(window.location.pathname);
  return m ? Number(m[1]) : null;
}

export default function App() {
  // Deep link (YouTube-Shorts style): /swipe?id=N — or legacy /?id=N — lands
  // straight on that card in the feed. The id is the real post id; access is
  // gated by RLS, not by secrecy.
  const initialToken = useRef<string | null>(parseCardToken()).current;
  const initialView = useRef<View>(
    pathView() !== "dashboard" ? pathView() : initialToken ? "swipe" : "dashboard"
  ).current;

  const [identity, setIdentity] = useState<Identity | null>(null);
  const [view, setView] = useState<View>(initialView);
  const [source, setSource] = useState<FeedSource>({ type: "all" });
  // The card the feed should open on; resolved from the deep-link token, then
  // cleared once the user starts a fresh session (which begins at the top).
  const [feedInitialId, setFeedInitialId] = useState<number | null>(null);
  const [openPost, setOpenPost] = useState<Post | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [taskId, setTaskId] = useState<number | null>(() => pathTaskId());
  const [classLogin, setClassLogin] = useState(false);

  const [likes, setLikes] = useState<BoolMap>(() => loadLikes());
  const [saves, setSaves] = useState<BoolMap>(() => loadSaves());
  const [answers, setAnswers] = useState<AnswerMap>(() => loadAnswers());

  // A review asks answered cards again, so it keeps its own answers per session.
  const [reviewAnswers, setReviewAnswers] = useState<AnswerMap>({});

  const viewed = useRef<Set<number>>(new Set());
  // True while the detail overlay is open, so swipe-driven URL updates don't
  // overwrite the detail history entry.
  const inDetailRef = useRef(false);
  const synthDone = useRef(false);

  // Sign in (remembered persona, default Public/anon), load identity + state.
  useEffect(() => {
    let alive = true;
    ensureAuth()
      .then(() => Promise.all([getIdentity(), getUserState()]))
      .then(([id, state]) => {
        if (!alive) return;
        setIdentity(id);
        // The server wins over the local copy, so cleared or reset data does
        // not keep showing from this browser.
        if (state) {
          setLikes(state.likes);
          saveLikes(state.likes);
          setAnswers(state.answers);
          saveAnswers(state.answers);
        }
      })
      .catch(() => {
        if (alive)
          setIdentity({
            userId: "",
            isAnonymous: true,
            tenantId: null,
            role: null,
            displayName: null,
            plan: null,
            flags: DEFAULT_FLAGS,
          });
      });
    return () => {
      alive = false;
    };
  }, []);

  // On any deep load that isn't the plain dashboard, synthesise a dashboard
  // entry underneath so Back / Home returns to the dashboard, and normalise the
  // URL to a clean path for the landing view.
  useEffect(() => {
    if (synthDone.current) return;
    synthDone.current = true;
    if (initialView === "dashboard" && !initialToken) {
      if (window.location.search) window.history.replaceState({ ms: "dashboard" }, "", "/");
      return;
    }
    // Preserve the exact landing URL (incl. sub-tabs like /author/playlists);
    // a bare card deep link is normalised to /swipe?c=<token>.
    const url =
      initialView === "swipe" && !window.location.pathname.startsWith("/swipe")
        ? initialToken
          ? `/swipe?c=${initialToken}`
          : "/swipe"
        : window.location.pathname + window.location.search;
    window.history.replaceState({ ms: "dashboard" }, "", "/");
    window.history.pushState({ ms: initialView, c: initialToken ?? undefined }, "", url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resolve the deep-link token to the card's internal id for the feed cursor.
  useEffect(() => {
    if (initialToken) getPostByPublicId(initialToken).then((p) => p && setFeedInitialId(p.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // History: dashboard (base) → swipe → detail, each one level deep, so the
  // browser/OS back button unwinds exactly one step at a time.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const st = e.state as { ms?: string; c?: string } | null;
      // Prefer the history entry's marker; fall back to the URL path (e.g. a
      // bookmarked /teach the user navigated into with no stored state).
      const ms = st?.ms ?? pathView();
      if (ms === "detail") {
        inDetailRef.current = true;
        if (st?.c) getPostByPublicId(st.c).then((p) => p && setOpenPost(p));
        setView("swipe");
      } else if (ms === "swipe") {
        inDetailRef.current = false;
        setOpenPost(null);
        setView("swipe");
      } else if (ms === "teach") {
        inDetailRef.current = false;
        setOpenPost(null);
        setView("teach");
      } else if (ms === "author") {
        inDetailRef.current = false;
        setOpenPost(null);
        setView("author");
      } else if (ms === "class") {
        inDetailRef.current = false;
        setOpenPost(null);
        setView("class");
      } else if (ms === "explore") {
        inDetailRef.current = false;
        setOpenPost(null);
        setView("explore");
      } else if (ms === "task") {
        inDetailRef.current = false;
        setOpenPost(null);
        setTaskId(pathTaskId());
        setView("task");
      } else {
        inDetailRef.current = false;
        setOpenPost(null);
        setView("dashboard");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const startSession = useCallback((s: FeedSource) => {
    setSource(s);
    setReviewAnswers({});
    setFeedInitialId(null); // an explicit session starts at the top
    setView("swipe");
    viewed.current = new Set();
    inDetailRef.current = false;
    window.history.pushState({ ms: "swipe" }, "", "/swipe");
  }, []);

  const openTeach = useCallback(() => {
    setView("teach");
    window.history.pushState({ ms: "teach" }, "", "/teach");
  }, []);

  const openAuthor = useCallback(() => {
    setView("author");
    window.history.pushState({ ms: "author" }, "", "/author");
  }, []);

  const openClass = useCallback((path = "/classes") => {
    window.history.pushState({ ms: "class" }, "", path);
    setView("class");
  }, []);

  const openExplore = useCallback(() => {
    window.history.pushState({ ms: "explore" }, "", "/explore");
    setView("explore");
  }, []);

  const openTask = useCallback((id: number) => {
    setTaskId(id);
    setView("task");
    window.history.pushState({ ms: "task" }, "", `/task/${id}`);
  }, []);

  const exitToDashboard = useCallback(() => {
    const ms = (window.history.state as { ms?: string } | null)?.ms;
    if (ms && ms !== "dashboard") window.history.back();
    else {
      setView("dashboard");
      window.history.replaceState({ ms: "dashboard" }, "", "/");
    }
  }, []);

  // "Up" from the classroom or an exercise list: always the dashboard, never
  // just the previous page.
  const upToDashboard = useCallback(() => {
    setView("dashboard");
    window.history.pushState({ ms: "dashboard" }, "", "/");
  }, []);

  const openDetail = useCallback((post: Post) => {
    inDetailRef.current = true;
    window.history.pushState({ ms: "detail", c: post.publicId }, "", `/swipe?c=${post.publicId}`);
    setOpenPost(post);
  }, []);

  const closeDetail = useCallback(() => {
    inDetailRef.current = false;
    if ((window.history.state as { ms?: string } | null)?.ms === "detail") window.history.back();
    else setOpenPost(null);
  }, []);

  // Mirror the active card in the URL (Shorts-style), via replaceState so
  // swiping never floods history — Back still exits straight to the dashboard.
  const onActiveChange = useCallback((post: Post | null) => {
    if (!post) return;
    if (!inDetailRef.current) {
      window.history.replaceState({ ms: "swipe" }, "", `/swipe?c=${post.publicId}`);
    }
    if (!viewed.current.has(post.id)) {
      viewed.current.add(post.id);
      void recordView(post.id);
    }
  }, []);

  async function switchPersona(p: Persona) {
    // Each persona has its own namespaced localStorage, so no wipe is needed —
    // the reload re-hydrates from the new persona's cache + the server.
    try {
      if (!(await signInAs(p))) return;
    } catch (e) {
      window.alert(`Sign-in failed: ${e instanceof Error ? e.message : "unknown error"}`);
      return;
    }
    window.location.reload();
  }

  function toggleLike(id: number) {
    const nextLiked = !likes[id];
    setLikes((prev) => {
      const next = { ...prev };
      if (nextLiked) next[id] = true;
      else delete next[id];
      saveLikes(next);
      return next;
    });
    void setReaction(id, "like", nextLiked);
  }

  function toggleSave(id: number) {
    setSaves((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next[id]) delete next[id];
      saveSaves(next);
      return next;
    });
  }

  async function clearAll() {
    setMenuOpen(false);
    setAnswers({});
    saveAnswers({});
    setReviewAnswers({});
    setLikes({});
    saveLikes({});
    setSaves({});
    saveSaves({});
    viewed.current = new Set();
    setResetToken((t) => t + 1);
    try {
      await clearUserActivity();
    } catch {
      /* best-effort */
    }
  }

  function recordAnswer(id: number, choiceIds: string[], durationMs?: number) {
    const reviewing = source.type === "review";
    if (reviewing ? reviewAnswers[id] : answers[id]) return;
    if (reviewing) setReviewAnswers((prev) => ({ ...prev, [id]: choiceIds }));
    setAnswers((prev) => {
      const next = { ...prev, [id]: choiceIds };
      saveAnswers(next);
      return next;
    });
    void recordAttempt(id, choiceIds, durationMs);
  }

  if (!identity) {
    return (
      <div className="app">
        <div className="splash">Loading…</div>
      </div>
    );
  }

  if (view === "teach") {
    return (
      <div className="app">
        <TeachDashboard identity={identity} onClose={exitToDashboard} />
      </div>
    );
  }

  if (view === "class") {
    return (
      <div className="app">
        <Classroom
          identity={identity}
          onClose={upToDashboard}
          onSwitchPersona={switchPersona}
          onClassLogin={() => setClassLogin(true)}
        />
        {classLogin && <ClassLogin onClose={() => setClassLogin(false)} onSignedIn={() => window.location.reload()} />}
      </div>
    );
  }

  if (view === "explore") {
    return (
      <div className="app">
        <Explore onClose={upToDashboard} onSwitchPersona={switchPersona} onClassLogin={() => setClassLogin(true)} />
        {classLogin && <ClassLogin onClose={() => setClassLogin(false)} onSignedIn={() => window.location.reload()} />}
      </div>
    );
  }

  if (view === "task" && taskId != null) {
    return (
      <div className="app">
        <TaskPlayer taskId={taskId} onClose={upToDashboard} />
      </div>
    );
  }

  if (view === "author") {
    return (
      <div className="app">
        <AuthorDashboard identity={identity} onClose={exitToDashboard} />
      </div>
    );
  }

  if (view === "dashboard") {
    return (
      <div className="app">
        <Dashboard
          identity={identity}
          onStartSession={startSession}
          onSwitchPersona={switchPersona}
          onOpenTeach={openTeach}
          onOpenAuthor={openAuthor}
          onOpenClass={openClass}
          onOpenTask={openTask}
          onOpenExplore={openExplore}
          onClassLogin={() => setClassLogin(true)}
        />
        {classLogin && <ClassLogin onClose={() => setClassLogin(false)} onSignedIn={() => window.location.reload()} />}
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <button className="back" onClick={exitToDashboard} aria-label="Back to dashboard">
          ← Home
        </button>
        <span className="swipe-title">{sourceTitle(source)}</span>
        <div className="menu">
          <button
            className="menu-btn"
            aria-label="More options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            ⋮
          </button>
          {menuOpen && (
            <>
              <div className="menu-scrim" onClick={() => setMenuOpen(false)} />
              <div className="menu-pop" role="menu">
                <button role="menuitem" className="menu-item" onClick={clearAll}>
                  Clear all
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <Feed
        source={source}
        initialId={feedInitialId}
        likes={likes}
        saves={saves}
        answers={source.type === "review" ? reviewAnswers : answers}
        onExit={exitToDashboard}
        onToggleLike={toggleLike}
        onToggleSave={toggleSave}
        onAnswer={recordAnswer}
        onOpen={openDetail}
        onActiveChange={onActiveChange}
        resetToken={resetToken}
      />

      {openPost && <Detail post={openPost} identity={identity} onClose={closeDetail} />}
    </div>
  );
}
