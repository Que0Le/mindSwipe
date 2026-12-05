# Rework public: discovery, training and crafting for free users

Discussion paper, 2026-12-04, branch `rework-public`. Nothing is built yet; this
is the thinking to decide on. Written after Phase 3 (the classroom), so it leans
on what that phase taught us.

**The short version**

1. **One content model.** Today a free user swipes `post` cards (Phase 1/2: one
   question, single choice, key in the browser) while the classroom runs on
   `question` / `question_set` (parts, number / text / choice, keys in the
   database, tags, subjects, packs, swipe and pages). A question *is* a post;
   we should keep the classroom model and make it public, not grow the old one.
2. **Discovery is "search → taste → commit".** A free user types a tag, sees a
   handful of *sets* with honest signals (size, how many finished it, how hard,
   fresh or stale), swipes three questions *inside the search result* before
   committing, and starts. Everything he touches lands on a shelf that resumes
   where he stopped.
3. **Crafting is fun when the trap is the game.** A creator marks one wrong
   answer as the **trap** and says why it tempts. Learners who pick it get a
   gentle "you fell for it" and the creator collects **Fell-for-it points**,
   but only for *fair* traps: ones that catch people who miss the idea, not
   people who know it (the discrimination index from test theory). That one
   rule rewards good questions and punishes ambiguous ones by itself.
4. **For the demo with your friend** (section 9): a public *Explore* with tag
   search and set cards, swipe through a set, "continue where you stopped",
   and trap statistics on the answer card. About 2–3 days on top of what
   exists, without touching the classroom.

---

## 1. What we have, and what Phase 3 taught us

### Two stacks side by side

| | Public feed (Phase 1/2) | Classroom (Phase 3) |
| --- | --- | --- |
| Unit | `post`: prompt, choices, `answer.correct`, detail | `question` with parts a, b, c; per part number / text / choice |
| Keys | sent to the browser (`post.answer`) | in the database; graded by `submit_answers()` |
| Collections | `playlist` / `playlist_item` (curated, per tenant) | `question_set` (owner, folder, tags, subject), packs = templates, clones that get fixes offered |
| Playing | `Feed`: snap scroll, open-ended keyset paging, one card per screen | `TaskPlayer`: swipe *or* pages, drafts survive a reload, Check per question |
| Progress | `attempt` rows, `my_review` (spaced repetition: correct days → interval), likes, saves (browser only) | `task_answer` (first answer counts), results, follow-up |
| Authoring | Card Studio: draft → *pending* → staff approves | form editor with live student view, LaTeX import, Edit tips |
| Social | `reaction` (like / dislike), moderated comments | none (on purpose: the classroom is private) |
| Discovery | topics (`topic_count`), playlists, "random from my topics" | Exercise lists: shelves, subject switch, tags, sort |

The public side is the older, thinner one. The classroom side already has most
of what a serious free learner needs: sets with tags and subjects, a swipe
player with view modes, server-side grading, templates you copy and that get
fixes offered, sorting, archiving, per-device choices.

### What Phase 3 taught us (and should carry over)

- **One question model, many presentations.** We built a second player, lost
  the swipe, and had to put it back as a *mode*. The rule since then: a
  question is a post; swipe / pages / later one long page are view modes over
  the same questions.
- **Keys belong on the server** once anything counts (grades then, points
  now). Fell-for-it points are worthless if the browser can see the key and
  fake answers.
- **Structure people name themselves.** Subjects, folders and tags as free
  words worked; we never had to model a school system. Same for the public:
  tags, not a taxonomy.
- **Hide what gives the answer away.** On the class page we learned that a
  list of answers given *is* the solution. Public statistics must follow the
  same rule: show "43 % fell for B" only *after* the learner answered.
- **Lists pile up; archive by time.** The student home filled with old lists;
  automatic archiving two weeks after the due date plus a manual ⋮ fixed it.
  A free learner's shelf has the same problem without due dates.
- **Demo data must exercise the feature.** Sorting "didn't work" twice because
  the data made every order identical. The public demo needs varied sets
  (sizes, ages, popularity, difficulty), or discovery looks broken.
- **The feed got emptied without anyone noticing.** School 1 deleted the
  question bank and *Start swiping* went blank. Public content needs its own
  seed that survives the classroom demo.

---

## 2. What the market shows

