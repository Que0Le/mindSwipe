// Run: npm test   (Node reads the .ts import directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { inCodeBlock, looseRich, parseInfo, splitRich, withoutCode } from "../src/richSplit.ts";

const t = (text) => ({ kind: "text", text });
const m = (tex, display = false) => ({ kind: "math", tex, display });
const ic = (code) => ({ kind: "code", code, block: null });
const info = (over = {}) => ({ lang: "", start: null, plain: false, mark: [], title: "", ...over });
const cb = (code, over) => ({ kind: "code", code, block: info(over) });

test("text and maths as before", () => {
  assert.deepEqual(splitRich(""), []);
  assert.deepEqual(splitRich("Löse $x^2 = 9$."), [t("Löse "), m("x^2 = 9"), t(".")]);
  assert.deepEqual(splitRich("Kostet 5 $"), [t("Kostet 5 $")]);
});

test("inline code, also with a backtick inside", () => {
  assert.deepEqual(splitRich("Is `x++` legal?"), [t("Is "), ic("x++"), t(" legal?")]);
  assert.deepEqual(splitRich("`a` and `b`"), [ic("a"), t(" and "), ic("b")]);
  assert.deepEqual(splitRich("print `` a`b ``"), [t("print "), ic("a`b")]);
  assert.deepEqual(splitRich("one ` alone"), [t("one ` alone")]);
  assert.deepEqual(splitRich("no `line\nbreak`"), [t("no `line\nbreak`")]);
});

test("dollars inside code are never maths", () => {
  assert.deepEqual(splitRich('`"$" + x + "$"` and $y$'), [ic('"$" + x + "$"'), t(" and "), m("y")]);
  const java = 'var s = "a$b$c";';
  assert.deepEqual(splitRich("```java\n" + java + "\n```"), [cb(java, { lang: "java" })]);
});

test("a block takes the line breaks around it", () => {
  const code = "int x = 1;\nint y = 2;";
  assert.deepEqual(splitRich(`What prints?\n\`\`\`java lines\n${code}\n\`\`\`\nA or B?`), [
    t("What prints?"),
    cb(code, { lang: "java", start: 1 }),
    t("A or B?"),
  ]);
  // blank lines around it too
  assert.deepEqual(splitRich(`Before\n\n\`\`\`\nx\n\`\`\`\n\nAfter`), [t("Before"), cb("x"), t("After")]);
  // Windows line breaks
  assert.deepEqual(splitRich("A\r\n```\r\nx\r\n```\r\nB"), [t("A"), cb("x"), t("B")]);
});

test("blocks: empty, several, indented, blank lines kept inside", () => {
  assert.deepEqual(splitRich("```java\n```"), [cb("", { lang: "java" })]);
  assert.deepEqual(splitRich("```\na\n```\n```\nb\n```"), [cb("a"), cb("b")]);
  assert.deepEqual(splitRich("```\n  if (x) {\n\n  }\n```"), [cb("  if (x) {\n\n  }")]);
});

test("not a block: fences inside a line, or never closed", () => {
  assert.deepEqual(splitRich("say ```java``` here").length, 3);
  assert.deepEqual(splitRich("```java\nint x;"), [t("```java\nint x;")]);
});

test("settings", () => {
  assert.deepEqual(parseInfo(""), info());
  assert.deepEqual(parseInfo("java"), info({ lang: "java" }));
  assert.deepEqual(parseInfo("Java lines=12 plain"), info({ lang: "java", start: 12, plain: true }));
  assert.deepEqual(parseInfo("lines"), info({ start: 1 }));
  assert.deepEqual(parseInfo("sql mark=3,5-7"), info({ lang: "sql", mark: [3, 5, 6, 7] }));
  assert.deepEqual(parseInfo("java mark=7-5,x,2"), info({ lang: "java", mark: [2, 5, 6, 7] }));
  assert.deepEqual(parseInfo('java title="My File.java" lines'), info({ lang: "java", title: "My File.java", start: 1 }));
  assert.deepEqual(parseInfo("java title=Main.java wobble=3"), info({ lang: "java", title: "Main.java" }));
  assert.deepEqual(parseInfo("lines=abc"), info({ start: 1 }));
  assert.equal(parseInfo("c++").lang, "c++");
});

test("checks look past code", () => {
  assert.equal(looseRich("```java\nString s = \"$x\";\n```"), null);
  assert.equal(looseRich("Use `$HOME` here"), null);
  assert.match(looseRich("```java\nint x;"), /never closed/);
  assert.match(looseRich("`ok` but $x $ is loose"), /not read as maths/);
  assert.equal(withoutCode("a `b` c"), "a     c");
});

test("caret inside a block", () => {
  const s = "Q\n```java\nint x;\n```\nafter";
  assert.equal(inCodeBlock(s, s.indexOf("int")), true);
  assert.equal(inCodeBlock(s, s.indexOf("after")), false);
  assert.equal(inCodeBlock(s, 1), false);
});

const md = (id, alt = "") => ({ kind: "media", id, alt });

test("media tokens, with the line breaks around them", () => {
  assert.deepEqual(splitRich("Listen.\n![Two friends](media:3f9a1c0b7d2e44)\nWhere are they?"), [
    t("Listen."),
    md("3f9a1c0b7d2e44", "Two friends"),
    t("Where are they?"),
  ]);
  assert.deepEqual(splitRich("![](media:abc123)"), [md("abc123")]);
  assert.deepEqual(splitRich("A ![ x ](media:abc123) and $x$"), [t("A "), md("abc123", "x"), t(" and "), m("x")]);
});

test("not media: escaped, inside code, wrong scheme or id", () => {
  assert.deepEqual(splitRich("\\![x](media:abc123)"), [t("![x](media:abc123)")]);
  assert.deepEqual(splitRich("`![x](media:abc123)`"), [ic("![x](media:abc123)")]);
  assert.deepEqual(splitRich("![x](http://a.b/c.mp3)"), [t("![x](http://a.b/c.mp3)")]);
  assert.deepEqual(splitRich("![x](media:ab)"), [t("![x](media:ab)")]);
  assert.deepEqual(splitRich("```\n![x](media:abc123)\n```"), [cb("![x](media:abc123)")]);
});

test("the ids a text shows", async () => {
  const { mediaIds } = await import("../src/richSplit.ts");
  assert.deepEqual(mediaIds("![a](media:aaa111) ![b](media:bbb222) ![a again](media:aaa111) `![c](media:ccc333)`"), ["aaa111", "bbb222"]);
});
