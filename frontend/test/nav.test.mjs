import { test } from "node:test";
import assert from "node:assert/strict";

// A browser's history, as far as nav.ts uses it: go() moves later, then tells.
function open(url, state = null) {
  const entries = [{ url, state }];
  let n = 0;
  const heard = [];
  const at = () => new URL(entries[n].url, "http://x");
  globalThis.window = {
    get location() {
      return at();
    },
    history: {
      get state() {
        return entries[n].state;
      },
      pushState(s, _, u) {
        entries.splice(++n, Infinity, { url: u, state: s });
      },
      replaceState(s, _, u) {
        entries[n] = { url: u, state: s };
      },
      go(steps) {
        setTimeout(() => {
          if (!entries[n + steps]) return;
          n += steps;
          heard.forEach((f) => f({ state: entries[n].state }));
        });
      },
    },
    addEventListener: (_, f) => heard.push(f),
  };
  return { urls: () => entries.map((e) => e.url), url: () => entries[n].url };
}
const settle = () => new Promise((r) => setTimeout(r, 20));
let copy = 0;
const fresh = () => import(`../src/nav.ts?${copy++}`); // each test starts as a newly opened tab

test("every address leads to its view, unknown and old ones home", async () => {
  const { viewOf, taskIdOf } = await fresh();
  const views = {
    "/": "dashboard", "/swipe": "dashboard", "/teach": "dashboard", "/graphs": "dashboard", "/task/x": "dashboard",
    "/classes": "class", "/classes/12--7a/lists/4": "class", "/lists/new": "class",
    "/task/45": "task", "/explore": "explore", "/explore/7": "explore", "/explorer": "dashboard",
    "/market/sales": "market", "/graph": "graph", "/join": "join", "/join/abc234": "join", "/join/host/5": "join", "/joined": "dashboard", "/settings": "settings",
  };
  for (const [path, view] of Object.entries(views)) assert.equal(viewOf(path), view, path);
  assert.equal(taskIdOf("/task/45"), 45);
});

test("a page opened by its link gets home underneath; a refresh adds nothing", async () => {
  const tab = open("/lists?group=3");
  (await fresh()).startNav();
  assert.deepEqual(tab.urls(), ["/", "/lists?group=3"]);
  const again = open("/lists", { i: 1 });
  (await fresh()).startNav();
  assert.deepEqual(again.urls(), ["/lists"]);
  const old = open("/swipe?c=4");
  (await fresh()).startNav();
  assert.deepEqual(old.urls(), ["/"]);
});

test("Back with unsaved changes: stays until the teacher agrees", async () => {
  const tab = open("/");
  const nav = await fresh();
  nav.startNav();
  nav.navigate("/lists");
  nav.navigate("/lists/new");
  let asked = 0;
  let answer;
  const off = nav.guardLeaving(() => (asked++, new Promise((r) => (answer = r))));

  window.history.go(-1);
  await settle();
  assert.equal(tab.url(), "/lists/new");
  window.history.go(-1); // impatient: pressed again while being asked
  await settle();
  assert.equal(tab.url(), "/lists/new");
  assert.equal(asked, 1);

  answer(false);
  await settle();
  assert.equal(tab.url(), "/lists/new");

  window.history.go(-2); // two steps, from the browser's list
  await settle();
  assert.equal(asked, 2);
  answer(true);
  await settle();
  assert.equal(tab.url(), "/");

  off();
  window.history.go(1);
  await settle();
  assert.equal(tab.url(), "/lists");
  assert.equal(asked, 2);
  assert.equal(await nav.okToLeave(), true);
});
