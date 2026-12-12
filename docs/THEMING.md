# Theming: palette, roles, components

Status: proposal, December 2026. Nothing in here is built yet beyond what
"Today" describes.

## Why

A theme today (`frontend/src/theme.ts`) is 7 base colours plus about a dozen
worked out from them (`--surface-2`, `--border`, `--muted`, `--accent-soft`, …).
Each CSS rule then picks whichever variable fits. The links between parts of
the page exist only by habit:

- **Frame parts are unrelated.** The top bar, the Library folder tree, tab
  strips and dialogs each chose `--surface` or `--surface-2` on their own. If
  one rule switches to `--bg`, nothing notices.
- **Buttons have no kinds.** `.btn-primary` (16 uses), `.btn-ghost` (29) and
  `.btn-go` (1) exist. There are no danger, success or warning buttons:
  destructive actions are red text in menus. Hover and focus are not defined
  at all, pressed and disabled per rule, and the buttons use the browser's
  Arial, not the page font. (Done: see Migration, step 2.)
- **The busiest variables mean "kind of" things.** `--border` (87 uses),
  `--muted` (75) and `--text` (63) carry most of the look, as "a line" and
  "quiet text", not as part of any element.

So a custom theme can change a colour, but not say "the sidebar goes with the
header" or "a delete button is always the wrong colour, with readable text".

## The idea: three layers

```
Palette  (a theme or the user edits these)
   │  fixed rules, in theme.ts, tested
   ▼
Roles    (what kind of place on the page)
   │  fixed mapping, in CSS
   ▼
Components (buttons, chips, tabs, inputs …)
```

CSS only ever uses **role** and **component** variables. Only `theme.ts` reads
the palette. The theme panel edits only the palette, so no custom theme can put
two parts out of step.

### 1. Palette

What a preset defines and what the theme panel shows:

| Colour | Today's name | Note |
|---|---|---|
| Background | `bg` | |
| Cards | `surface` | |
| Text | `text` | |
| Brand | `accent` | buttons, links, the current tab, focus |
| Right | `good` | |
| Wrong | `bad` | |
| Warning | `warn` | |
| Frame *(new, optional)* | — | header, sidebar, footer; "follow cards" when unset |

### 2. Roles

Every part of the page belongs to exactly one role.

| Role | Variables | Parts | Rule |
|---|---|---|---|
| Canvas | `--canvas`, `--canvas-text` | page behind content | background; text |
| Frame | `--frame`, `--frame-2`, `--frame-line`, `--frame-text`, `--frame-muted`, `--frame-accent` (+ its button text, hover, soft and text shades) | top bar, classroom header, tab strip under a class, any footer or sidebar | Frame colour, or exactly the Cards values when unset. With its own colour: worked out like the page with the frame as background and cards. Text is Text if it reads at 7:1, else black or white. The accent is moved toward that text until it reaches 3:1. Inside a frame part the usual names (`--surface`, `--text`, `--accent` …) mean the frame's, so buttons and menus in it follow. |
| Raised | `--raised`, `--raised-2`, `--line` | cards, list rows, dialogs, the theme panel, menus | Cards; `--raised-2` is one step toward Text (6 % dark, 7 % light). |
| Sunken | `--sunken` | text inputs, search fields, code-like insets | between Background and Cards (dark: 40 % toward Cards; light: 60 % toward Background). |
| Text tiers | `--text`, `--muted` | everywhere | muted is the existing `readableMuted`: always ≥ 4.5:1 on Raised. |

"One step" is the only way surfaces differ, so surfaces in every theme sit in
the same relation to each other.

### 3. Components

Each component kind has one fixed set of states: **rest, hover, pressed,
disabled, focus**.

**Buttons**

| Kind | For | Background | Text | Hover |
|---|---|---|---|---|
| Primary | Save, Start, Hand out | Brand | black or white, whichever reads better | 12 % away from the text colour |
| Secondary | Cancel, most actions | Raised | Muted (as before) | `--raised-2`, text turns Text |
| Ghost | quiet actions, toolbars | none | Brand-text (`--accent-text`) | Brand-soft |
| Danger | Delete, Remove, Leave | Wrong | black or white | 12 % away from the text |
| Success | Done, Mark right | Right | black or white | 12 % away from the text |
| Warning | Reset password, overwrite | Warning | black or white | 12 % away from the text |

Shared by all kinds:
- **Pressed:** hover, plus 1px inset.
- **Disabled:** 45 % opacity, no hover.
- **Focus:** 2px ring in Brand, offset 2px.

"Away from the text colour" means darker under white text and lighter under
dark text, so hover never loses contrast. The first draft mixed toward the text
colour, and that failed in 10 places; see "Checks" below.

**Other components** follow the same tone families (soft background, strong
text):
- **Chips and tags:** neutral, brand, right, wrong, warning.
- **Tabs:** current tab gets Brand text and a Brand underline, the rest Muted; the strip uses Frame.
- **Inputs:** Sunken, a `--line` edge, and a Brand focus ring.

