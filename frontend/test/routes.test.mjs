// Run: npm test   (Node reads the .ts import directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { isClassPath, pathOf, routeFromPath, slug } from "../src/components/classroom/routes.ts";

const names = { 12: "7A Mathe 2026/27" };
const nameOf = (id) => names[id];

test("titles become URL-safe", () => {
  assert.equal(slug("7A Mathe 2026/27"), "7a-mathe-2026-27");
  assert.equal(slug("Brüche & Größen"), "brueche-groessen");
  assert.equal(slug("Café -- über  alles!"), "cafe-ueber-alles");
  assert.equal(slug("  ★★  "), "");
  assert.ok(slug("x".repeat(100)).length <= 60);
});

test("each page has a URL with id--title", () => {
  assert.equal(pathOf({ page: "home" }), "/classes");
  assert.equal(pathOf({ page: "home", period: "2026/27" }), "/classes?period=2026-27");
  assert.equal(pathOf({ page: "group", groupId: 12 }, nameOf), "/classes/12--7a-mathe-2026-27");
  assert.equal(pathOf({ page: "group", groupId: 12, tab: "members" }, nameOf), "/classes/12--7a-mathe-2026-27/members");
  assert.equal(pathOf({ page: "group", groupId: 12, tab: "followup" }, nameOf), "/classes/12--7a-mathe-2026-27/follow-up");
  assert.equal(pathOf({ page: "group", groupId: 99 }, nameOf), "/classes/99");
  assert.equal(pathOf({ page: "library", groupId: null }), "/lists");
  assert.equal(pathOf({ page: "library", groupId: 12 }), "/lists?group=12");
  assert.equal(pathOf({ page: "set", setId: null, groupId: null }), "/lists/new");
  assert.equal(pathOf({ page: "set", setId: 8, groupId: 12, title: "Brüche" }), "/lists/8--brueche?group=12");
  assert.equal(
    pathOf({ page: "task", taskId: 45, groupId: 12, title: "Brüche" }, nameOf),
    "/classes/12--7a-mathe-2026-27/lists/45--brueche",
  );
});

test("only the id is read; the title may be stale or missing", () => {
  for (const p of ["/classes/12", "/classes/12--old-name", "/classes/12--", "/classes/12/"])
    assert.deepEqual(routeFromPath(p), { page: "group", groupId: 12, tab: "lists" }, p);
  assert.deepEqual(routeFromPath("/classes/12--x/members"), { page: "group", groupId: 12, tab: "members" });
  assert.deepEqual(routeFromPath("/classes/12--x/follow-up"), { page: "group", groupId: 12, tab: "followup" });
  assert.deepEqual(routeFromPath("/classes/12--x/lists/45--y"), { page: "task", taskId: 45, groupId: 12 });
  assert.deepEqual(routeFromPath("/lists/8--whatever", "?group=12"), { page: "set", setId: 8, groupId: 12 });
  assert.deepEqual(routeFromPath("/lists/new"), { page: "set", setId: null, groupId: null });
  assert.deepEqual(routeFromPath("/lists"), { page: "library", groupId: null });
  assert.deepEqual(routeFromPath("/classes"), { page: "home" });
  assert.deepEqual(routeFromPath("/classes", "?period=2026-27"), { page: "home", period: "2026-27" });
  assert.deepEqual(routeFromPath("/classes/7a"), { page: "home" }); // a name alone is not an address
});

test("a URL survives the round trip", () => {
  const routes = [
    { page: "group", groupId: 12, tab: "members" },
    { page: "set", setId: 8, groupId: 12 },
    { page: "task", taskId: 45, groupId: 12 },
    { page: "library", groupId: 12 },
  ];
  for (const r of routes) {
    const url = new URL(pathOf(r, nameOf), "http://x");
    assert.deepEqual(routeFromPath(url.pathname, url.search), r);
  }
});

test("old /class links still open the same page", () => {
  assert.deepEqual(routeFromPath("/class"), { page: "home" });
  assert.deepEqual(routeFromPath("/class/library", "?group=1"), { page: "library", groupId: 1 });
  assert.deepEqual(routeFromPath("/class/set/new"), { page: "set", setId: null, groupId: null });
  assert.deepEqual(routeFromPath("/class/set/8", "?group=1"), { page: "set", setId: 8, groupId: 1 });
  assert.deepEqual(routeFromPath("/class/group/1/students"), { page: "group", groupId: 1, tab: "members" });
  assert.deepEqual(routeFromPath("/class/task/7/edit", "?group=1"), { page: "task", taskId: 7, groupId: 1 });
});

test("which paths are the classroom's", () => {
  for (const p of ["/class", "/class/group/1", "/classes", "/classes/12--x", "/lists", "/lists/new"]) assert.ok(isClassPath(p), p);
  for (const p of ["/", "/task/45", "/classic", "/listsx", "/swipe"]) assert.ok(!isClassPath(p), p);
});
