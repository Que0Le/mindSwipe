# Media in questions: listening first

Discussion paper, 2026-12-04, branch `rework-public`. Nothing is built yet.

**The short version**

1. **The question model already fits.** A listening task is one recording plus
   several questions about it. That is a `question` (shared text + recording)
   with parts a, b, c. No new card type.
2. **Media is a token in the text, like maths.** `![alt](media:k3f9x)` can
   stand in the question text, a part, a choice or a solution. The file lives in
   storage, its details in a `media` table, and a `question_media` table (kept
   in step on save) answers who may load it and when it can be deleted.
3. **Germany needs it now, Vietnam later.** Listening (Hörverstehen) is 20–25 %
   of the English Abitur in most states. The Vietnamese THPT English exam has
   no listening part (40 multiple-choice questions, 50 minutes), so in Vietnam
   listening serves the textbooks and IELTS/VSTEP prep, not THPT.
4. **The player follows exam rules.** Tap to play (phones block autoplay), stop
   when the card is swiped away, an optional play limit ("you hear it twice"),
   and the transcript appears only after answering.
5. **Storage is already running.** The dev box has `supabase-storage` (file
   backend, 50 MB per file). One private bucket, signed URLs. Audio as AAC in
   `.m4a`, mono, ~48 kbit/s: about 360 KB per minute.
6. **First step: about 2–3 days.** Tokens in `MathText`, upload in the set
   editor, a player that pauses on swipe, transcript after answering.

## Built (steps 1 and 3, 2026-12-11, branch `rich-format-card`)

- Migration `0034_media.sql`: tables `media` and `question_media`, private
  bucket `media` (audio only, 10 MB), storage policies, `add_media()`,
  `media_info()`, `can_read_media()`. Run it as `supabase_admin` (storage
  policies need a superuser); it creates the app's objects as `postgres`.
- Who may load: the owner; anyone who can see a question using it; anyone,
  for a public or unlisted set (Explore); the teachers and students of a group
  with a task whose copied text shows the token.
- Set editor: *Add audio* under each question's text. Player: tap to play,
  one sound at a time, pauses when less than half of it is on screen, 1× or
  0.75×, nothing downloaded before play. In a choice only the name shows.
- Test: `supabase/tests/media_test.sql` (in `npm run test:db`).

Pictures (step 3 below, migration `0035_media_images.sql`, also run as
`supabase_admin`): JPEG, PNG or WebP up to 2 MB, no SVG (it can carry
scripts). *Add picture* next to *Add audio*; a photo over 2 MB or 1600 px on
its long side is scaled down to a JPEG in the browser first. Width and height
are stored, so the card keeps the picture's space before it loads (at most
55% of the screen tall, 140 px in a choice). Pictures work in choices too:
tapping one ticks the choice. Transparent pictures get a white background.
The same token, access rules and test file (`media_test.sql`).

Not as planned above, for now:

- **Transcript:** no column; the author writes it into a worked solution,
  which students see only after answering.
- **Not yet:** the player sticking to the top while parts scroll, play
  limits and exam rules per task, the play log, timestamps in solutions,
  service-worker caching, cleanup of unused files, server-side conversion,
  tapping a picture to see it bigger.

---

## 1. Why, and for whom

| Market | Listening in the exam | What it means for us |
| --- | --- | --- |
| Germany, Gymnasium | English Abitur: Hörverstehen 20–25 % of the mark, 2–4 texts of up to ~5 min, ~30 min in total; Bavaria splits it into three sub-tasks (e.g. matching) | Direct exam practice for the pilot schools. Also French, Spanish, Latin pronunciation later. |
| Vietnam, THPT | English: no listening part, 40 four-option questions in 50 min | Not needed for THPT. Still needed for the textbook series (each unit has listening), Grade 10 entrance, IELTS / VSTEP. Maths stays first. |

