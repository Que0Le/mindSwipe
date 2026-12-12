import { useEffect, useState, type DependencyList, type Dispatch, type SetStateAction } from "react";
import { errText } from "../errors";

export interface Loaded<T> {
  /** undefined until loaded (and again while the deps change). */
  data: T | undefined;
  /** The message when loading failed. */
  error: string | null;
  loading: boolean;
  /** Change what was loaded here (after a save, say) without loading again. */
  setData: Dispatch<SetStateAction<T | undefined>>;
}

/** Loads with `load` whenever `deps` change; while `load` is null nothing is
 *  loaded. A result that comes back after the deps changed again or the page
 *  closed is dropped, so a slow answer never overwrites a newer one. */
export function useLoad<T>(load: (() => Promise<T>) | null, deps: DependencyList, fallback = "Could not load."): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(load != null);

  useEffect(() => {
    setData(undefined);
    setError(null);
    if (!load) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    load()
      .then(
        (d) => alive && setData(() => d),
        (e) => alive && setError(errText(e, fallback))
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // `load` is a new function each render: the caller's deps say when to reload.
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  return { data, error, loading, setData };
}
