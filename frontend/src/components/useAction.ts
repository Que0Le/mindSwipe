import { useCallback, useState } from "react";
import { errText } from "../errors";

/** A button's action with its busy and error state. `run` clears the error,
 *  is busy while the action runs, and shows a failure as a sentence (the
 *  server's own words when short, else `failed`). `leaving`: the action
 *  closes the dialog or leaves the page when it works, so it stays busy and
 *  can't be clicked twice. Resolves to whether it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>, failed: string, opts?: { leaving?: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (!opts?.leaving) setBusy(false);
      return true;
    } catch (e) {
      setError(errText(e, failed));
      setBusy(false);
      return false;
    }
  }, []);
  return { busy, error, setError, run };
}
