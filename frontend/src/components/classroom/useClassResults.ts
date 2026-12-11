import { useEffect, useRef, useState } from "react";
import type { Task } from "../../types";
import { getTaskAnswers } from "../../api";
import { classResults, type ClassResult } from "../../classResults";

/** How each class did on each question of a list, from the answers to the
 *  lists handed out of it (`family`: the list and, for a template, its
 *  copies). Nothing is fetched while `on` is false. */
export function useClassResults(
  listId: number | null,
  family: readonly number[],
  questionCount: number,
  tasks: Task[],
  nameOf: (groupId: number) => string,
  on: boolean
): { results: ClassResult[][]; loading: boolean } {
  const [results, setResults] = useState<ClassResult[][]>([]);
  const [loading, setLoading] = useState(false);
  // Names only label rows: a new function each render must not refetch.
  const names = useRef(nameOf);
  names.current = nameOf;
  const familyKey = family.join(",");

  useEffect(() => {
    setResults([]);
    setLoading(false);
    if (listId == null || !on) return;
    const ids = new Set(familyKey.split(",").map(Number));
    const handed = tasks.filter((t) => t.setId != null && ids.has(t.setId) && t.startsAt && !t.archivedAt);
    if (handed.length === 0) return;
    let alive = true;
    setLoading(true);
    Promise.all(handed.map((t) => getTaskAnswers(t.id).then((a) => [t, a] as const)))
      .then((all) => alive && setResults(classResults(all, questionCount, (g) => names.current(g))))
      .catch(() => alive && setResults([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [listId, familyKey, questionCount, tasks, on]);

  return { results, loading };
}
