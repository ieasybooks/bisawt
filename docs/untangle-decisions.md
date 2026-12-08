# Untangling Bisawt

One round of the `untangle-codebase` skill, from `feat/v1` at `6cffcd1`, with
both additions: Comments and Tests. The app has no real screens and no native
players yet, so the structure is judged against what the plan says is coming:
Swift and Kotlin players that run `packages/player/src/cases.json` and read the
catalog, the screens that light the ayah the player reports, and the car.

## Baseline and invariants

- `bun run check`: typecheck and 61 tests pass. `bun install --frozen-lockfile`
  and the web export pass.
- The catalog builder, run on the three built reciters from the downloaded
  files, writes `packages/catalog/catalog.json` byte for byte as committed.
  It must still do so after the round.
- The pinned font and `catalog.json` are not edited by hand.

## The problems

### Hidden links

- `packages/player/src/index.ts:7-56` has its own timing model: `Starts`, where
  index 0 is what comes before ayah 1, with its own `ayahAt` and `startOf`.
  `packages/catalog/src/index.ts:12-24,62-75` has `SurahAudio`, where `ayat[0]`
  is ayah 1 and `basmala` is apart, with another `ayahAt`. One idea, two copies.
- `packages/player/src/index.ts:16`: the player's ayah is 0 for everything
  before ayah 1, so it can't say when the basmala is recited. The ayat page
  lights the basmala from the player's "ayah changed" events (plan), and only the
  catalog's `ayahAt` tells the basmala from an isti'adha before it.
- `packages/player/src/cases.json:3-4` gives timings in the player's own shape,
  so Swift and Kotlin would need a second decoder and a second `ayahAt` beside
  the catalog's.
- `packages/player/src/index.ts:5` `SURAHS = 114` copies the catalog's
  `SURAHS.length`, under the same name with another type.
- `packages/player/src/web.ts:82-84` opens the first surah, paused at its place,
  outside the rules: every native player has to copy it, `cases.json` can't
  check it, and it leaves `state.playing` as saved, so a state saved while
  playing opens with the ring saying "playing" over silent audio.
- `packages/player/src/web.ts:7,22` takes a surah's timings from
  `source.timings` and its file from `source.track(state).url`. Timings only fit
  the exact file they were measured on, and nothing ties the two. `load` builds
  a state just to ask for the URL.
- `packages/player/src/web.ts:59` updates the lock screen only when the title
  changes. Switching reciter keeps the surah, so the old reciter stays on the
  lock screen.
- `scripts/catalog/build.ts:140` (`m.surah !== 1 && m.surah !== AT_TAWBAH`) and
  `scripts/catalog/timings.ts:4-5,25` each name the surahs without a basmala of
  their own. The ayat page will need the same fact.
- `scripts/catalog/reciters.ts:8-13` repeats the catalog's rules for a reciter's
  `id`, `name` and `style` (`packages/catalog/src/index.ts:27-32`).
- `scripts/catalog/build.ts:247`: `catalogJson` writes only `id`, `name` and
  `style` before each reciter's surahs, so a field added to the catalog is
  dropped from `catalog.json` without a word. `build.ts:167` copies the same
  three fields by hand.
- `scripts/catalog/build.ts:80` and `scripts/catalog/survey.ts:84-85` each check
  that the timings end within the file, each with its own `+ 1000`.
  `docs/catalog.md` lists it among `normaliseTimings`' problems.
- `scripts/catalog/build.ts:70,109` each spell a cached file's path: the
  download writes where measuring reads, and nothing says so. `surahNumber`
  sits in `reciters.ts`, which is about the list.
- `scripts/catalog/download.ts:4,12-26` and `scripts/catalog/mp3quran.ts:23,28-42`
  each have a retry loop and a `wait`.
- `apps/app/src/app/dev/ayat.tsx:101` has to register the font file under
  `FAMILY` from `apps/app/src/ayat/skia.ts:13`, or `skiaText` draws in another
  font. The ayat page and the dial would have to know the same.
- `apps/app/src/app/dev/ayat.tsx:21,23` and `packages/justify/src/justify.test.ts:7-9`
  each put `" " + ayahEnd(n)` after an ayah's text, a convention `breakLines`
  (`packages/justify/src/lines.ts:18`) relies on to keep the mark with the last
  word.
- `apps/app/src/app/dev/ayat.tsx:35-43` repeats `layoutAyah`'s rule (every line
  justified but the last) to time each line.
- `scripts/catalog/build.ts:93` smooths the levels before `pauseDepth` and
  `findPauses`, which expect it without saying so.
- `scripts/catalog/build.ts:103-107` and `scripts/catalog/survey.ts:55,69-71`
  each look up a recording and check that it is timed Hafs.

### Needless links