| Platform | Model | Activity (as reported) | What we take |
| --- | --- | --- | --- |
| Quizlet | user-made flashcard sets, search, study modes | ~60 M monthly learners; 500 M – 900 M+ sets claimed ([1], [2]) | Scale comes from *user-made public sets*. But search drowns in near-duplicates ([12]), and moving Learn / Test behind a paywall cost a lot of goodwill (Trustpilot ~1.4/5) ([9]). |
| Knowt | free Quizlet-style modes + AI notes | 5 M+ users claimed, grew through Quizlet's paywall; 700 k during AP season 2025 ([3]) | "The free modes stay free" is a growth strategy on its own. |
| Anki / AnkiWeb | shared decks, spaced repetition (FSRS) | dominant among medical students (AnKing deck); popularity shown by ratings, not plays ([4]) | A few excellent, maintained decks beat millions of mediocre ones. Freshness matters ("updated in the last 12 months") ([4]). FSRS: fewer reviews for the same retention ([13]). |
| Kahoot | teacher-hosted live quizzes | 24 M active users (2023), 10 M+ educators (2026) ([5]) | Live, social, teacher-driven; not our free-user case. |
| Wayground (ex-Quizizz), Gimkit, Blooket | classroom game quizzes | Wayground: "90 % of US schools" (self-reported, 2025) ([10]) | Game mechanics around quizzes sell to teachers; the classroom side is crowded. |
| Trivia Crack — Question Factory | players submit, rate, translate questions | ~1 in 200 submissions reach the game; reported questions are removed; quality complaints remain ([6]) | Community review works at scale *if* the filter is harsh. Rating alone lets bad questions through. |
| Sporcle | user-made quizzes, badges, top creators | 2.17 M quizzes created, only 76 k published; 6.7 B plays ([7]) | Most created content never gets published; a curated "published" bar and a creator score (Quizmaster) keep it playable. |
| Duolingo | streaks, leagues, energy | 50 M+ DAU, ~43 M with a 7-day+ streak, ~15 M with 365-day+ (end 2025) ([8]) | Streaks retain, at a scale nobody else reaches. Pacing mechanics (energy) raised DAU and time spent. |
| ScrollEd | AI turns textbooks into a vertical feed | launched at TechCrunch Disrupt 2026; claims unverified ([11]) | The "TikTok for learning" pitch is getting crowded and mostly AI-generated. Our edge would be *people-made* questions and the trap game, not generated feeds. |

Three lessons stand out:

1. **Public user-made content is the engine (Quizlet, Sporcle), and its
   weakness is quality and duplicates.** Whoever ranks well wins.
2. **Free must stay genuinely useful.** Quizlet's paywall is the reason
   Knowt exists.
