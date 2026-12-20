import { useCallback, useEffect, useRef, useState } from "react";
import { errText } from "../../errors";

export interface Polled<T> {
  /** undefined until the first answer. */
  data: T | undefined;
  /** Why the last try failed; what came before stays in `data`. */
  error: string | null;
  /** Ask now (after a change made here); settles when the answer is in. */
  refresh: () => Promise<void>;
}

/** Asks again every `ms` while the page is in view, and at once when it comes
 *  back into view. `load` null: not asked at all. `done` says from which answer
 *  on nothing changes by itself any more. An answer overtaken by a newer
 *  question is dropped. */
export function usePoll<T>(load: (() => Promise<T>) | null, ms: number, done: (d: T) => boolean): Polled<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ load, done });
  latest.current = { load, done };
  const asked = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const on = load != null;

  const refresh = useCallback(async () => {
    const { load, done } = latest.current;
    if (!load) return;
    const mine = ++asked.current;
    window.clearTimeout(timer.current);
    let over = false;
    try {
      const d = await load();
      if (mine !== asked.current) return;
      setData(() => d);
      setError(null);
      over = done(d);
    } catch (e) {
      if (mine !== asked.current) return;
      setError(errText(e, "No connection. Trying again …"));
    }
    if (!over && !document.hidden) timer.current = window.setTimeout(() => void refresh(), ms);
  }, [ms]);

  useEffect(() => {
    if (!on) return;
    void refresh();
    const onView = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onView);
    return () => {
      document.removeEventListener("visibilitychange", onView);
      window.clearTimeout(timer.current);
      asked.current++; // an answer still on its way is dropped
    };
  }, [on, refresh]);

  return { data, error, refresh };
}
