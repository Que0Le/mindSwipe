import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_FLAGS, type Identity } from "./types";
import { ensureAuth, getIdentity, signInAs, type Persona } from "./auth";
import Dashboard from "./components/Dashboard";
import Classroom from "./components/classroom/Classroom";
import TaskPlayer from "./components/classroom/TaskPlayer";
import Explore from "./components/explore/Explore";
import Market from "./components/market/Market";
import GraphPage from "./components/graph/GraphPage";
import { isClassPath } from "./components/classroom/routes";
import { okToLeave } from "./components/classroom/format";
import ClassLogin from "./components/ClassLogin";
import { PersonaActionsContext, type PersonaActions } from "./components/personaActions";
import { errText } from "./errors";
import { useLoad } from "./components/useLoad";
import Settings from "./components/settings/Settings";
import ThemePanel from "./components/settings/ThemePanel";
import { useThemePanel } from "./themeStore";
import AskHost, { tell } from "./components/Ask";

// The app: the classroom (classes, exercise lists, tasks) and Explore (public
// sets). Each view has its own URL path, so pages are linkable, refreshable and
// unwound one step at a time by the browser's Back button.
type View = "dashboard" | "class" | "task" | "explore" | "market" | "graph" | "settings";

/** The view a path shows. Old paths (/swipe, /teach, /author) land on home. */
function pathView(): View {
  const p = window.location.pathname;
  if (isClassPath(p)) return "class"; // /classes/..., /lists/...
  if (/^\/task\/\d+/.test(p)) return "task";
  if (p === "/explore" || p.startsWith("/explore/")) return "explore";
  if (p === "/market" || p.startsWith("/market/")) return "market";
  if (p === "/graph") return "graph";
  if (p === "/settings") return "settings";
  return "dashboard";
}

function pathTaskId(): number | null {
  const m = /^\/task\/(\d+)/.exec(window.location.pathname);
  return m ? Number(m[1]) : null;
}

async function switchPersona(p: Persona) {
  try {
    if (!(await signInAs(p))) return;
  } catch (e) {
    await tell("Sign-in failed", errText(e, "unknown error"));
    return;
  }
  window.location.reload();
}

/** To the Settings or graph page from anywhere: a new history entry that the
 *  page switch (Pages' popstate handler) follows. */
function openPage(page: "settings" | "graph") {
  if (window.location.pathname === `/${page}`) return;
  window.history.pushState({ ms: page }, "", `/${page}`);
  window.dispatchEvent(new PopStateEvent("popstate", { state: { ms: page } }));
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
      onSettings: () => void okToLeave().then((ok) => ok && openPage("settings")),
      onGraph: () => openPage("graph"),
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

function Pages() {
  const initialView = useRef<View>(pathView()).current;
  // Sign in (remembered persona, default Public/anon) and load who that is.
  // Not for the graph page: a class opening it needs no 30 sign-ins.
  const [view, setView] = useState<View>(initialView);
  const [signIn, setSignIn] = useState(initialView !== "graph");
  const identity = useLoad(signIn ? () => ensureAuth().then(getIdentity).catch((): Identity => ANONYMOUS) : null, [signIn]).data;
  const [taskId, setTaskId] = useState<number | null>(() => pathTaskId());

  // A deep load (not home) gets a home entry underneath, so Back and "up"
  // return home. Home itself gets a clean URL (an old /swipe?c=… link too).
  useEffect(() => {
    const here = window.location.pathname + window.location.search;
    if (initialView === "dashboard") {
      if (here !== "/") window.history.replaceState({ ms: "dashboard" }, "", "/");
      return;
    }
    window.history.replaceState({ ms: "dashboard" }, "", "/");
    window.history.pushState({ ms: initialView }, "", here);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (view !== "graph") setSignIn(true);
  }, [view]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      // the history entry's marker, else the URL (a bookmarked page)
      const ms = (e.state as { ms?: string } | null)?.ms ?? pathView();
      if (ms === "task") setTaskId(pathTaskId());
      setView(ms === "class" || ms === "explore" || ms === "market" || ms === "task" || ms === "graph" || ms === "settings" ? ms : "dashboard");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const openClass = useCallback((path = "/classes") => {
    window.history.pushState({ ms: "class" }, "", path);
    setView("class");
  }, []);

  const openExplore = useCallback(() => {
    window.history.pushState({ ms: "explore" }, "", "/explore");
    setView("explore");
  }, []);

  const openMarket = useCallback(() => {
    window.history.pushState({ ms: "market" }, "", "/market");
    setView("market");
  }, []);

  const openTask = useCallback((id: number) => {
    setTaskId(id);
    setView("task");
    window.history.pushState({ ms: "task" }, "", `/task/${id}`);
  }, []);

  // "Up" from the classroom, Explore or a task: always home, never just the
  // previous page.
  const upToDashboard = useCallback(() => {
    setView("dashboard");
    window.history.pushState({ ms: "dashboard" }, "", "/");
  }, []);

  if (view === "graph") {
    return (
      <div className="app">
        <GraphPage onClose={upToDashboard} />
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="app">
        <div className="splash">Loading…</div>
      </div>
    );
  }

  if (view === "class") {
    return (
      <div className="app">
        <Classroom
          identity={identity}
          onClose={upToDashboard}
        />
      </div>
    );
  }

  if (view === "explore") {
    return (
      <div className="app">
        <Explore onClose={upToDashboard} />
      </div>
    );
  }

  if (view === "market") {
    return (
      <div className="app">
        <Market identity={identity} onClose={upToDashboard} onOpenClass={openClass} />
      </div>
    );
  }

  if (view === "settings") {
    return (
      <div className="app">
        <Settings onClose={upToDashboard} />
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

  return (
    <div className="app">
      <Dashboard
        identity={identity}
        onOpenClass={openClass}
        onOpenTask={openTask}
        onOpenExplore={openExplore}
        onOpenMarket={openMarket}
      />
    </div>
  );
}
