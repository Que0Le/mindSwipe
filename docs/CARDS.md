# Richer cards: code blocks and media

Design paper, 2026-12-11, branch `rich-format-card`. Companion to
[MEDIA.md](MEDIA.md), which covers storage and the audio player in detail.

**The short version**

1. **The text stays the truth.** No new columns, no block structure. Code is a
   Markdown fence in the text, media is a `![alt](media:id)` token (MEDIA.md),
   maths stays `$…$`. Every place that holds text today (`question.text`,
   `question_part.prompt`, `choices[].text`, `solution`) can hold them, and the
   task copy (`task.content`), clones, search and seed JSON need no change.
2. **Code first, then media, then maths.** Java uses `$` (`Outer$Inner`,
   `"$" + x`), so nothing inside code is ever read as maths.
3. **Line numbers are content, highlighting is taste.** The author decides
   numbering (answers say "line 7 does not compile"); highlighting has an
   author default, and a learner can switch to an "exam look" (the real OCP
   exam shows plain code).
4. **A code block never traps a swipe.** On touch screens it grows and the
   card scrolls; it only scrolls sideways itself. On desktops it may scroll
   inside itself, because the mouse wheel hands over cleanly.

---

## 1. The format

````
What does this print?

```java lines
public class Main {
    public static void main(String[] args) {
        var s = "a$b";
        System.out.println(s.length());
    }
}
```
````

- **Block:** a line that starts with three backticks opens it, a line with only
  three backticks closes it. The line break before and after belongs to the
  block, as with `$$…$$`.
- **Inline:** `` `x++` `` in running text or a choice. Two backticks
  (` `` a`b `` `) for code that contains a backtick.
- **Settings** on the opening line, in any order after the language:

| Setting | Meaning |
| --- | --- |
| `java`, `sql`, `python`, … | language; unknown names show as plain code |
| `lines` | line numbers from 1 |
| `lines=12` | line numbers from 12 (an excerpt of a longer file) |
| `plain` | no highlighting by default |
| `mark=3,5-7` | highlight these lines (in the numbers shown) |
| `title=Main.java` or `title="My File.java"` | a file name above the code |

Unknown words are ignored, so later settings do not break old clients.

### Where what is allowed

| Place | Code | Media |
| --- | --- | --- |
| question text, part prompt | blocks and inline | yes |
| choices | blocks (compact: no toolbar, lines wrap) and inline | pictures yes (tapping ticks the choice); audio only by name: a play button inside a choice would tick it |
| solution | blocks and inline | no (MEDIA.md: timestamps link into the question's audio) |

### Parsing

`splitRich` (`frontend/src/richSplit.ts`) returns `text | math | code`
segments (media follows in the same function). Fences and inline code are cut
out first; only the text between them goes through `splitMath`. `\$` keeps
working in text; inside code every character is literal.

The editor warns about an unclosed fence, as it warns about an unclosed `$`,
and maths checks skip code.

## 2. The code block

- **Highlighting:** Prism core plus one grammar per language, loaded with
  `import()` the first time a card shows code of that language. Maths-only sets
  do not grow. Tokens become React spans line by line: no `innerHTML`, nothing
  new to sanitise. The block first renders plain and colours in when the
  grammar has loaded.
- **Lines:** every line is its own row. The number column is sticky on the left
  while the code scrolls sideways, cannot be selected (copying gives only the
  code), and is hidden from screen readers.
- **Toolbar:** title or language on the left; *Exam look*, *Wrap*, − and +
  on the right. Choices get no toolbar (a button inside a button) and always
  wrap.
- **Exam look** and **text size** are the learner's, remembered on the device
  (`codePrefs.ts`: `ms_code_exam_look`, `ms_code_size`) and applied to every
  code block on the page at once, choices included. Exam look only shows where
  there are colours to switch off (not for `plain` or unknown languages). Text
  size goes 5–25 px in steps of 1, 13 by default; − and + stop at the ends.
- Text size changes the card's height, like *Wrap*: on an iPhone it may hit the
  same swipe problem (see the known problem below).

### Scrolling and the swipe view

The swipe view is native `scroll-snap` (`.tp-swipe`); each question slot
(`.tp-slot`) already scrolls when the card is long. On iOS and Android one
finger movement latches onto one scroller: reaching the end of an inner
scroller does not hand the rest of the movement to the outer one. A code block
with its own vertical scroll would be a third level and would trap the learner.

| Direction | Rule |
| --- | --- |
| sideways | `overflow-x: auto` inside the block, plus *Wrap*. The browser locks a gesture to one axis, so this never fights the vertical swipe. A phone shows about 40 monospace characters; OCP code is 60–80 wide. |
| up/down, touch | the block grows to full height, the card scrolls (two levels, as today) |
| up/down, mouse (`pointer: fine`) | the block stops at 60 % of the screen height and scrolls inside |
| very long code | the card scrolls; − makes more of it fit |

**Known problem (open):** on iOS Safari, tapping *Wrap* stops the swipe to the
next question (the card still scrolls). See the backlog in
[ROADMAP.md](ROADMAP.md#cross-cutting-backlog-any-phase).

## 3. Audio and images

As in [MEDIA.md](MEDIA.md), with these additions for the player:

- `QuestionPlayer` knows the active question; an `ActiveSlot` context tells
  each audio player whether its card is the one on screen. Others pause and
  stay `preload="none"`; the next card may start loading.
- One module-level rule: only one sound at a time.
- A practice set or task loads one `media` map (`publicId → url, kind,
  duration`) with its questions.
- Public sets in Explore are open to anonymous learners: storage access must
  allow "used in a published set", not only "visible to my class".
- In swipe mode the player sticks to the top of the card while the parts
  scroll under it.

## 4. Authoring

- The text fields warn about an unclosed fence; maths checks ignore code.
- *Tab* inside a fence indents (four spaces) instead of leaving the field.
- Edit tips list the fence settings.
- OCP seed: code goes into the `q` field as a fence (`\n` in JSON);
  `build.mjs` rejects unclosed fences.
- Later: *Import LaTeX* maps `lstlisting`, `verbatim` and `minted` to fences.

## 5. Plan

| Step | Scope | Effort |
| --- | --- | --- |
| 1. Code | `splitRich`, `RichText` (replaces `MathText`), the code block with Prism, line numbers, marks, wrap, scrolling rules; editor warnings and Tab | 1.5–2 days |
| 2. Exam look, text size | learner switch "plain code"; − / + for the code's text size | ½ day |
| 3. Audio | done for the pilot, see MEDIA.md "Built": upload, player, access incl. public sets and tasks | ~3 days |
| 4. Images | done for the pilot, see MEDIA.md "Built": upload with scaling, in text and choices | 1 day |

Before turning on inline code in production, check the live data for stray
backticks:

```sql
select count(*) from public.question where text like '%`%';
select count(*) from public.question_part
where prompt like '%`%' or solution like '%`%' or choices::text like '%`%';
```
