# Live practice: the whole class practising together for one lesson

Status: **built, on the dev box** (2026-12-20, migrations `0039`, `0040`). Not on the VPS, not yet
tried with a class. For the [first classroom test](CLASSTEST.md).

**Decided:** one page, *Live practice* (`/join`), open to anyone. Only signed-in teachers
start one. The line under the name: "The whole class at once. No account, no marks."
(Named 2026-12-20, after Kahoot, Nearpod and Quizizz: "live" means together, now. Not
"group", which already means a class; in the code and database it is still `live_group`.)
Students type a code and a short real name ("Michael D."); the teacher can
change or remove names. Every student has a device. English is fine for now.

**The rule:** a name belongs to this live practice only. It opens no account and no history, and
the teacher isn't told when a student is signed in.

## How it works

| Teacher | Student |
|---|---|
| *Live practice* → *Start live practice*: QR code, address, a code such as `ACD 234`, number joined | Scans (code filled in), or opens `/join` and types the code |
| Sees the names arrive, one line each | Types a name, then "You're in. Waiting for the teacher." |
| Picks *Check at once* or *Check together*, then one of their exercise lists → *Start* | The list opens by itself within 6 seconds |
| Sees answered, right and *needs help* per student, and the answers per question | *Check at once:* answers, sees the solution, goes on. After two wrong in a row: "Ask your neighbour or your teacher" |
| *Check together:* "21 of 24 have submitted everything" → *Check for everyone* | Presses *Submit*, can change the answer until the check, then sees results and solutions |
| *Show to students*, if wanted | Sees what the class answered, without names |
| Starts another list if there is time | It replaces the first one; nobody joins again |
| *End live practice*, or it ends by itself after 90 minutes | Can open the results on that device until it is deleted |

## Check together

- The server answers only "submitted". Right or wrong, the answer and the solution stay
  on the server until the teacher checks, or the live practice ends. Tested.
- The last answer before the check counts. Questions left empty are shown with their answer.
- Cards to turn over have nothing to check, so this mode leaves them out.
- Starting another list without checking: students never see the results of the first one.
  The app says so before it starts.

**A started list is a copy** with numbers of its own. The original stays closed to
students, and editing it changes nothing in a running live practice.

**What a copy can't stop:** a *public* list can be found and practised in Explore. The app
warns before starting one this way. For a check together, use a list that isn't public.

## What the class answered

- **Choices:** a bar and a count each, the right ones marked. With several right ones also
  "All right: 3".
- **Typed answers:** the five most common, equal ones together (0.5 = 1/2). The right
  answer is always there, even with 0. The rest is behind "+ 4 others".
- **On the board:** answers given once wait behind "others". With *Check together* nothing
  can be opened before the check.
- **Hide from students:** takes a typed answer off the board and the students' devices. It
  is still counted.
- **On the students' devices** only after *Show to students*, and only from 5 answers on.
  Typed answers appear if at least two gave them. With *Check at once*, a student sees
  only questions they have answered.

## The names

- **Same name twice:** the server adds `-1`, `-2`, … Upper and lower case count as the same.
- **Change a name:** double-click it, type, Enter (Esc cancels). The pencil does the same on
  a touch screen. The student sees the new name and can't change it back.
- **Remove** (⋮): the device is out, its answers are deleted, the code no longer works for
  it. *Let back in* undoes the block; the answers stay deleted.
- **Click "7 of 15 · 5 right"** to see that student's answers.
- **Needs help:** two wrong in a row, or no answer for 4 minutes. *Not active:* the page
  isn't open on the device.
- **On the board:** a new live practice opens with *Presenting* on. Names are then gone, and the
  answers stay hidden until the teacher clicks a question's count.

## What happens when …

| | Then |
|---|---|
| a student types somebody else's name | The teacher sees two of them. Nothing reaches the other student's account |
| a removed student uses another browser | Counts as a new device; *Close joining* stops it |
| refresh, locked phone, closed tab | Same name, same question, answers still there. `/join` offers *Go back in* |
| a shared Chromebook | Click the name → *Not me*; the next student joins under their own name |
| the laptop dies | Students go on; it is under *Live practice* on any device the teacher signs in on |
| the Wi-Fi or the server fails | The list on paper. **Print it before the test** |

Limits: 60 students per live practice, 5 open per teacher. With *Check at once* the first answer counts.

## Privacy

- The teacher's functions return names and answers, never an account. Tested.
- Nobody can read the tables directly; another teacher at the school gets nothing.
- Names and answers are deleted 14 days after the live practice was started (every night at 3:17).
- Nothing goes into anyone's practice history.

## What this can't do

- Count for grades: a typed name proves nothing. For that, hand the list out to a
  class with logins.
- Follow a student from lesson to lesson. Same reason, and on purpose.

## Before the test

1. **Ask the school:** may we store a short real name with answers for 14 days? This is
   **personal data of minors**, so the school, and perhaps the parents, must agree. If
   not: made-up names, no other change.
2. **Ask the school:** may students use their devices in this lesson? In Berlin
   [each school decides](https://www.lehrer-online.de/aktuelles/aktuelle-nachrichten/news/na/handyverbote-an-schulen-die-neuen-regelungen-der-bundeslaender/).
3. Do the app and its data address open in the school Wi-Fi and on the school's
   Chromebooks? Schools often allow only listed sites.
4. Put migrations `0039` and `0040` and the app on the VPS. Run them as `supabase_admin`.
5. One list of 12–20 questions on the class's topic, every answer checked by hand.
6. Rehearse with 30 devices behind one address. Every new device gets a hidden account:
   check the sign-in limit on the VPS and the live Cloudflare rule
   ([TUNNEL_CF.md](TUNNEL_CF.md)). 20 sign-ups in 10 minutes send a Discord alert; that is
   expected in a lesson.

## Later

**Accept a lesson into the own history.** The student decides, on their own device,
before the live practice is deleted; the teacher isn't told.

**Student passwords, before real class logins.** Today a teacher sees the password
they create, and any teacher at the school can issue a new one for any class login
(`issue_login`, `0019`) and sign in as that student, who isn't told. So:

- Only a teacher of the student's own class can give a new password.
- Students choose their own password at the first sign-in and get a recovery code.
- The student sees that a teacher reset it. Private history stays locked until
  the recovery code is entered; without password and code it is lost.