Media also helps maths: THPT maths uses graphs and variation tables, and a
graph is easier as an image than in LaTeX. With media as a token in the text,
images work anywhere text does, including as answer choices ("which graph
shows $f$?").

## 2. The card

```
┌─────────────────────────────────┐
│ 3.  Listen to the conversation. │
│ ┌─────────────────────────────┐ │
│ │ ▶  ━━━━━━○──────  0:42/2:10 │ │  ← sticks to the top while scrolling the parts
│ │    1× · 0.75×    plays 1/2   │ │
│ └─────────────────────────────┘ │
│ a) What was this discussion     │
│    about?                       │
│    ○ A  a school trip           │
│    ○ B  a birthday party        │
│    ○ C  a job interview         │
│ b) Why is Tom late?   …         │
│                         [Check] │
└─────────────────────────────────┘
       after Check:  ▸ Transcript
```

- **The player stands where the token is.** Usually that is the question
  text, so every part sees it; in swipe mode it sticks to the top while the
  parts scroll.
- **One recording, several questions** = one question with parts. Short clips
  ("what did she say?") are one question with one part. No new answer types:
  choice, text and number already cover listening tasks.
- **Read first, then listen.** Exams give reading time before the audio. The
  parts are visible before pressing play, so the card works the same way.
- **The transcript is part of the solution.** Same rule as the class page
  ("hide what gives the answer away"): shown only after Check. A teacher can
  allow it earlier (e.g. for students with hearing impairments).
- **Solutions can jump into the audio.** "The answer is at 1:12": a timestamp
  in the solution text becomes a link that plays from there. This turns a wrong
  answer into another listen at the right spot.

## 3. Player rules

| Rule | Why |
| --- | --- |
| Tap to play, never autoplay | iOS and Android block sound without a tap. It also stops a feed from shouting. |
| Only one sound at a time; swiping away pauses | `TaskPlayer` already knows the active `index` on scroll; pause every player whose slot is not the active one. |
| Play limit per question: unlimited (practice) or N (exam style, usually 2) | The Abitur plays each text twice. The limit is enforced in the browser, which is enough for practice. Plays are logged so a teacher sees "listened 5 times". |
| Speed 1× / 0.75×, seeking allowed in practice | Learning, not testing. In exam mode: no seeking, no speed change. |
| `preload="none"` on cards that are not visible; fetch when the card becomes active | Data cost on cheap phones. The next card can start loading when it is one swipe away. |
| No background play / lock-screen controls | It is a question, not a podcast. |

Practice versus exam rules are a setting on the **task** (assignment), not on
the question, so one set can serve both.

## 4. Data and storage

The question format stays text. Media is referenced from the text the same
way maths is written in it, and the file never enters the database.

| Data | Where it lives |
| --- | --- |
| audio and image files | storage bucket `media` (private) |
| type, size, duration, transcript, source | table `media` |
| where the media appears | token `![alt](media:id)` in the text |
| which questions use which file (access, cleanup) | table `question_media`, kept in step with the tokens on save |
| play limit, exam rules | on the task, not the question |

### The token

```
question.text:
  Listen to the conversation.
  ![Two friends at the station](media:k3f9x)

part a  prompt:  What was this discussion about?
        choices: [{id:"c1", text:"a school trip"}, {id:"c2", text:"a birthday party"}, ...]

part b  prompt:  Which graph shows $f(x)=x^2-1$?
        choices: [{id:"c1", text:"![](media:p8q2m)"}, {id:"c2", text:"![](media:z1w7d)"}, ...]
```

- **Markdown image syntax**, `![alt](media:<public id>)`, for audio and
  images alike. The alt text is for screen readers and is shown if the file
  fails to load. The id is a public id, not the internal number (as for posts
  since migration `0017`).
- **Allowed wherever text is:** `question.text`, `question_part.prompt`,
  `choices[].text` and `solution`. No new column per place.
- **Rendering:** `splitMath` becomes a general splitter that returns text,
  maths or media segments; `MathText` draws a player or an image for media.
  A token inside `$…$` stays maths; a backslash before it (`\![…](…)`) keeps
  it as plain text, the same way `\$` does for dollars.
- **Editing:** the set editor gets an "Add audio / picture" button that uploads
  the file and inserts the token at the cursor. Teachers never type ids. LaTeX
  import can map `\includegraphics{…}` to a token later.
- **Clones copy the text, so they share the file.** A template used by 30
  teachers stores the recording once.

### Tables

```sql
create table public.media (
    id          bigint generated always as identity primary key,
    public_id   text   not null unique,          -- the id in the token
    tenant_id   bigint not null references public.tenant (id),
    owner_id    uuid   default auth.uid() references auth.users (id) on delete set null,
    kind        text   not null check (kind in ('audio', 'image')),
    path        text   not null unique,          -- object path in the 'media' bucket
    mime        text   not null,
    bytes       int    not null,
    duration_ms int,                             -- audio
    width       int,                             -- image
    height      int,
    transcript  text   check (char_length(transcript) <= 20000),
    source      text,                            -- who made it / licence / "TTS"
    created_at  timestamptz not null default now()
);

-- Which question uses which media. Rebuilt from the tokens whenever a question
-- or its parts are saved (in the same save function, or a trigger).
create table public.question_media (
    question_id bigint not null references public.question (id) on delete cascade,
    media_id    bigint not null references public.media (id),
    primary key (question_id, media_id)
);
create index idx_question_media_media on public.question_media (media_id);
```

- **The token is the truth for placement; `question_media` is the truth for
  rights.** Parsing the tokens in SQL on save keeps the two from drifting: a
  regular expression over the text, prompts, choices and solutions of the
  question. A token whose media id is unknown or belongs to someone the
  author may not use is rejected on save.
- **Access:** storage RLS on `storage.objects` allows reading a file if the
  caller can see a question that uses it (through `question_media`), or owns
  it. Upload: only teachers and authors, into their own folder.
- **Loading:** when a task opens, one call returns the media of all its
  questions with **signed URLs** (e.g. 1 hour). No request per file. Signed
  URLs change, so the service worker caches media by object path, not by URL.
- **The transcript must not leak.** It is not part of the media list a task
  loads; it comes with the solution after Check, like the worked solutions.
- **Cleanup:** a media row with no `question_media` row and older than a day
  (so a fresh upload is not lost before its question is saved) is deleted with
  its file by a periodic job.
- **Limits:** the dev box allows 50 MB per file. For speech, cap uploads at
  10 MB and ~10 minutes; images at 2 MB.

### Format

- **AAC-LC in `.m4a`, mono, ~48 kbit/s** plays in every browser that matters,
  including old iPhones. That is ~360 KB per minute: a 2-minute clip is under
  1 MB, and a class of 30 doing 10 clips uses about 200 MB in total.
- Opus is smaller for speech, but Safari support depends on the container and
  the iOS version (WebM from 17.4, Ogg from 18.4, MP4 from 17). Not worth the
  trouble for a pilot.
- **Converting uploads:** there is no app server yet. For the pilot: accept
  `.mp3` and `.m4a` as they are, read the duration in the browser, enforce the
  size limit. Later the parked Spring backend (or a small worker with ffmpeg)
  converts every upload to the format above and makes loudness even.

## 5. Making the audio

- **Do not upload textbook CDs or Abitur recordings.** Publishers and state
  ministries own them; using them in an app shared beyond one class is a
  copyright problem. A teacher may use them in their own class under narrow
  school rules, but templates and public sets need audio we may share.
- **Record it yourself or with partners:** a phone in a quiet room is enough
  for dialogues. Two speakers is better than one.
- **Text-to-speech for scripted dialogues:** current multi-voice TTS is good
  enough for practice and makes hundreds of clips cheap. Label it as generated
  (`media.source`). For Abitur practice, real voices with accents are better.
- Keep the **transcript** with the media item. It is the solution, it makes
  the set searchable, and it is what TTS was made from.

## 6. Plan

| Step | Scope | Effort |
| --- | --- | --- |
| 1. Listening in class sets | `media` + `question_media` + bucket + storage RLS; media tokens in `splitMath` / `MathText`; upload button and transcript in the set editor; player that pauses on swipe; transcript after Check | 2–3 days |
| 2. Exam style | play limit and no seeking per task; play log for the teacher; timestamps in solutions; service worker caches media | 2 days |
| 3. Images | picture tokens in text and choices (maths graphs, maps), sizing on the card | 1 day |
| 4. Later | converting uploads on the server, video (object storage + CDN, as in TECH.md) | — |

## 7. Open questions

1. Does the pilot teacher teach English or another language, or do we build
   this for the next school? It decides whether step 1 comes before the public
   rework.
2. Play limit: per task (as proposed) or also a default per set?
3. Who records the first sets: the teacher, us with TTS, or a partner?
4. Should a student's own recording (speaking practice) come later? It would
   reuse the same bucket but needs consent rules for minors' voices.

## Sources

- Abitur listening: [MV, Hinweise Hörverstehen](https://bildung-mv.de/export/sites/bildungsserver/.galleries/dokumente/pruefungen/1_Hinweise_Hoerverstehen_Abitur_Englisch.pdf),
  [Bavaria, example tasks gA](https://www.isb.bayern.de/fileadmin/user_upload/Gymnasium/IlluPA/E/IPA_Englisch_Beispielaufgaben_Hoerverstehen_gA.pdf),
  [NRW, example tasks LK](https://www.standardsicherung.schulministerium.nrw.de/cms/upload/abitur-gost/weitereDokumente/Beispielaufgaben/HV_Englisch/Abituraufgabenbeispiel_HV_Englisch_LK_Aufgaben.pdf),
  [IQB pool 2025](https://www.iqb.hu-berlin.de/media/exercise_files/Abituraufgaben_Englisch/2025EHoerverstehenerhoeht1_Aufgabe.pdf),
  [Saxony-Anhalt 2026](https://www.bildung-lsa.de/files/7b813937649657c8710d2f97f06bb735/2026_Eng_gAN_Aufgaben_HV_V.pdf)
- THPT English: [thuvienphapluat: how many questions](https://thuvienphapluat.vn/hoi-dap-phap-luat/de-tieng-anh-thi-tot-nghiep-thpt-2026-bao-nhieu-cau-138084823.html),
  [Lao Động: 2026 English exam](https://news.laodong.vn/giao-duc/de-thi-tieng-anh-tot-nghiep-thpt-2026-nhieu-cau-hoi-hoc-thuat-pho-diem-du-kien-55-6-1717887.ldo)
- Audio formats: [MDN audio codec guide](https://developer.mozilla.org/docs/Web/Media/Guides/Formats/Audio_codecs),
  [caniuse Opus](https://www.caniuse.com/opus),
  [WebKit bug 245428](https://bugs.webkit.org/show_bug.cgi?id=245428),
  [Apple forum: Opus in MP4](https://developer.apple.com/forums/thread/722399)
