# Demo lists: what a card can hold

`seed.mjs` adds two lists to School 1 and leaves everything else alone:

| List | Owner | What it shows | Where |
|---|---|---|---|
| Demo: Was eine Karte kann | Frau Weber (Mathe) | number answers with tolerance and fractions, one and several choices, text answers, maths over several lines, systems, tables of values, chemistry (mhchem), units, Java code with line numbers, a picture in the text, pictures as choices, audio, reveal cards | public (Explore); reveal cards can't be handed out |
| Listening and pictures | Mr. Clarke (Englisch) | five recordings (dialogue, weather, voice message, minimal pair, dictation), a clock and a picture; transcripts in the last part's solution | handed out to 9A as homework, due in a week |

```sh
# dev box (passwords demo1234)
node supabase/seed/demo/seed.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres'

# VPS: the same, with the API and the teachers' passwords from ~/mindswipe-passwords.txt
SUPABASE_URL=https://api.… SUPABASE_KEY=sb_publishable_… WEBER_PASSWORD=… CLARKE_PASSWORD=… \
  node supabase/seed/demo/seed.mjs | ssh <vps> 'docker exec -i supabase-db psql -U postgres -d postgres'
```

It works through the API as the two teachers, like the app: `add_media()` and a
storage upload per file, `save_set()`, `create_task()`. Running it again
updates the lists in place, reuses the uploaded files (found by their
`source`), and doesn't hand the English list out twice. The one thing the app
can't do (make a list public) is the SQL line it writes to stdout.

## Media (`media/`)

Made offline with `tools/` and saved here, so the seed doesn't need the tools:

- **Speech**: Windows' own English voices (OneCore: George, Susan and Hazel,
  en-GB), from the SSML in `tools/ssml/`:
  `powershell -File tools/tts.ps1 -Dir tools/ssml`, then
  `node tools/mp3.mjs tools/ssml/*.wav` (mono MP3, 64 kbit/s; lengths go into
  `media/durations.json`). Needs `npm i @breezystack/lamejs`.
- **Pictures**: SVG drawn in `tools/pics.mjs` and saved as PNG with headless
  Edge (`npm i playwright-core`).

These voices sound synthetic but are clear enough for a demo. For natural voices,
use an offline neural engine such as Piper (MIT, voices on Hugging Face, many
CC-BY), or record a person.