The question-kind labels (multiple choice, free text …) become one colour set
with a dark and a light variant. Today they have separate light-mode overrides.

## Values for the 8 presets

Worked out with the rules above from today's palettes, with the frame left at
"follow cards".

| Theme | Canvas | Frame = Raised | Raised-2 | Line | Sunken |
|---|---|---|---|---|---|
| Midnight | `#0b0b0c` | `#161618` | `#202023` | `#2c2c30` | `#0f0f11` |
| Daylight | `#f4f4f2` | `#ffffff` | `#efefef` | `#cbcbcc` | `#f8f8f7` |
| Deep ocean | `#08131f` | `#0f1d2e` | `#1c2a3a` | `#2d3a4a` | `#0b1725` |
| Forest | `#0c1410` | `#14201a` | `#212c26` | `#323d37` | `#0f1914` |
| Coast | `#0e1b21` | `#16282f` | `#23343a` | `#354448` | `#112027` |
| Paper | `#f5efe3` | `#fffcf5` | `#f0ede6` | `#d0ccc5` | `#f9f4ea` |
| Blossom | `#fbf3f6` | `#ffffff` | `#f0eff0` | `#d0cdcf` | `#fdf8fa` |
| High contrast | `#000000` | `#0b0b0b` | `#1a1a1a` | `#2d2d2d` | `#040404` |

Text on the solid buttons (W = white, D = dark), with the contrast at rest and
on hover:

| Theme | Primary | Danger | Success | Warning |
|---|---|---|---|---|
| Midnight | W 4.5 / 5.6 | D 5.7 / 6.5 | D 8.6 / 9.4 | D 11.1 / 11.9 |
| Daylight | W 6.9 / 8.2 | W 5.6 / 6.9 | W 5.0 / 6.1 | W 5.0 / 6.2 |
| Deep ocean | W 4.7 / 5.8 | D 6.8 / 7.6 | D 9.5 / 10.2 | D 10.5 / 11.4 |
| Forest | W 5.3 / 6.5 | D 6.4 / 7.2 | D 9.8 / 10.6 | D 11.3 / 12.0 |
| Coast | D 9.2 / 10.0 | D 6.8 / 7.6 | D 8.7 / 9.6 | D 11.3 / 12.0 |
| Paper | W 5.4 / 6.5 | W 6.5 / 7.8 | W 5.3 / 6.4 | W 5.4 / 6.6 |
| Blossom | W 6.7 / 8.1 | W 6.6 / 7.9 | W 5.4 / 6.6 | W 5.5 / 6.6 |
| High contrast | D 13.4 / 13.8 | D 7.0 / 7.8 | D 10.8 / 11.5 | D 10.3 / 11.0 |

Every value is at least 4.5. Ghost-button text is at least 6.9 on both Canvas
and Raised in every theme.

**Midnight** keeps today's exact values through its `exact` overrides, so the
default look does not change.

**Midnight's primary button** has the least margin, at 4.53. If a later tweak to
its accent drops it under 4.5, the test will catch it.

## Checks

The test in `test/theme.test.mjs` grows from 8 pairs to one per role and
component state, for every preset:
- Text on Canvas, Frame and Raised: ≥ 7.
- Muted on Raised and Frame: ≥ 4.5.
- Each solid button's text on its rest and hover background: ≥ 4.5.
- Ghost text on Canvas and Raised: ≥ 4.5.
- Brand focus ring on Canvas: ≥ 3.
- Each solid button's colour against Raised: ≥ 3, so it stands out on a card.

The theme panel's contrast line reads the same list.

## Known gap: lines

`--line` on its surface is only 1.3–1.6:1 in every theme. That is fine for
dividers, which are decoration. An **input's edge** is different: WCAG 1.4.11
asks 3:1 when the edge is the only thing that shows where the field is. Two
options:

1. Inputs get a stronger edge, `--line-strong`, at 3:1 on Raised.
2. Inputs keep the faint line, and the Sunken fill must differ enough from Raised to show the field.

Done with option 1 (step 4): `--line-strong` is the line moved toward the text until it reaches 3:1 on the cards, the background and the Sunken fill. Tests enforce all three.

## Migration

Done one step at a time; each step is a commit that looks the same in Midnight.

1. **`theme.ts`** (the button part done in step 2):
   - `tokens()` also returns the role and component variables.
   - The CSS kept its names (`--surface`, `--border`, `--bg` …); the roles above are what they mean. No aliases were needed.
   - Extend the tests.
