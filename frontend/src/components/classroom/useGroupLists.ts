import { useCallback, useEffect, useRef, useState } from "react";
import type { QSet, Task, TaskOverview } from "../../types";
import { getGroupTasks, getLibrary, getTaskAnswers, getTaskKeys, getTaskOverviews } from "../../api";
import { errText } from "../../errors";
import type { Details } from "./AnswersOverlay";
import { LIST_CHANNEL } from "./format";

/** How often the open page checks for new answers. */
const POLL_MS = 15_000;

/** A class's handed-out lists, kept live: the lists with their counts, my
 *  library (to hand out from and to name where a list came from), and the
 *  answers of each list that was opened, loaded on demand. While the page is
 *  visible the counts are checked every 15 s, and a loaded list's answers are
 *  reloaded when it got new ones. A list saved in the editor tab refreshes. */
export function useGroupLists(groupId: number, onError: (message: string) => void) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [overview, setOverview] = useState<Map<number, TaskOverview>>(new Map());
  const [library, setLibrary] = useState<QSet[]>([]);
  const [details, setDetails] = useState<Map<number, Details>>(new Map());
  // the latest, for the timer and the channel without restarting them
  const loaded = useRef(details);
  loaded.current = details;
  const lastOverview = useRef(overview);
  lastOverview.current = overview;
  const report = useRef(onError);
  report.current = onError;

  const reload = useCallback(async () => {
    try {
      const [t, o] = await Promise.all([getGroupTasks([groupId]), getTaskOverviews(groupId)]);
      setTasks(t);
      setOverview(o);
    } catch (e) {
      report.current(errText(e, "Could not load the lists."));
      setTasks([]);
    }
  }, [groupId]);

  const loadDetails = useCallback(async (taskId: number) => {
    try {
      const [answers, keys] = await Promise.all([getTaskAnswers(taskId), getTaskKeys(taskId)]);
      setDetails((m) => new Map(m).set(taskId, { answers, keys }));
    } catch (e) {
      report.current(errText(e, "Could not load the answers."));
    }
  }, []);

  /** Load a list's answers unless they are here already. */
  const ensureDetails = useCallback(
    (taskId: number) => {
      if (!loaded.current.has(taskId)) void loadDetails(taskId);
    },
    [loadDetails]
  );

  /** A list or its questions changed: its row and, if loaded, its answers. */
  const changed = useCallback(
    (taskId: number) => {
      void reload();
      if (loaded.current.has(taskId)) void loadDetails(taskId);
    },
    [reload, loadDetails]
  );

  useEffect(() => {
    void reload();
    getLibrary().then(setLibrary).catch(() => {});
  }, [reload]);

  useEffect(() => {
    const tick = async () => {
      if (document.hidden) return;
      try {
        const o = await getTaskOverviews(groupId);
        const before = lastOverview.current;
        setOverview(o);
        for (const [id, v] of o) if (loaded.current.has(id) && before.get(id)?.answers !== v.answers) void loadDetails(id);
      } catch {
        // try again next time
      }
    };
    const id = window.setInterval(tick, POLL_MS);
    return () => window.clearInterval(id);
  }, [groupId, loadDetails]);

  useEffect(() => {
    const ch = new BroadcastChannel(LIST_CHANNEL);
    ch.onmessage = (e: MessageEvent<{ taskId: number }>) => changed(e.data.taskId);
    return () => ch.close();
  }, [changed]);

  return { tasks, overview, library, details, reload, ensureDetails, changed };
}