- `packages/player/src/index.ts:62`: `open`'s default ayah reads the kept place,
  and two callers pass 0 to skip it.
- `packages/player/src/web.ts:11` types an event as `Parameters<typeof step>[1]`
  instead of `Event`.

### Surplus

- `scripts/catalog/mp3quran.ts:18,50-55,74`: `Style`, `styleOf` and
  `Moshaf.style`. Nothing reads them; a reciter's style is ours to choose.
- `scripts/catalog/reciters.ts:18`: `loadReciters`' `file` parameter. No caller
  passes one.
- `vitest.config.ts:7`: `passWithNoTests`, from before there were tests.
- Exports nothing else uses: `MIN_PAUSE_MS` and `belowVoice` in `pauses.ts`,
  `MIN_KBPS` and `MIN_SAMPLE_RATE` in `mp3.ts`, `shape` in `harfbuzz.ts`; `split`
  and `frameHeader` only for their own tests.

### Special cases

- `packages/player/src/index.ts:48`: ayah 1 and anything before it start at 0,
  so the basmala plays with ayah 1. A rule of the plan; kept.
- `packages/player/src/index.ts:88`: `Math.max(ayah, 0)`, stepping back below
  ayah 1 lands on the surah's start. Kept, as "before ayah 1 is the start".
- `packages/player/src/index.ts:83,85,89,120`: the ends of Al-Fatihah and
  An-Nas. Rules; kept.
- `packages/player/src/web.ts:16,35,68`: `ownPause`, because the element pauses
  itself at a file's end and while a new file loads. The browser's; kept.
- `packages/player/src/web.ts:41`: a refused `play()` reads as an interruption.
  The browser's; kept.
- `packages/player/src/web.ts:59`: the title-only check above. Goes.
- `packages/catalog/src/index.ts:59`: `parseCatalog` drops a broken reciter
  rather than throwing. Required: a refreshed catalog mustn't stop the app.
- `scripts/catalog/timings.ts:25`: renumbering in Al-Fatihah and At-Tawbah.
  mp3quran's; kept, named by the basmala.
- `scripts/catalog/timings.ts:32`: the last ayah's own message, so the survey
  counts it across surahs. Kept.
- `scripts/catalog/build.ts:141,145`: `usual ?? 0`, then `usual ?`. Kept; see
  below.
- `scripts/catalog/build.ts:80`, `survey.ts:85`: `+ 1000`, twice. Goes into one.
- `scripts/catalog/download.ts:12-26`, `mp3quran.ts:28-42`: retries, twice. One.
- `scripts/catalog/mp3quran.ts:34`: PHP warnings before the JSON. mp3quran's;
  kept.
- `scripts/catalog/survey.ts:35`: a second request past a long ID3 tag. Kept.
- `scripts/catalog/pauses.ts:104`: all files when none is long. Kept.
- `apps/app/src/ayat/skia.ts:56`: a 0.01 px space, as Skia takes no 0. Kept.
- `vitest.config.ts:7`: `passWithNoTests`. Goes.

### Comments

- Restating the code: `packages/player/src/index.ts:61`,
  `scripts/catalog/build.ts:56,269`, `scripts/catalog/download.ts:30`,
  `scripts/catalog/pauses.ts:56,94`.

### Tests

- `packages/player/src/cases.test.ts:19-20` matches the expected state loosely,
  then `places` exactly, by hand. Native runners have to know that `places` is
  the exception.
- `packages/player/src/cases.json:56,62`: "previous on Al-Fatiha and next on
  An-Nas do nothing" runs only previous; "next and previous keep a paused player
  paused" runs only next.
- `packages/player/src/web.test.ts:85-86` waits exactly two promise steps for the
  refused `play()`: it counts the implementation's steps.
- `scripts/catalog/mp3.test.ts:11` builds its frames with `frameHeader`'s own
  lengths, so a wrong length would build wrong frames that read back fine;
  `mp3.test.ts:33-38` tests `frameHeader` on its own to make up for it.
- `scripts/catalog/pauses.test.ts:18-22` tests Otsu's `split`, an internal step
  of `pauseDepth`, which the next test checks through its result.

## The fixes

- **The player runs on the catalog's timing model.** The catalog exports
  `Timing` (`basmala` and `ayat` from `SurahAudio`) and `ayahAt` on it; the
  player keeps only `startOf`, its rule for where playing an ayah begins. The
  player's ayah is what `ayahAt` says: an ayah, 0 for the basmala, or `null`
  before it. A place is an ayah from 1; before ayah 1 a surah keeps none, as when
  it is finished, so resuming is unchanged. `cases.json` gives each surah's
  timing in the catalog's shape, with two new cases for the isti'adha and the
  basmala. `open` takes its ayah from its callers.
  - The two timing models and their `ayahAt`s.
  - The player's ayah can't tell the basmala.
  - `cases.json`'s own timing shape.
  - `open`'s default and the callers that pass 0.
