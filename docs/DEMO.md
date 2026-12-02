# Demo

Runs on the dev box: **http://192.168.178.38:8080** (home network only).
Persona password: `demo1234`.

## Reset between runs

```powershell
npm run demo:reset      # from the repo root, then reload the browser
```

It puts all app data back to the saved starting point and moves dates forward, so
"due today" and the deadlines look the same on any day. Everything added or
changed since the snapshot is **deleted**.

## Walkthrough (about 10 minutes)

Switch persona with the menu at the top right.

1. **Public visitor** (open network): swipe a few cards, answer one, open
   *Details*. Point out the ad: this is the free tier.
2. **Alex** (student, paid school): no ad. Show assignments and playlists. Tap
   **Due today: 9**, get one wrong on purpose, then go home: the count drops.
3. **Ms. Schmidt** (teacher, same school) → **Class dashboard**
   - *Overview*: plain-language conclusions, such as who is at risk. Switch
     "Viewing as" to the Mathematik teacher.
   - *Content*: which playlists are too easy or too hard; 📊 shows each card.
   - *Students*: filter by class 7A / 7B and open a student.
4. **Moderation**, still Ms. Schmidt: dashboard → playlist **Fortgeschritten** →
   first card → *Details*. Two comments are waiting: approve one, reject the spam.
5. **Classroom** (Phase 3), still Ms. Schmidt → **Classroom**
   - *Home*: groups 7A and 7B, nothing about students (it may be projected).
   - *7A* → *Exercise lists*: no names, safe to project. Expand a list: each
     question as students see it, with how many gave each answer (per choice,
     or the numbers in the order they came in). Right answers stay hidden:
     click "12 of 27" on a question, or *Show all answers*. Lists are grouped
     into Current / Upcoming / Past / Archived, with a filter; new answers
     appear by themselves. ⋮ on a question: who answered what. ⋮ on a list:
     edit in a new tab (locked to wording and keys once answered), progress
     per student, change the due date (*Reopen* on a closed list), archive
     (restore or delete for good under *Archived*). After the due date
     students can only look at a list, no longer answer it.
     Search the library to hand a list out.
   - *Presenting* (top right): projector colours, larger text, no Follow-up
     tab, answers hidden again. Switch it off at the desk.
   - *Library*: templates Math 7 / Math 8 and her copies; one copy offers the
     template's newer version. Pick questions into a new set, assign a set.
     *New list*: the form on the left, the question being edited on the
     right as students get it (*Before* / *After answering*). Every text
     field takes maths: `$x$` or `\(x\)` in a line, `$$x$$` or `\[x\]` as a
     block; Ctrl+M wraps the selection in `$…$`.
   - *Follow-up* opens hidden: *Show*, or double-click the tab; switching
     tabs hides it again.
   - *Follow-up* tab (private): who hasn't finished an open list, who is
     well below the class on the last five lists.
   - *Members* tab: teachers and students. Search the school and *Add*; *New
     student* creates a login, shown once; ⋮ → new password or remove. In a private window, use
     *Class login…* in the menu with it, open the task, answer.
6. **Prof. Rivera** (private school) → **Author a card**: the studio with
   playlists and topics. Create and publish a card.

Then `npm run demo:reset`.

## Changing the starting point

Set the app up the way every demo should begin (through the app), then:

```powershell
npm run demo:snapshot   # replaces the saved starting point
```

Take it from a clean state: reset first, make your changes, then snapshot.

## Limits

- Accounts and passwords are not part of the snapshot.
- Bookmarks ("save") live only in the browser and are not reset.
- The public visitor starts empty in a new private window.
- The dev box serves a built copy of the app: code changes need a rebuild and copy
  to `~/mindswipe/web/site`.
- Another host needs its own snapshot, and the two `demo:` scripts in
  `package.json` point at `dev1-u26`. **Never run them against real user data.**