3. **Creator motivation needs visible impact** (Sporcle's creator score,
   Trivia Crack's "your question is in the game"), plus a harsh quality bar.

---

## 3. The free learner's journey

Persona: *Lena, 17, has a chemistry test on Friday, opens mindSwipe on the bus,
types "Ionenbindung".*

### 3.1 Search → taste → commit

**Search** (one box, on top of *Explore*):

- Matches tags, subjects, set titles and question text (Postgres full-text +
  `pg_trgm` for typos: "Ionenbindng" still finds it).
- Suggests tags while typing, with counts ("Ionenbindung · 14 sets").
- Results are **sets**, not single questions: a set is something you can finish,
  stop and resume. Single questions appear as "questions in sets you have".

**A set card** shows what helps decide, nothing more:

```
Ionenbindung – Basics                         ★ 4.6 (31)
12 questions · Chemie · Klasse 9 · updated 3 weeks ago
by Frau Weber · 1,240 finished · usually 7 min
Hardest trap: "Ein Chlorid-Ion hat ein Elektron weniger" (38 % fell for it)
[ Try 3 ]  [ Start ]  [ + Shelf ]
```

**Taste**: *Try 3* opens a mini swipe of three questions *right in the
results* (no account, nothing saved unless she continues). This replaces
reading descriptions, which nobody does, and it is the one thing a feed app
can do that a list-of-sets site can't.

**Ranking** (the part Quizlet gets wrong):

- Score = quality × relevance × freshness, with quality from behaviour, not
  likes: completion rate (started → finished), a Bayesian-averaged rating
  (31 ratings at 4.6 beats 2 ratings at 5.0), reports, and the question
  quality signal from section 5.
- **Duplicates fold together**: sets with mostly the same questions (fingerprint
  of normalised question texts) show as one card, "+3 similar sets". Copies
  (clones) link to their original and never outrank it unless they add
  something.
- **Freshness decays slowly**; a maintained set (fixes accepted, questions
  reported → fixed) gets a "maintained" mark, as Anki users look for ([4]).

### 3.2 Training

- The **swipe player** we already have, in *practice* mode: no due dates, no
  "first answer counts" (that's for tasks); answers still graded in the
  database so statistics and points stay honest.
- **Sessions of ~10 questions** with a natural stop ("10 done · 2 traps
  dodged · next 10?"). Short sessions match the bus ride and make stopping a
  feature, not a failure.
- After each answer: verdict, solution, and *then* the public statistic
  ("62 % got it · 31 % fell for B"). Never before answering (Phase 3 lesson).
- **Mistakes come back**: wrong questions join a personal review queue
  (spaced repetition; `my_review` already does a simple version for posts,
  FSRS later ([13])).

### 3.3 Stop and resume

- **Every set remembers where she was**: position, which questions she got
  right, which wrong. Stored per user and set, not per device.
- Home opens with **Continue** first: the 1–3 sets she touched last, each with
  a progress bar and "7 of 12". One tap resumes on the next unanswered
  question.
- **Review due** as a second row: "8 questions to repeat" across all sets.
- **Anonymous until it matters**: a free visitor already gets an anonymous
  account, so progress works from the first swipe. After the third session (or
  when she adds a set to her shelf) we offer to keep it with an email or Google
  sign-in (Supabase links the identity; the history stays). No sign-up wall
  before value.
- A **streak** is the cheapest retention tool there is ([8]), but keep it kind:
  one review counts, a weekly "freeze" is built in.

### 3.4 A growing shelf

The same problem as the student's lists in Phase 3, without due dates.

- **Shelf sections**: *Continue* (in progress), *Saved* (not started),
  *Mastered* (all answered right twice, spaced), *Archived*.
- **Automatic archiving**: mastered sets after a month, untouched sets after
  60 days; ⋮ → *Archive* / *Restore* by hand. Exactly the Phase 3 pattern.
- **Filter and sort** with what we built: subject switch, tags, *Sort by*
  (recent, progress, due reviews, title).
- **Her own sets**: "Make a set from my mistakes" (one tap from the review
  queue), or copy a set to change it. Copies get fixes offered, never forced
  (the template pattern).

---

## 4. Crafting: why would anyone write questions?

What doesn't work: points for *writing* (spam), stars alone (inflation), or
nothing (Quizlet's creators get nothing but their own study set).

What we can offer instead: **the joy of the trap**. Everybody who writes good
multiple-choice questions knows the pleasure of a distractor that catches
exactly the people who didn't understand. Make that the game.

### 4.1 The trap

- In the editor, any wrong choice (or a typical wrong typed answer, since we
  have text and number answers) can be marked **🪤 Trap**, with one line
  "why it's tempting". The editor already has a live student view; it would
  show the trap note after answering.
- A learner who picks it sees "🪤 You fell for it" plus the creator's note.
  This is *better feedback than "wrong"*: it names the misconception.
- **Typed answers** can have traps too: "0,5" for a question whose answer is
  "5" is a classic; the creator lists them like accepted answers.

### 4.2 Fell-for-it points, but only for fair traps

Test theory gives us exactly the right measure. A distractor is *good* when
learners who are weak on the topic pick it and strong ones don't; it is
*bad* when even strong learners pick it (ambiguous question, wrong key) or
nobody does ([14], [15]). Studies find over 30 % of classroom items
discriminate poorly ([15]), so the filter matters.

- For each trap, compare who fell for it with how those learners do on the
  rest of the set (we have every answer): the **discrimination** of the trap.
- **Points = learners who fell for it × fairness.** A fair trap (low scorers
  fall, high scorers don't) earns full points; an unfair one (high scorers
  fall too) earns nothing and the question gets flagged "Maybe ambiguous? 40 %
  of strong learners picked B". That flag goes to the creator *and* lowers the
  set's ranking until fixed.
- Only **first attempts** of **distinct learners** count; the creator's own
  and their copies' answers don't; a learner counts once per question.
- Statistics appear from ~20 answers on; below that, nothing (too noisy, and
  easier to game).

### 4.3 Public statistics

Per question (shown to learners after answering, to creators always):
right %, the most-picked trap, average time, "fair" mark.

Per creator, on a profile:

```
Frau Weber · creator since Nov 2026
1,240 learners · 9,870 answers · 4 sets
🪤 312 fell for her traps this week · fairness 0.41 (good)
Best trap: "Ein Chlorid-Ion hat ein Elektron weniger" — 38 % fell for it
```

Plus small, earned **badges** (sparingly; Sporcle shows how quickly they
multiply ([7])): *Trapper* (100 fair catches), *Fair play* (all traps fair),
*Maintainer* (fixed 10 reported questions).

### 4.4 Making it rewarding beyond points

- **Impact notifications**: "Your trap in *Ohmsches Gesetz* caught 37 people
  this week, 2 reported it as unclear." Impact is what Sporcle's and Trivia
  Crack's creators chase ([6], [7]).
- **Remix with credit**: copying a set keeps "based on X by Y"; points from
  copied questions go to the original author.
- **Challenge a friend**: share one question as a link (`/swipe?c=…` deep
  links already exist); the friend answers, sees whether they fell for it, and
  the creator gets the point. That is the viral loop, and it suits a demo.
- **Trap of the week** on *Explore*: the fairest, most effective trap.
- **Fix loop**: "I think this is wrong" → creator notified; fixing it within
  a week keeps the "maintained" mark.

### 4.5 Quality gate for public sets

We have staff moderation (draft → *pending* → approved) for posts. For a
public free tier that doesn't scale, and Trivia Crack shows that rating alone
lets bad questions through ([6]).

Proposal, in steps:

1. **Private by default**: a new set is the creator's (as in the classroom).
2. **Unlisted**: shareable by link, not in search.
3. **Public**: in search after a light check (enough questions, every key
   complete, no reports) and the first ~20 learners' data. Sets with unfair
   traps or many reports drop out of search automatically until fixed.
4. Staff or trusted creators can still curate shelves ("Featured").

---

## 5. Architecture: break and rebuild, in steps

### 5.1 Choose one model

| Option | What | Verdict |
| --- | --- | --- |
| A | Grow `post` / `playlist` (add parts, types, server keys, tags…) | We'd rebuild Phase 3 inside the old model. No. |
| **B** | **Make `question` / `question_set` the public model; retire `post`** | Recommended: everything a free learner needs exists or is close. |
| C | Keep both, bridge with views | Two models forever; every feature twice. No. |

**Option B in practice:**

- `question_set.visibility`: `private` (default) · `unlisted` · `public`, plus
  `published_at`. Public sets live in their creator's tenant (school) or in the
  public tenant for free users; RLS gets a "public sets are readable by
  anyone" rule, keys stay unreadable.
- **Practice answers**: a new `practice_answer` (user, question part, response,
  correct, picked trap, first?, created_at), graded by an RPC like
  `submit_answers()` but without dates or "first answer only". Statistics and
  points read from it.
- **Progress**: `set_progress` (user, set, position, last_at, state:
  in progress / mastered / archived, own choice as in `task_student_state`).
- **Traps**: part key gains `traps: [{choice | value, note}]`. The editor gets
  a 🪤 toggle next to *Correct*.
- **Search**: a `tsvector` over title, tags, subject, question texts; `pg_trgm`
  for typos; a `set_stats` materialised view (finished, completion rate, rating,
  fairness, reports) refreshed every few minutes.
- **Migration of the 1,000 old cards** (`questions_gymnasium.json`): convert to
  `question` rows (one part, choice type, key moved to the server), grouped
  into public sets by topic. The old feed then reads sets; `post` stays until
  nothing uses it, then goes.
- **The feed** (*Start swiping*): becomes "practice from my shelf and my
  review queue", then "discover" (public sets for my tags). One player, the
  swipe mode we have.

### 5.2 What breaks

- Card Studio, playlist curation and the Phase 2 dashboards read `post`;
  they'd move to the set editor (which is better anyway) or retire.
- The anonymous-visitor flags (tenant 1) stay; anonymous users get progress
  now, and a "keep your progress" upgrade later.
- Comments (moderated, per post) would move to questions, or wait.

None of this touches the classroom: tasks keep copying sets as they do.

---

## 6. Suggested order

1. **Demo slice** (section 9), on this branch.
2. **Unify**: public visibility on sets, practice answers, set progress,
   convert the question bank; *Start swiping* plays sets. (~1 week)
3. **Traps**: editor toggle, "you fell for it", per-question stats after
   answering. (~3 days)
4. **Discovery**: full-text search, set stats, ranking, duplicate folding,
   *Try 3*. (~1 week)
5. **Shelf**: continue, saved, mastered, archive, review queue. (~4 days)
6. **Creators**: fairness, points, profile, impact notifications, challenge
   links. (~1 week)
7. **Quality gate**: unlisted / public, reports, auto-delisting. (~4 days)
8. Later: FSRS, leagues, account upgrade, translations.

The estimates are rough and assume the current pace; steps 3–6 can be reordered
after the friend's reaction.

---

## 7. Risks and open questions

- **Cold start.** Discovery is only as good as the content. Who writes the
  first 200 good public sets? (Our question bank converted, School 1's lists
  made public, AI drafts reviewed by us?)
- **Gaming the points.** Distinct learners, first attempts and the fairness
  rule cover most of it; sock-puppet accounts need rate limits and maybe a
  verified-account requirement for points.
- **Privacy.** Public statistics are aggregates only (≥ 20 learners); no
  names, ever. Creator profiles are opt-in. Students from a school tenant must
  never appear in public statistics by name, and their classroom answers stay
  out of public numbers.
- **Copyright.** Teachers copy from textbooks ("Aus dem Buch angepasst"). Fine
  for a class, not for a public set. The publish step needs a "this is my own
  work" checkbox at least.
- **Tone of "you fell for it".** It must feel playful, not mocking; test with
  real teenagers.
- **The pilot scope** says the app is an assistant for teachers' programmes.
  The public side is a second product; decide whether it's a demo detour or a
  direction.

**Questions for you**

1. Option B (retire `post`, make sets public) — agreed, or do you want the old
   feed kept as it is for now?
2. Who may publish publicly at first: anyone, or only accounts we invite?
3. Should a teacher's set be publishable from the classroom with one switch
   (the strongest source of good content), or keep the two worlds apart?
4. Language: German content first (School 1 is German), English UI?

---

## 8. What I would *not* do

- **No AI-generated public feed.** ScrollEd and others are going there ([11]);
  people-made questions with traps are our difference.
- **No paywall on study modes.** It's what made Knowt ([3], [9]).
- **No likes as the ranking signal.** Completion and fairness say more and are
  harder to fake.
- **No global leaderboards early.** They reward volume and burn out casual
  creators; per-set and per-week numbers are kinder.

---

## 9. The demo for your friend (2–3 days, this branch)

Goal: show *search a tag → try → swipe a set → stop → resume → see the trap
statistics*, on a phone.

1. **Public content**: make School 1's 40 lists public sets (they're German,
   varied, with tags and subjects) plus convert ~100 cards of the question bank
   into sets. A seed script, like `school1.mjs`.
2. **Explore page**: search box with tag suggestions, set cards (questions,
   subject, tags, learners, hardest question), *Start*. No ranking work yet:
   sort by learners.
3. **Practice in swipe mode**: reuse `TaskPlayer`'s swipe mode on a set
   (practice RPC, no dates), sessions of 10.
4. **Continue row** on the home screen (set progress).
5. **After answering**: "62 % got it · 31 % fell for B", from simulated
   learners in the seed, so the numbers look alive.
6. One **trap** per set in the seed, with the "🪤 You fell for it" line, to
   show the idea even before the editor supports it.

Out of the demo: points, profiles, quality gate, account upgrade.

---

## Sources

1. [Quizlet statistics and facts (expandedramblings)](https://expandedramblings.com/index.php/quizlet-statistics-and-facts/); [How Quizlet works (businessmodelcanvastemplate)](https://businessmodelcanvastemplate.com/blogs/how-it-works/quizlet-how-it-works); [Quizlet features that drive 60M users (DEV)](https://dev.to/john_dusty_6e163a86b84/quizlet-app-features-that-drive-60m-users-and-what-founders-can-learn-3ohe)
2. [Quizlet on Semrush](https://cw.semrush.com/website/quizlet.com/overview); [Quizlet app on Similarweb](https://www.similarweb.com/app/google/com.quizlet.quizletandroid)
3. [Knowt growth report (163.com)](https://c.m.163.com/news/a/L59FTMV405386T63.html); [Knowt vs Quizlet (studyguides.com)](https://studyguides.com/articles/knowt-vs-quizlet-which-study-app-is-better); [Knowt review (Headway)](https://makeheadway.com/blog/knowt-review/); [Knowt on Trustpilot](https://at.trustpilot.com/review/knowt.io)
4. [What is Anki (AMA)](https://www.ama-assn.org/medical-students/succeed-medical-school/what-anki); [Anki decks guide (studycardsai)](https://studycardsai.com/blog/anki-decks-guide); [Best Anki decks for UKMLA (iatrox)](https://www.iatrox.com/blog/best-anki-decks-uk-medical-students-ukmla)
5. [Kahoot statistics (expandedramblings)](https://expandedramblings.com/index.php/kahoot-statistics-facts/); [Kahoot blog, 10 M educators (2026)](https://kahoot.com/blog/2026/08/20/1000万人の教育関係者が、現在kahootを利用しています/); [TechCrunch on Kahoot](https://techcrunch.com/?p=1588116)
6. [Trivia Crack Question Factory (help)](https://triviacrack.help.etermax.com/hc/en-us/articles/360024628014-Question-Factory); [User-generated content key to Trivia Crack (pocketgamer.biz)](https://www.pocketgamer.biz/interview/77477/user-generated-content-key-trivia-crack/); [Growing pains with user-submitted questions (Windows Central)](https://windowscentral.com/trivia-crack-hit-growing-pains-thanks-flood-user-submitted-questions)
7. [Sporcle stats](https://www.sporcle.com/stats/); [Sporcle (Wikipedia)](https://en.wikipedia.org/wiki/Sporcle)
8. [Duolingo 10-K FY2025 (SEC)](https://www.sec.gov/Archives/edgar/data/1562088/000162828026012494/duol-20251231.htm); [Duolingo Q4 and FY2025 results](https://investors.duolingo.com/news-releases/news-release-details/duolingo-reports-fourth-quarter-and-full-year-2025-results); [3 takeaways from Duolingo's 2025 (Motley Fool)](https://www.fool.com/investing/2026/02/16/3-key-takeaways-from-duolingos-2025/?.tsrc=rss)
9. [Quizlet on Trustpilot](https://ca.trustpilot.com/review/www.quizlet.com?page=4); [Changes to Quizlet cause frustration (bmgator)](https://bmgator.org/33901/news/changes-to-quizlet-cause-frustration-among-students/); [Quizlet's paywall (pawebpage)](https://pawebpage.com/3269/opinions/quizlets-paywall-proves-that-students-are-its-last-priority); [Quizlet v10.36 paywall report (mwm.ai, unverified)](https://mwm.ai/articles/quizlet-v10-36-moves-core-study-features-behind-paywall-triggering-ratings-drop-in-may-2026)
10. [Quizizz rebrands as Wayground (THE Journal)](https://thejournal.com/Articles/2025/06/24/Quizizz-Rebrands-as-Wayground-Announces-New-AI-Features.aspx); [Wayground help: what's changing](https://help.wayground.com/support/solutions/articles/158000403867-quizizz-is-now-wayground-what-s-changing-and-what-s-not)
11. [ScrollEd turns textbooks into TikTok feeds (Tubefilter)](https://www.tubefilter.com/2026/09/21/scrolled-turns-textbooks-into-tiktok-feeds-new-app/amp/); [ScrollEd (brandsynario)](https://www.brandsynario.com/technology/scrolled-learning-app/)
12. [Quizlet help: searching sets](https://help.quizlet.com/hc/articles/360029772872); [Quizlet interface design case study](https://hslloyd.github.io/projects/1_project)
13. [What spaced repetition algorithm does Anki use? (Anki FAQ)](https://faqs.ankiweb.net/what-spaced-repetition-algorithm); [Anki (Wikipedia)](https://en.wikipedia.org/wiki/Anki_(software)); [FSRS optimal retention (wiki)](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention)
14. [Item analysis (KU Special Connections)](https://specialconnections.ku.edu/assessment/quality_test_construction/teacher_tools/item_analysis); [Distractor efficiency (BMC Medical Education)](https://link.springer.com/article/10.1186/1472-6920-9-40)
15. [Item quality in classroom tests (ERIC)](https://files.eric.ed.gov/fulltext/EJ985723.pdf); [Functioning distractors (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5965524)

Activity numbers are as reported by the companies or third parties and often
unverified; treat them as orders of magnitude.
