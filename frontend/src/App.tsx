import { Suspense, useEffect, useMemo, useState } from "react";
import { DEFAULT_FLAGS, type Identity } from "./types";
import { ensureAuth, getIdentity, signInAs, type Persona } from "./auth";
import Dashboard from "./components/Dashboard";
import { lazyPage, PageBoundary } from "./components/lazyPage";
import { joinRoute } from "./liveGroup";
import { navigate, okToLeave, taskIdOf, usePath, viewOf } from "./nav";
import ClassLogin from "./components/ClassLogin";
import { PersonaActionsContext, type PersonaActions } from "./components/personaActions";
import { errText } from "./errors";
import { useLoad } from "./components/useLoad";
import ThemePanel from "./components/settings/ThemePanel";
import { useThemePanel } from "./themeStore";
import AskHost, { tell } from "./components/Ask";

// The app: the classroom (classes, exercise lists, tasks) and Explore (public
// sets). Each view has its own URL path (nav.ts), so pages are linkable,
// refreshable and unwound one step at a time by the browser's Back button.
// Home comes with the app; the other pages load when they are first opened.
const loadTask = () => import("./components/classroom/TaskPlayer");
const TaskPlayer = lazyPage(loadTask);
const Classroom = lazyPage(() => import("./components/classroom/Classroom"));
const Explore = lazyPage(() => import("./components/explore/Explore"));
const Market = lazyPage(() => import("./components/market/Market"));
const GraphPage = lazyPage(() => import("./components/graph/GraphPage"));
const JoinPage = lazyPage(() => import("./components/live/JoinPage"));
const HostPage = lazyPage(() => import("./components/live/HostPage"));
const Settings = lazyPage(() => import("./components/settings/Settings"));

async function switchPersona(p: Persona) {
  try {
    if (!(await signInAs(p))) return;
  } catch (e) {
    await tell("Sign-in failed", errText(e, "unknown error"));
    return;
  }
  window.location.reload();
}

/** To a page from anywhere, after asking about unsaved changes. */
async function openPage(url: string) {
  if (window.location.pathname !== url && (await okToLeave())) navigate(url);
}

/** The app with what the top bar's person switcher needs: switching and
 *  the class-login dialog. */
export default function App() {
  const [classLogin, setClassLogin] = useState(false);
  const themePanel = useThemePanel();
  const actions = useMemo<PersonaActions>(
    () => ({
      onSwitch: switchPersona,
      onClassLogin: () => setClassLogin(true),
      onSettings: () => void openPage("/settings"),
      onGraph: () => void openPage("/graph"),
      onJoin: () => void openPage("/join"),
    }),
    []
  );
  return (
    <PersonaActionsContext.Provider value={actions}>
      <Pages />
      {themePanel && <ThemePanel />}
      <AskHost />
      {classLogin && <ClassLogin onClose={() => setClassLogin(false)} onSignedIn={() => window.location.reload()} />}
    </PersonaActionsContext.Provider>
  );
}

/** Who a visitor is when signing in fails: the public, anonymous view. */
const ANONYMOUS: Identity = {
  userId: "",
  isAnonymous: true,
  tenantId: null,
  role: null,
  displayName: null,
  plan: null,
  flags: DEFAULT_FLAGS,
};

const goHome = () => navigate("/");
const loading = <div className="splash">Loading…</div>;

function Pages() {
  const path = usePath();
  const view = viewOf(path);
  // Sign in (remembered persona, default Public/anon) and load who that is.
  // Not for the graph page: a class opening it needs no 30 sign-ins.
  const [signIn, setSignIn] = useState(view !== "graph");
  const identity = useLoad(signIn ? () => ensureAuth().then(getIdentity).catch((): Identity => ANONYMOUS) : null, [signIn]).data;
  useEffect(() => {
    if (view !== "graph") setSignIn(true);
  }, [view]);

  // A student's next step from home is a list: have its page ready.
  const studentHome = view === "dashboard" && identity?.role === "student";
  useEffect(() => {
    if (studentHome) loadTask().catch(() => {}); // asked for again when opened
  }, [studentHome]);

  function page() {
    if (view === "graph") return <GraphPage onClose={goHome} />;
    if (!identity) return loading;
    switch (view) {
      case "class":
        return <Classroom identity={identity} onClose={goHome} />;
      case "explore":
        return <Explore onClose={goHome} />;
      case "market":
        return <Market identity={identity} onClose={goHome} onOpenClass={navigate} />;
      case "join": {
        const r = joinRoute(path);
        return r.page === "host" ? (
          <HostPage key={r.groupId} groupId={r.groupId} onClose={goHome} />
        ) : (
          <JoinPage key={r.code ?? ""} code={r.code} identity={identity} onClose={goHome} />
        );
      }
      case "settings":
        return <Settings onClose={goHome} />;
      case "task":
        return <TaskPlayer taskId={taskIdOf(path)!} onClose={goHome} />;
      default:
        return (
          <Dashboard
            identity={identity}
            onOpenClass={navigate}
            onOpenTask={(id) => navigate(`/task/${id}`)}
            onOpenExplore={() => navigate("/explore")}
            onOpenMarket={() => navigate("/market")}
            onJoinGroup={() => navigate("/join")}
          />
        );
    }
  }

  return (
    <div className="app">
      <PageBoundary key={view}>
        <Suspense fallback={loading}>{page()}</Suspense>
      </PageBoundary>
    </div>
  );
}