2. **Buttons — done:**
   - `css/buttons.css` holds every kind: `.btn-primary | -secondary | -ghost | -danger | -success | -warning`, plus `.btn-sm`. Each kind has hover, pressed, focus and disabled styles, and toggles use `aria-pressed`.
   - `theme.ts` adds `--primary-hover` and `--danger | --success | --warning` with `--on-*` and `--*-hover`, and the contrast test covers them. A test also checks that `styles.css :root` declares every theme colour with Midnight's value.
   - The old `.btn-ghost` look was really Secondary, so all 29 uses were renamed. `.btn-ghost` is now the quiet kind from the table.
   - `.btn-go` is a size on `.btn-primary`, and the `.on` / `.cls-on` toggle classes are gone.
   - The Settings page shows a sample of every kind in the current theme.
   - The other `--accent` backgrounds are not buttons: a progress bar, a dot, a selection mark, a tag chip and the presenting switch. They belong to steps 3–4.
3. **Frame — done:**
   - `theme.ts` gives `ThemeBase` an optional `frame` and works out the frame colours. Tests cover two things: with no Frame colour set, the frame equals the cards in every preset, and a dark frame over Daylight keeps every contrast rule.
   - That test found the brand colour at 2.4:1 on a dark frame, too faint, so a coloured frame gets its own accent, with matching button text and hover.
   - In `styles.css`, `.topbar`, `.cls-top`, `.cls-tabs` and `.lib-tree` take the frame colours and map the usual names onto them. Presenting mode sets light frame colours.
   - **The Library folder tree is a sidebar now.** It was a column of cards on the page background; it is a frame-coloured panel down the left edge with a frame line on its right, and its lists are plain rows. Hover gives a row a tint of the current-tab colour (`--frame-2`); the picked list takes that colour, an accent bar on its left and a bold title. The resize handle sits on the sidebar's edge and shows only while used. On a phone the sidebar sits above the viewer with a line under it. Two more checks cover it: muted text on `--frame-2` (the meta line of the picked list) and text on `--frame-accent-soft` (a tag chip in the sidebar), both 4.5:1.
4. **Inputs and chips — done:**
   - `theme.ts` adds `--sunken`, `--line-strong`, and the missing chip shades `--good-text`, `--warn-soft` and `--warn-text`. The frame gets its own `--frame-sunken` and `--frame-line-strong`, mapped like the others.
   - New checks, on every preset and a coloured frame: text (7:1) and muted text (4.5:1) in a field; the field edge at 3:1 on cards, background, its fill and the frame; and text on each chip tone (plain, brand, right, wrong, warning) at 4.5:1.
   - `css/fields.css` holds one look for every text field, search box and select in the app: Sunken fill, strong edge, accent border plus a 1px accent ring on focus, Muted placeholders. It loads after the page styles; the page rules keep sizes and corners only. Their own focus rules are gone.
   - Chips: "due today" is now a warning chip (it was warning-coloured text on the plain chip, which a light theme could not keep readable). Picked Explore tags and tag chips in the editor take the brand text.
   - Not yet: the question-kind labels (open question 2).
5. **Theme panel — done:** an eighth row, **Frame** ("header, tabs, sidebar"), under the seven colours.
   - By default it says "follows cards", and its colour well shows the cards' colour. Picking a colour gives the frame its own, and the row gets a hex field and a ↺ button that goes back to following.
   - Going back with nothing else changed returns to the preset itself, not a "custom" copy of it.
   - The contrast line under the rows covers the frame's checks too.
6. **Cleanup — done:**
   - No aliases to drop: the migration kept the old names as the real ones.
   - Every colour written into the CSS is now one of three things, and a test enforces it:
     - a variable declaration (the theme's in `:root` and presenting mode, the code block's own in `.cb`);
     - black, for shadows, the dimming behind dialogs and fade masks, which are black in every theme;
     - marked `/* fixed: why */`: print styles, the white switch knob, a white backing for transparent graphs, and the kind labels (open question 2).
   - The code block's colours are named variables on `.cb` (`--cb-bg`, `--tk-keyword` …), and a test checks each at 4.5:1 on the code backgrounds. That found the line numbers at 3.2:1 and comments on a highlighted line at 3.8:1; both are lighter now (`#84848f`, `#8e8e9a`).
   - Made to follow the theme: the green glow on a right answer (`--right`), the knob on a switched-on toggle (`--on-accent`), the row lines in presenting mode, and the kind labels' edges (their own colour, faded).

**Outside the theme on purpose:**
- **Code blocks** stay dark in every theme.
- **Presenting mode** (`body.cls-presenting`) stays light for projectors. It becomes a fixed set of role values, not a theme.

## Open questions

1. **Frame colour:** should it be free (a dark header over a light page), or only "follow cards" / "one step darker"? This note assumes free and optional.
2. **Question-kind labels:** are they part of the theme, or a fixed set of colours teachers learn to recognise? This note assumes fixed hues with a light and a dark variant: recognisable, but always readable.
3. **Brand on chrome:** should the current tab and top-bar actions use Brand, or stay neutral so the frame is calm? This note assumes Brand for the current place only.
