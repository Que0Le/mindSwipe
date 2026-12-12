import { useRef } from "react";
import type { Task } from "../../types";
import { getTaskAnswers } from "../../api";
import { classResults, type ClassResult } from "../../classResults";
import { useLoad } from "../useLoad";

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
  // Names only label rows: a new function each render must not refetch.
  const names = useRef(nameOf);
  names.current = nameOf;
  const familyKey = family.join(",");

  const handed = on && listId != null ? tasks.filter((t) => t.setId != null && family.includes(t.setId) && t.startsAt && !t.archivedAt) : [];

  const { data, loading } = useLoad(
    handed.length === 0
      ? null
      : () =>
          Promise.all(handed.map((t) => getTaskAnswers(t.id).then((a) => [t, a] as const))).then((all) =>
            classResults(all, questionCount, (g) => names.current(g))
          ),
    [listId, familyKey, questionCount, tasks, on]
  );
  // a failed load shows no results, like a list not handed out
  return { results: data ?? [], loading };
}
