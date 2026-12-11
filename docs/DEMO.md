# Demo: School 1

Runs on the dev box: **http://192.168.178.38:8080** (home network only), or the
dev server (`npm run dev`, port 5180). Every password is `demo1234`.

## Load or reset

```powershell
npm run demo:school1    # from the repo root, then reload the browser
```

**This deletes all app data and all accounts on the dev box** and builds School 1
from [`supabase/seed/school1.mjs`](../supabase/seed/school1.mjs). Run it again to
start over. Dates are counted from the day it runs, so it is always the third
week of the school year: weeks 1 and 2 are over, week 3 is under way. The same
answers come out every time (a fixed random seed).

Signed-in browsers lose their account when it runs: pick a persona again in the
menu (top right).

## The school

| Class | Students | Homeroom teacher |
| --- | --- | --- |
| 9A | 10 | Frau Weber |
| 9B | 13 | Herr Schulz |
| 9C | 15 | Frau Yilmaz |

**Past classes.** The same classes in the two school years before, archived as
*New school year* leaves them (students can still open their closed lists):
**7A–7C** (2024/25) and **8A–8C** (2025/26), each continuing into the next
(7A → 8A → 9A). Per subject and year one topic, a Hausaufgabe and a
Lernkontrolle in week 10, with the answers given then, tagged with the year
(*2025/26*). One student, **Lukas Brandt** (`lukas9316`), was in 7C and 8C and
left the school; the last student of 9B is new this year and has no past class.

| Teacher | Teaches (all three classes) | Sign in |
| --- | --- | --- |
| Frau Weber | Mathe, Chemie | `weber@school1.demo` |
| Mr. Clarke | Englisch | `clarke@school1.demo` |
| Herr Schulz | Deutsch | `schulz@school1.demo` |
| Frau Yilmaz | Physik | `yilmaz@school1.demo` |

Each subject has its lesson on one weekday (Englisch Monday, Mathe Tuesday,
Chemie Wednesday, Deutsch Thursday, Physik Friday), 9A first, then 9B and 9C.
Per subject and week:

- a **Lernkontrolle** (in class): a few questions during the lesson, closed 30
  minutes later. This week's are *Upcoming* until their day;
- a **Hausaufgabe** (homework), given after the lesson, mostly due before the
  next lesson a week later; some sooner (Mathe in weeks 2–3, Englisch in week
  3) or later (Deutsch week 2: two weeks, still open; Physik week 3: ten
  days). Most students haven't done this week's yet.

Per subject also an **Extra** list without a due date (handed out in week 2,
done by only some), and one list not handed out yet (tag *Entwurf*). Lists
carry the tags *Woche 1–3*, *Hausaufgabe*, *Lernkontrolle* or *Extra*. Questions use all three
answer types (number, text, choice).

The students are made up. Their answers follow how good and how diligent each
one is: in every class one student rarely does homework and one struggles, so
*Follow-up* has something to show. Wrong answers are the typical ones (`5,2`
instead of `4,8`, "Elecktron", "have seen" for "saw").

Students in the persona menu: **Mia Becker** (9A, strong), **Jonas Wolf** (9B,
average), **Emre Kaya** (9C, weak). Any other student: *Class login…* with the
user name from the class's *Members* tab and `demo1234`. User names are the
first name, then 9, the class (1 = 9A, 2 = 9B, 3 = 9C) and the seat: `mia9101`,
`jonas9201`, `emre9301`.

## Walkthrough (about 10 minutes)

1. **Frau Weber** → *Classes*: 9A, 9B, 9C (nothing about students: it may be
   projected).
2. *9A* → *Exercise lists*: her Mathe and Chemie lists only (each teacher
   sees their own subjects), *Current* first. *Mathe · Chemie · All* under
   the tabs switches subject, here and in *Follow-up*. Expand a Lernkontrolle: each
   question as students see it. The answers given, and which is right, stay
   hidden until "8 of 10" or *Show all answers*.
   *Presenting* (top right) for the projector.
3. *Follow-up* (*Show*): overdue homework with who hasn't started or finished,
   and who is well below the class.
4. *Members*: teachers and students, logins, new password.
5. *Exercise lists* (top): her 24 lists (8 from past years), tags to filter (*Woche 3*,
   *Entwurf*), which classes have each list. Tick questions into a new list or
   *Add to list …*; *Hand out* to several classes at once.
6. Open a list → *Edit*: the editor with the student's view on the right,
   *Edit tips* for maths, *Import LaTeX*.
7. Class ⋮: *Name, period and subjects …* (her own subjects in this class),
   *New school year …*, *Archive …*. *Classes* → *Past*: 7A–8C; the period
   menu (*2026/27*, *2025/26*, *2024/25*) narrows the list. A past class shows
   its lists and answers as they were.
8. **Emre Kaya** on a phone (or the browser's phone view): this week's
   homework to do, closed Lernkontrollen to look back at; the subject chips
   (*Chemie … Physik · All*) narrow the lists, *Sort by* (top right) orders
   them. Week 1's Lernkontrollen are already under *Archived* (two weeks past
   due); ⋮ on a closed list → *Archive*, on an archived one → *Restore*. Open a homework:
   one question per screen, *Check*, then swipe up to the next, like short
   videos. *Pages* (top right) switches to Back / Next, the desktop default.
9. Back as **Frau Weber**: the answer appears in 9C within 15 seconds.

## Explore: public sets

*Explore public sets* on the home page (everyone signed in, also students and
teachers) searches public sets by title, description, subject, tag or question
text, and opens one in the same player as the exercise lists. Answers are
graded on the server and nothing counts for a class; a set's trap answers show
"🪤 You fell for it".

School 1 has no public sets. The public sets come from their own seeds,
additive, and must be loaded again after `npm run demo:school1` (which deletes
everything):

- **tech-bro-#1**: 50 tech trivia questions with traps.
- **dad-joke-#1**: 300 dad jokes as reveal cards: tap to reveal the punchline,
  then react 😩 groan · 😂 LOL · 🙄 heard it (migration 0032).
- **ocp-ch01-basics … ocp-ch11-localization**: an OCP Java bank of 1000
  questions, one set per chapter, by ocp-sensei
  ([seed/ocp/README.md](../supabase/seed/ocp/README.md)).

```bash
node supabase/seed/tech-bro-1.mjs | ssh dev1-u26 "docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1"
node supabase/seed/dad-joke-1.mjs | ssh dev1-u26 "docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1"
node supabase/seed/ocp/build.mjs | ssh dev1-u26 "docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1"
```

## Limits

- Only the dev box (`dev1-u26` in `package.json`). **Never run it against real
  user data.**
- The old card feed and its Phase 2 screens (topics, playlists, Card Studio,
  class dashboard) were removed on 2026-12-11; the app is the classroom and
  Explore.
- The dev box serves a built copy of the app: code changes need a rebuild and
  copy to `~/mindswipe/web/site`.
- The old demo (Lincoln High) was deleted on 2026-12-03; backups from before
  are in `~/mindswipe/backups/` on the dev box.
