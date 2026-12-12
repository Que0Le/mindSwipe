// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { followUp, followUpLists } from "../src/followUp.ts";

const DAY = 86_400_000;
const now = Date.parse("2026-12-10T12:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
// a list with `parts` one-part questions
const task = (id, extra, parts = 2) => ({
  id,
  title: `List ${id}`,
  subject: "Maths",
  startsAt: null,
  dueAt: null,
  archivedAt: null,
  questions: Array.from({ length: parts }, () => ({ parts: [{}] })),
  ...extra,
});
const person = (userId, role = "student") => ({ userId, name: userId.toUpperCase(), role, username: null, hasOwnAccount: false });
const result = (taskId, userId, answered, earned, possible) => ({ taskId, userId, answered, earned, possible });

test("lists: given out, of the subject, not archived; open ones due around now", () => {
  const tasks = [
    task(1, { startsAt: iso(now - 2 * DAY), dueAt: iso(now + DAY) }), // open
    task(2, { startsAt: iso(now - 20 * DAY), dueAt: iso(now - 10 * DAY) }), // recent, not open
    task(3, { startsAt: iso(now + DAY) }), // not given out yet
    task(4, { startsAt: iso(now - DAY), archivedAt: iso(now) }), // archived
    task(5, { startsAt: iso(now - DAY), subject: "Physics" }), // other subject
  ];
  const lists = followUpLists(tasks, "Maths", now);
  assert.deepEqual(lists.recent.map((t) => t.id), [1, 2]);
  assert.deepEqual(lists.open.map((t) => t.id), [1]);
  assert.deepEqual(followUpLists(tasks, null, now).recent.map((t) => t.id), [5, 1, 2]);
});

test("not finished: who has not started and who started without finishing", () => {
  const t = task(1, { startsAt: iso(now - DAY), dueAt: iso(now + DAY) });
  const people = [person("a"), person("b"), person("c"), person("t", "teacher")];
  const results = [result(1, "a", 2, 2, 2), result(1, "b", 1, 1, 2)];
  const d = followUp(people, { recent: [t], open: [t] }, results);
  assert.equal(d.students, 3);
  assert.equal(d.open.length, 1);
  assert.deepEqual(d.open[0].started.map((p) => p.userId), ["b"]);
  assert.deepEqual(d.open[0].notDone.map((p) => p.userId), ["c"]); // the teacher is not counted
});

test("below the class: under 50% and at least 15 points below, weakest list named", () => {
  const t1 = task(1, { startsAt: iso(now - 3 * DAY) });
  const t2 = task(2, { startsAt: iso(now - 2 * DAY) });
  const people = ["a", "b", "c", "d"].map((u) => person(u));
  const results = [
    ...["a", "b", "c"].flatMap((u) => [result(1, u, 2, 10, 10), result(2, u, 2, 10, 10)]),
    result(1, "d", 2, 4, 10),
    result(2, "d", 2, 2, 10),
  ];
  const d = followUp(people, { recent: [t1, t2], open: [] }, results);
  assert.equal(d.classPct, 83); // 66 of 80
  assert.equal(d.low.length, 1);
  assert.equal(d.low[0].person.userId, "d");
  assert.equal(d.low[0].mine, 30);
  assert.deepEqual(d.low[0].weakest, { title: "List 2", pct: 20 });
  assert.deepEqual(d.open, []);
});
