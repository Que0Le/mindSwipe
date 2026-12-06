// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keepChoiceOrder, shuffled, shuffleQuestions } from "../src/shuffle.ts";

// a fixed sequence instead of Math.random, so the tests are repeatable
const seq = (...xs) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

test("shuffled keeps every item once and leaves the input alone", () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = shuffled(input);
  assert.deepEqual([...out].sort((a, b) => a - b), input);
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("shuffled changes the order", () => {
  assert.deepEqual(shuffled([1, 2, 3, 4], seq(0)), [2, 3, 4, 1]);
});

test("every order turns up", () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) seen.add(shuffled(["a", "b", "c"]).join(""));
  assert.equal(seen.size, 6);
});

test("true / false and 'all of the above' keep their order", () => {
  assert.equal(keepChoiceOrder([{ text: "true" }, { text: "false" }]), true);
  assert.equal(keepChoiceOrder([{ text: "A" }, { text: "B" }, { text: "All of the above" }]), true);
  assert.equal(keepChoiceOrder([{ text: "A" }, { text: "B" }, { text: "none of these" }]), true);
  assert.equal(keepChoiceOrder([{ text: "A" }, { text: "B" }, { text: "keine davon" }]), true);
  assert.equal(keepChoiceOrder([{ text: "GET" }, { text: "POST" }, { text: "PUT" }]), false);
});

test("questions are renumbered and choices shuffled, ids kept", () => {
  const qs = [
    { id: 10, no: 1, text: "a", parts: [{ id: 1, choices: [{ id: "c1", text: "x" }, { id: "c2", text: "y" }, { id: "c3", text: "z" }] }] },
    { id: 20, no: 2, text: "b", parts: [{ id: 2, choices: [{ id: "c1", text: "true" }, { id: "c2", text: "false" }] }] },
    { id: 30, no: 3, text: "c", parts: [{ id: 3, choices: [] }] },
  ];
  const out = shuffleQuestions(qs, seq(0));
  assert.deepEqual(out.map((q) => q.id), [20, 30, 10]);
  assert.deepEqual(out.map((q) => q.no), [1, 2, 3]);
  assert.deepEqual(out[1].parts[0].choices, []);
  assert.deepEqual(out[0].parts[0].choices.map((c) => c.id), ["c1", "c2"], "true / false untouched");
  assert.deepEqual(out[2].parts[0].choices.map((c) => c.id).sort(), ["c1", "c2", "c3"]);
  assert.notDeepEqual(out[2].parts[0].choices.map((c) => c.id), ["c1", "c2", "c3"]);
  assert.equal(qs[0].no, 1, "the input is not changed");
});