- **The player counts surahs from the catalog.**
  - `SURAHS = 114`.
- **Launching is one of the rules.** A `launch` event opens the last surah,
  paused, at its ayah, with a case in `cases.json`; the web player sends it.
  Fixes a saved playing state opening as "playing".
  - The web player's own first load.
- **The web player takes a surah's recording whole.** `Source.recording` gives
  the URL and the timing together; `track` gives only what the lock screen
  shows.
  - Timings and URL from two functions.
  - `Parameters<typeof step>[1]`.
- **The lock screen changes when anything on it does.** Fixes the old reciter
  staying after a switch.
  - The title-only check.
- **The catalog says which surahs have a basmala of their own** (`hasBasmala`).
  - The surah numbers in `build.ts` and `timings.ts`.
- **A reciter's own fields are defined once**, in the catalog (`ReciterInfo`);
  the list adds `read`, the catalog adds `surahs`, and the builder spreads
  rather than lists them.
  - `reciters.ts`' copy of the rules.
  - `catalogJson` and `build.ts:167` listing the fields.
- **`normaliseTimings` checks that the timings end within the file**, given its
  length; the builder passes the file's, the survey its estimate.
  - The two `+ 1000` checks.
- **`paths.ts` names a cached file's path** (`audioFile`), with `surahNumber`.
  - The two spellings of the path.
- **One retry for mp3quran's servers** (`retry` in `download.ts`).
  - The two retry loops.
- **`skia.ts` loads the font under its own family** (`useMadina`).
  - `FAMILY` registered by the caller.
- **`withAyahEnd` puts the end mark after an ayah's text**, beside
  `breakLines`, which relies on it.
  - The `" " + ayahEnd(n)` copies.
- **Drop what nothing uses.**
  - `styleOf`, `loadReciters`' parameter, `passWithNoTests`, the exports.
- **Comments and tests**, as listed above: restating comments go; the cases'
  runner compares each given field exactly; the two cases run what their names
  say; the web test waits for a task, not for promise steps; the MP3 frames take
  the spec's lengths; the `split` test goes, with its export.

## Check: two independent reviews

Two subagents, one on the player, catalog and app, one on the builder, read
the code after the fixes above against the plan, without this log. Their
findings worth fixing, with the fix behind each:

- **The player's ayah and place follow where it plays.** Every command that
  moves the audio sets the ayah, and the surah's place, from what `ayahAt` says
  is there; a step goes to an ayah's own first word; launch resumes like next
  and previous.
  - `packages/player/src/index.ts`: the forward-ayah button, pressed during the
    basmala, sought back to the file's start, since ayah 1 starts there.
  - Tapping ayah 1, or resuming at it, lit ayah 1 while the isti'adha and the
    basmala played, then nothing, then the basmala, then ayah 1.
  - After a surah ended, the next one kept its old place until the first
    position, so launching and resuming it disagreed.
- **Sleep fires at a surah's end as at any ayah's.** `ended` carries the time,
  and checks both kinds of sleep, An-Nas included.
  - A timer that ran out in a surah's last ayah let the next surah play on.
  - "Stop after this surah" stayed on after the end of An-Nas.
- **A failed `play()` is an interruption only when the element is paused.**
  - `packages/player/src/web.ts`: two quick next or previous presses left the
    state paused while the new surah played (the next load fails the last
    `play()`).
- **The web player reads the playhead in whole milliseconds.**
  - 20 of the bundled catalog's 18,708 ayah starts read a hair short from
    `currentTime`, so the ayah before was reported after a seek.
- **`cases.json` says how its cases run** (`about`), sits its positions on the
  first millisecond of a basmala and an ayah, and drops timings no case reached.
  - The runner's rules lived only in `cases.test.ts`.
  - No case checked where an ayah starts, exactly.
  - `index.ts` said the web player has rules of its own.
- **The catalog turns away a basmala where the surah has none.**
  - `hasBasmala` was documented on `SurahAudio.basmala` but not checked, and the
    test reciter gave Al-Fatihah and At-Tawbah one.
- **`skia.ts` places each line it draws** (`draw` returns a paragraph, its x and
  `LAYOUT_WIDTH`, ready for `<Paragraph>`).
  - The dev screen placed lines from `skia.ts`'s layout and passed its
    `LAYOUT_WIDTH`; the ayat page would have had to as well.
- **Downloaded audio is kept by recording**, as the timings are.
  - `scripts/catalog/paths.ts`: a reciter moved to another `read` was measured
    from his old files against the new timings; the survey's pause check too.
