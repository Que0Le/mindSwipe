// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bySection, sectionOf } from "../src/listSections.ts";

const DAY = 86_400_000;
const now = Date.parse("2026-12-10T12:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const task = (id, extra) => ({ id, title: `List ${id}`, createdAt: iso(now - 30 * DAY), startsAt: null, dueAt: null, archivedAt: null, ...extra });

test("sections: not handed out, upcoming, current, past, archived", () => {
  assert.equal(sectionOf(task(1, {}), now), "notyet");
  assert.equal(sectionOf(task(2, { startsAt: iso(now + DAY) }), now), "upcoming");
  assert.equal(sectionOf(task(3, { startsAt: iso(now - DAY), dueAt: iso(now - DAY) }), now), "current"); // within 2 days of due
  assert.equal(sectionOf(task(4, { startsAt: iso(now - 9 * DAY), dueAt: iso(now - 3 * DAY) }), now), "past");
  assert.equal(sectionOf(task(5, { startsAt: iso(now - 6 * DAY) }), now), "current"); // no due date: a week
  assert.equal(sectionOf(task(6, { startsAt: iso(now - 8 * DAY) }), now), "past");
  assert.equal(sectionOf(task(7, { startsAt: iso(now - DAY), archivedAt: iso(now) }), now), "archived");
});

test("filter by every word; upcoming soonest first under 'newest'", () => {
  const tasks = [
    task(1, { title: "Brüche addieren", startsAt: iso(now + 3 * DAY) }),
    task(2, { title: "Brüche kürzen", startsAt: iso(now + DAY) }),
    task(3, { title: "Prozent", startsAt: iso(now + 2 * DAY) }),
  ];
  const m = bySection(tasks, "brüche", (t) => t.title, "new", new Map(), now);
  assert.deepEqual(m.get("upcoming").map((t) => t.id), [2, 1]);
});

test("average: lowest first, lists without answers last", () => {
  const started = { startsAt: iso(now - DAY) };
  const tasks = [task(1, started), task(2, started), task(3, started)];
  const overview = new Map([
    [1, { earned: 8, possible: 10 }],
    [2, { earned: 3, possible: 10 }],
  ]);
  const m = bySection(tasks, "", (t) => t.title, "average", overview, now);
  assert.deepEqual(m.get("current").map((t) => t.id), [2, 1, 3]);
});
