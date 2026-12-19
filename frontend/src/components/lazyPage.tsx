import { Component, lazy, type ComponentType, type ReactNode } from "react";

const RELOADED_AT = "ms_page_reload";

/** A page whose code is loaded when it is first opened. A tab that was open
 *  while a new version was put online asks for files that are gone: it reloads
 *  once, which brings the new version at the same address. */
export function lazyPage<P>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() =>
    load().catch((e: unknown) => {
      const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
      if (!navigator.onLine || Date.now() - last < 60_000) throw e;
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
      window.location.reload();
      return new Promise<never>(() => {}); // "Loading…" until the reload
    })
  );
}

/** Shown in place of a page that could not be loaded or broke. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="splash page-failed" role="alert">
        <p>This page could not be shown. Check the connection and try again.</p>
        <button className="btn-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }
}