- **`envelope.ts` says what a level is**: decoded, kept by checksum and by the
  settings, smoothed over 50 ms.
  - Changing the decoding would have reused old levels silently.
  - `findPauses` and `pauseDepth` needed smoothed levels without saying so.
  - Five frames meant 50 ms only while a frame was 10 ms.
- **Every catalog entry is made from the list and checked**, built or kept.
  - Reciters not rebuilt kept stale names and styles, unchecked.
  - `read` stayed out of an entry only because zod drops unknown keys.
- **The survey retries mp3quran's servers; ffmpeg failing turns a file away.**
  - One dropped request ended the survey.
  - A file ffmpeg couldn't open stopped the whole build.
- **Docs that said something else than the code**: `Line.spaces`, the
  one-second allowance, Alafasy's 11 dB.
- **The bundled catalog passes the app's checks and round-trips**, as a test.

## Check again: two more reviews

Two fresh subagents read the code after those fixes. Findings worth fixing:

- **The browser's playhead counts only once a file's metadata is in.**
  - `packages/player/src/web.ts`: setting `src` puts the playhead at 0 and fires
    `timeupdate` before `#t=` applies, so a reciter switch, or next to a surah
    with a place, put the lit ayah out and saved the state without its place.
- **Launch turns sleep off.**
  - A timer saved last night paused today's listening at its first new ayah;
    a saved "stop after this surah" stopped today's first surah.
- **One claim per case.** A case checks only its last event's commands, so the
  interruption case and the double step back are now two cases each.
- **`cases.json`'s `about`** said surahs are strings; only the keys are.
- **The levels' cache key names their silence floor** (`-100db`), which they are
  clamped to before they're kept.

## Left as they are

- `apps/app/src/app/dev/ayat.tsx` repeats `layoutAyah`'s last-line rule. It is
  a timing harness for the plan's "under 1 ms a line": it has to call each step
  on its own to time it, and a hook in `layoutAyah` for it would be a parameter
  for one caller.
- Looking up a Hafs recording stays in `build.ts` and `survey.ts`. The survey
  keeps the recording even when it isn't Hafs, to show its label, so one lookup
  for both would need to return both.
- The pause check's control count in `build.ts` repeats `betterShift`'s count
  of starts in a pause after a shift, and the basmala's two tolerances (1.25 in
  `pauses.ts`, 1.4 in `build.ts`) are for different questions. Small, and the
  report is the only reader.
- `usual ?? 0` in `build.ts`: 0 already reads as "no basmala found", and the
  report prints it.
- A sleep timer that runs out while paused stays on, and stops at the first
  ayah after play resumes. The plan doesn't say; it is the owner's call.
- The web player maps the lock screen's play and pause onto the ring's toggle
  itself. Each native player maps its own remote commands, so this is the web's.
- The catalog's three folders (`catalog/reciters.json`, `scripts/catalog`,
  `packages/catalog`): the owner edits the list at the top, the builder is
  Node-only, and the package is what the app bundles. `docs/catalog.md` maps them.
- Exports only a script's own `main` uses (`buildReciter`, `survey`, and the
  like), and `paths.ts` holding only the paths two modules share.
- `@bisawt/player` doesn't export `web.ts` yet. Nothing imports it; the web
  screens will add the export when they use it.
- The first launch's state (Al-Fatiha with Maher Al-Muaiqly) has no home yet.
  It is a rule for the screens and the native players, which don't exist.
- A reciter whose `read` changes keeps his old recording until he is rebuilt:
  `catalog.json` doesn't record which recording an entry came from, so a build
  of other reciters can't tell. Recording it needs a field in the shipped format
  or a committed file beside it; the owner's call.
- mp3quran's timings are kept apart from the audio, so deleting `mp3quran/` to
  ask again pairs new timings with the old files. The pause check shows it.
- The schema doesn't check that a `file` key carries its checksum's first 12
  digits, and mp3quran's answers are kept without checking their shape. Both
  matter once the R2 copy relies on them.
- Fields nothing reads: a moshaf's English label and Arabic reciter name,
  `Mp3Scan.channels`.

## Result

- `bun run check`: typecheck and 76 tests pass; `bun install --frozen-lockfile`
  and the web export pass.
- The builder, run on the three built reciters, once building one and keeping
  two and once building all three, writes `catalog.json` and every report as
  before (the pause-check files now named by recording).
- The import graph: the player imports the catalog; the scripts import the
  catalog; the app imports `justify`; nothing imports anything more volatile.
- The owner's caches: renaming `~/.cache/bisawt/audio/<id>` to the reads
  (muaiqly 133, alafasy 123, sudais 54) and moving `levels/*.f32` into
  `levels/8000hz-100hz-10ms-100db/` saves downloading and decoding them again.
