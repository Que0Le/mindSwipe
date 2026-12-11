// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classResults } from "../src/classResults.ts";

const task = (id, groupId, partIds, extra = {}) => ({
  id,
  groupId,
  groupName: `Class ${groupId}`,
  modified: false,
  questions: partIds.map((parts, i) => ({ id: id * 100 + i, no: i + 1, text: "", parts: parts.map((p) => ({ id: p })) })),
  ...extra,
});
const ans = (partId, correct, earned, points = 1) => ({ userId: "u", partId, response: {}, correct, earned, points });

test("answers land on the question and part by position", () => {
  const a = task(1, 7, [[11], [12, 13]]);
  const b = task(2, 8, [[21], [22, 23]]); // the other class's copy: own ids
  const rows = classResults(
    [
      [a, [ans(11, true, 1), ans(13, false, 0), ans(13, true, 1)]],
      [b, [ans(23, true, 2, 2)]],
    ],
    2,
    () => "?"
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].map((r) => [r.name, r.earned, r.possible]), [["Class 7", 1, 1], ["Class 8", 0, 0]]);
  assert.deepEqual(rows[1][0].parts[1], { right: 1, n: 2 });
  assert.equal(rows[1][0].parts[0], undefined);
  assert.deepEqual(rows[1][1].parts[1], { right: 1, n: 1 });
});

test("a class with no answers still has a row, named by nameOf when the task has no name", () => {
  const t = task(1, 9, [[11]], { groupName: null });
  const rows = classResults([[t, []]], 3, (g) => `G${g}`);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.map((x) => [x.name, x.possible])), [[["G9", 0]], [["G9", 0]], [["G9", 0]]]);
});

test("a class that got the list twice is one row; edited copies are marked", () => {
  const first = task(1, 7, [[11]]);
  const again = task(2, 7, [[21]], { modified: true });
  const rows = classResults([[first, [ans(11, true, 1)]], [again, [ans(21, false, 0)]]], 1, () => "?");
  assert.equal(rows[0].length, 1);
  assert.deepEqual([rows[0][0].earned, rows[0][0].possible, rows[0][0].modified], [1, 2, true]);
});
