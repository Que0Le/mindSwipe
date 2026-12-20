# Phase 3 — a real teacher, a real classroom

Agreed on 2026-11-29. Tasks are tracked in [ROADMAP.md](ROADMAP.md).

## Goal

One teacher runs maths with real classes (years 7–10): prepares material, hands it
out, checks results, follows up. Students use phones or Chromebooks.

**Keep it simple.** Nothing is built for one country's or school type's system: no
curriculum levels, no school-specific roles or terms. A school expresses its own
structure through the names of its groups, packs and folders.

We provide the infrastructure and workflow; the question sets are written
separately.

**Not in this phase:** results from other subjects, class-head views, periodic
task series, sharing between colleagues, predicted grades, social and media
features.

## Concepts

| Concept | Meaning |
| --- | --- |
| Group | A class or course; a teacher has several |
| Question | A shared text with parts a, b, c |
| Set | Ordered questions (today "playlist") |
| Template | Our course pack, such as "Math 8": sets in topic folders |
| My library | The teacher's own sets, including copies of templates |
| Task | A set given to a group or to students, with dates and rules (today "assignment") |

- Cloning a template makes the teacher's own copy. Our later fixes are offered,
  never forced.
- A handed-out task does not change when the set is edited.
- A teacher has many groups and may teach more than one subject.

## Questions

- Each part has its own answer field and points. Students calculate on paper;
  getting the parts right is the evidence.
- Answer types (2026-12-03, `0026_answer_types.sql`):
  - *Number*: the same value, however it is written (`0,5` = `1/2`); optional
    tolerance.
  - *Text*: one of the accepted answers (one per line), exact apart from outer
    and doubled spaces, umlaut encoding and case (*Case matters* to count it).
    Up to 200 characters. The teacher states the format in the question.
  - *Choice*: exactly the correct choices. Students always get checkboxes, so
    how many are right shows only if the question says so. (Was "single" and
    "multiple".)
  - Later: free algebra (`2(x+1)`), and "accept this answer" on the results,
    for spellings the teacher did not foresee.
- The result is what counts; no automatic credit for working steps. The teacher
  can override a score or fix a key and regrade.
- Maths is written as `$...$`, `$$...$$`, `\$` and rendered with KaTeX
  *(done)*. Drawings (TikZ, plots) are attached as images.

## Authoring and import

Teachers should not have to learn a new format or give up printed worksheets.

- A form editor with live preview; LaTeX optional.
- Paste or drop `.tex`, see a preview, type missing solutions into the form;
  unreadable parts are reported by line and the rest still imports.
- A small style file and template, so one source prints and imports.
- If teachers already use a package such as `exam`, read that instead of adding
  our own commands.

The command set is **not fixed yet**; it depends on real worksheets. Draft:

```latex
\aufgabe{A phone plan costs 5\,€ a month and 0.10\,€ a minute.}
\teil{Cost of 30 minutes in €?}        \loesung{8}
\teil{How many minutes for 12\,€?}[2]  \loesung{70}
```

## Workflow and screens

**Prepare → Hand out → Check → Follow up**

- **Home:** *Classes* and *Exercise lists*. Nothing about students (it may be
  projected); what needs attention is in each class's private *Follow-up* tab.
- **Exercise lists** (was "Library"): templates and my lists for all my classes,
  preview exactly what students see, tick questions into a new or existing
  list, see which classes have each list, filter by tags.
- **Group page:** current and upcoming tasks, topics covered, private notes,
  class results. No student names here, because teachers project their screen.
- **Students view:** behind a small icon, list left and details right.
- **Hand out:** to one or several classes at once → type → now or later.
- **Individual follow-up:** suggest "needs support" and "ready for more"; the
  teacher edits and sends. Students never see who got what.
- Show trends with reasons, not predictions.

One kind of task, with types:

| Type | When | Solutions shown |
| --- | --- | --- |
| In class | this lesson | after each question |
| Homework | until a date | after each question |
| Extra | open | after each question |
| Test (graded) | fixed window, one try | after it closes |

## Graded tests

Needed for them, and not safe today because answers are sent to the browser:

- Answer keys students cannot read; grading in the database.
- Test questions hidden until the window opens.
- One attempt, time window, autosave, recovery after a lost connection.
- Teacher review and override, points, grade table (the teacher's own), release,
  export.
- Make-up tests and extra time for individual students.

The app proposes a score; the teacher confirms it. Cheating on a student's own
device cannot be prevented by the app.

## Order of work

0. Clickable screens ([mockup](mockup/phase3.html)), to get the teacher's reaction.
1. **Foundations:** groups and logins, question parts and answer types, answer
   keys moved to the server, import format.
2. **Library and templates:** browse, preview, clone.
3. **Classroom:** assign, group page, student view.
4. **Individual follow-up.**
5. **Graded tests.**

### Built so far (steps 0–3, and the start of 4)

- Database: `supabase/migrations/0019_classroom.sql`, tested by
  `supabase/tests/classroom_test.sql` (`npm run test:db`). Demo data: School 1
  (`supabase/seed/school1.mjs`, `npm run demo:school1`; [DEMO.md](DEMO.md)):
  9A/9B/9C, four teachers, weekly homework and in-class checks, week 3.
- A handed-out task is a frozen copy. Students read `task.content` (no keys) and
  answer through `submit_answers()`, which grades in the database and returns
  the verdict and solution for answered parts only. The first answer counts.
- Class logins are email accounts on `@students.mindswipe`, a domain nobody owns;
  the teacher sees the password once and can issue a new one.
- Numbers: `5`, `−5`, `0,5`, `.5`, `1/2`, `1 1/2`, `\frac12`, `1.000,5` and `1 000` are
  read. A lone `1.500` counts as 1.5, not 1500.
- The import format is the draft above plus English aliases, and the `exam`
  class is read as-is. Both wait for real worksheets (open question 1).
- The class page (from the teacher's sketch, 2026-11-30): tabs *Exercise lists*
  and *Members*. A list expands to its questions as students see them. The
  answers given stay hidden until "12 of 27" is clicked (one question) or *Show
  all answers* (every one), since they give the solution away as much as a
  green mark (2026-12-03); collapsing the list hides them again. Shown: per
  choice (plus "all correct"), or the numbers and words in the order they came
  in (equal ones grouped, so `0,5` = `1/2` and "Pythagoras" = "pythagoras"),
  the right ones marked; counts only, no percentages, never sorted. Names only in the overlays and the Members tab. A handed-out
  list can be edited for its class (`0020_task_edit.sql`): everything until the
  first answer, then only wording, keys, solutions and points.
- *Members* tab (`0021_class_members.sql`): teachers and students of the class;
  add anyone at the school (students as students, staff as co-teachers), new
  students with a user name and password, remove (the account and answers stay).
  A class keeps at least one teacher. QR device pairing was considered and
  dropped (2026-11-30): students keep user name and password. Joining one
  lesson by QR code is something else: it opens no account ([JOIN.md](JOIN.md)).
- *Follow-up* tab (private, with names) replaces "needs attention" on the home
  screen, which now shows nothing about students. Neutral name on purpose: the
  tab bar is visible when projecting. A class always opens on *Exercise lists*.
  *Follow-up* opens hidden (*Show*, or double-click the tab) and hides again on
  any change of tab. *Members* shows no results, so it is never hidden.
- *Presenting* switch (2026-12-01) in the class header, off at first and kept
  for the browser tab: light projector colours, larger text, the *Follow-up*
  tab is gone, every shown answer hidden again. Switching fades the page.
- List rows (2026-12-01): kind as a tag, "edited", "n / 27 done", the status
  (due, open, closed, starts), the average; grouped into *Current*,
  *Upcoming*, *Past* (collapsed) and *Archived*, with a filter. The page checks
  for new answers every 15 s while visible. *Archive* (`0022_task_archive.sql`)
  replaces *Remove*: students no longer see or answer the list, the teacher
  keeps it; deleting for good only from *Archived*.
- Closed (2026-12-02, `0023_task_closed.sql`): past its due date (plus 2
  minutes' grace for a slow connection) a list takes no answers. Students see
  it read-only ("closed Tue 1 Dec, 08:00"), with what they sent. The teacher
  reopens it with *Reopen: new due date …* in its ⋮ (or *Change due date …*
  while open). Lists without a due date stay open until archived.
- Question editor (2026-12-02): split view, the form on the left and the
  focused question on the right through the student's own view, before or
  after answering (with the worked solution). Question text, part texts,
  choices and solutions are plain text with maths: `$…$` / `\(…\)` inline
  (never across a line break), `$$…$$` / `\[…\]` as a block (the line breaks
  around it are dropped). A field warns when maths will stay text or has a
  TeX error. Titles stay plain text.
- URLs (2026-12-02): `/classes`, `/classes/12--7a` (with `/members`,
  `/follow-up`), `/classes/12--7a/lists/45--fractions` for a class's copy,
  `/lists` and `/lists/8--fractions` for the library. Only the number before
  `--` is read; the title is for people and is corrected in place after a
  rename. Old `/class/...` links still work.
- New school year (2026-12-02, `0024_school_year.sql`): each year of a class
  is its own group. A group has an optional period, a free label ("2026/27",
  "WS 26", "Spring"), set with *Name and period …* in the class ⋮. *New school
  year …* there creates the next group (new id, linked both ways: "continues
  7A · 2026/27", "Continues as 8A · 2027/28 →") with the teachers, the ticked
  students and copies of the ticked lists. Copies keep the class's edits but
  have no dates or answers: they wait under *Not handed out* (students don't
  see them) until *Hand out …*. The old group is archived: under *Past* on the
  home screen, no new answers, its lists closed but still readable for
  students (or archived, if unticked). *Archive …* / *Restore* do the same
  without a new year. No automatic naming: the teacher types the new name.
  Home filters by period: `/classes?period=2026-27`.
- List head (2026-12-03, `0027_set_tags.sql`): the title on its own line;
  folder, tags (chips; Enter or comma adds one, at most 20) and *Import
  LaTeX* / *Edit tips* below; the note under them, any length, resizable.
  Tags show in *Exercise lists*, where picking tags (one or several: lists
  with all of them) narrows the lists; a tag on the open list picks it too.
- *Edit tips* (next to *Import LaTeX*, also in a class's copy): maths forms
  and multi-line blocks (`aligned`, `gathered`, `cases`, `array`), each copied
  with a click, and an example worksheet for the import (`exampleTex.ts`; the
  import box copies or loads it too). Copying also works over plain http.
- Exercise lists home (2026-12-03): *Hand out* to several classes at once;
  each list shows the classes that have it; ticked questions become a new list
  or go to the end of one of mine (*Add to list …*, `0025_add_to_set.sql`, as
  copies). In the editor: *+ Sub-question c)* and *+ Choice*.
- Swipe (2026-12-03): a question is a post, so on a phone a student goes
  through an exercise list like short videos: one question per screen, *Check*
  on the card, the verdict and solution, then swipe up to the next. Snapping
  pauses while typing so the keyboard cannot jump. On a desktop it opens as
  pages with *Back* / *Next*; *Swipe* / *Pages* in the header switches, kept
  per device. Later: the student chooses (swipe, one long page, …) in their
  settings.
- Subjects (2026-12-03, `0028_task_subject.sql`, `0029_subjects.sql`): a
  teacher has one or more subjects in each class (set by themselves in the
  class ⋮, *Name, period and subjects …*; a co-teacher starts with the
  caller's). A list has one subject (the editor's *Subject*, preset when the
  teacher has only one; the folder is its topic), and a hand-out takes it over.
  A teacher sees, changes and follows up only the lists they handed out and
  those of their subjects; a class's other subjects stay out of sight,
  homeroom teachers included. Students see every list of their class. *New
  school year* copies only the caller's lists. With several subjects, the
  class page (*Exercise lists*, *Follow-up*) and *Exercise lists* get a switch
  *Mathe · Chemie · All*, remembered on the device; *Exercise lists* groups by
  subject, then topic. Students get the same switch on their home (the
  subjects of their lists, A to Z), and each list shows its subject. *Sort
  by* (top right): newest, due date, to do first, or subject; kept on the
  device. The class page has its own *Sort by* (newest, due date, title,
  average lowest first) within each section. *Exercise lists* sorts by title
  in its sections, or across all lists by recently changed, most handed out
  or most questions (each row then says where it belongs).
- A student's archive (2026-12-03, `0030_student_archive.sql`): two weeks after
  its due date a list leaves the student's home by itself, into *Archived*
  (collapsed, at the bottom). ⋮ on a list: *Archive* once the due date has
  passed (not before, and never for lists without one), *Restore* to bring it
  back, also an auto-archived one. Only the student's own view changes.
- In the app, "exercise list" replaces "set" and "task" (the code keeps the old
  names).
- Not yet: drawings as images; the teacher's score override (the table
  exists, no screen; step 5); "accept this answer"; handing out to single
  students (step 4).

## Before real pupils

- The school's approval, a data processing agreement, parents informed, accounts
  without private email addresses, a privacy notice.
- Server online with **working backups** (parked; see [backup.md](backup.md)).
- The app must tell open tabs when a new version is deployed.
- Until then: made-up names only.

## Open questions

1. Two real worksheets with solutions, in the format the teacher uses today.
2. How a test score becomes a grade.
3. May a digital test count towards the grade at this school?
4. When should the first test run in the app?
