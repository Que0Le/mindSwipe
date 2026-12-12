// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { THEMES, tokens, checks, contrast, mix, normHex, parsePalette, baseFromPalette, themeById, isLight } from "../src/theme.ts";

test("every preset keeps the contrast rules (WCAG 2.2)", () => {
  for (const t of THEMES) {
    const failing = checks(tokens(t)).filter((c) => !c.ok);
    assert.deepEqual(failing, [], `${t.name}: ${failing.map((c) => `${c.label} ${c.ratio.toFixed(2)}`).join(", ")}`);
  }
});

test("the default theme keeps the colours the app always had", () => {
  const k = tokens(themeById("midnight"));
  assert.equal(k.bg, "#0b0b0c");
  assert.equal(k["surface-2"], "#202023");
  assert.equal(k.border, "#2c2c30");
  assert.equal(k.muted, "#a1a1aa");
  assert.equal(k["accent-soft"], "#2a2550");
  assert.equal(k["bad-text"], "#ffd0d0");
  assert.equal(k.right, "#27a463");
});

test("colour maths: hex forms, mixing, contrast", () => {
  assert.equal(normHex("ABC"), "#aabbcc");
  assert.equal(normHex("#123456"), "#123456");
  assert.equal(normHex("#12345"), null);
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
});

test("a palette from a Coolors link or a list of hex codes", () => {
  assert.deepEqual(parsePalette("https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51"), [
    "#264653",
    "#2a9d8f",
    "#e9c46a",
    "#f4a261",
    "#e76f51",
  ]);
  assert.deepEqual(parsePalette("#FFF, #264653\n#264653"), ["#ffffff", "#264653"]);
  assert.deepEqual(parsePalette("no colours here, just words like facade"), []);
});

test("a theme from a palette: darkest or lightest behind, readable text, a colourful accent", () => {
  const hexes = parsePalette("264653-2a9d8f-e9c46a-f4a261-e76f51");
  const from = themeById("midnight").base;
  const dark = baseFromPalette(hexes, false, from);
  assert.equal(dark.bg, "#264653");
  assert.ok(contrast(dark.text, dark.bg) >= 7);
  assert.ok(contrast(dark.accent, dark.surface) >= 3);
  assert.equal(dark.good, from.good); // meaning colours stay
  // muted text is worked out to stay readable on the palette's cards
  const muted = checks(tokens({ id: "x", name: "x", base: dark })).find((c) => c.label === "Muted text on cards");
  assert.ok(muted.ok, `muted ${muted.ratio}`);

  const light = baseFromPalette(hexes, true, themeById("daylight").base);
  assert.ok(isLight(light.bg));
  assert.ok(contrast(light.text, light.bg) >= 7);
});
