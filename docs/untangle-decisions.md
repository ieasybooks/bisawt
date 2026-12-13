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

# Round 2: the players

The `untangle-codebase` skill again, with both additions (Comments and Tests),
on the player chunk from `7e67ccc`: `packages/player`, `apps/app/src/player`,
and the native module in `apps/app/modules/bisawt-player` (the Swift package
and iOS module, the Kotlin module and its Media3 services, the config plugin),
with how they reach `packages/catalog` and `app.config.ts`. The screens code
against `api.ts` and the hooks `index.ts` and `index.web.ts` export, so those
kept their exports and meaning. The `NativePlayer` contract is unchanged; the
rules' `Event` lost `launch`, which only the players sent (see below).

## Baseline

- `bun run check`: typecheck and 109 tests pass; the web export passes.
- `swift test` in the iOS package: the 35 shared cases and three catalog tests.
- `:bisawt-player:testDebugUnitTest`: the same 35 cases and three catalog
  tests in Kotlin.

## The problems

### Hidden links

- The audio address reached the players three ways: `src/player/config.ts` for
  the screens, `app.config.ts` through the iOS plugin into Info.plist at
  prebuild, and `android/build.gradle:18` reading `EXPO_PUBLIC_AUDIO_BASE` at
  build time with its own copy of the production address. Gradle doesn't read
  Expo's `.env` files.
- A saved reciter the catalog no longer has: Android (`Playback.kt:291`) took
  the catalog's first and kept every place; iOS (`Player.swift:278`) and the web
  (`index.web.ts:162`) started over and dropped them all. `cases.json` checked
  none of it.
- Each player made its own first launch and read back its own place, four times
  with the silent player, checking it differently (Android not the surah's
  range), and Android kept the whole state the screens get, so a field added to
  it would have reset every place.
- Only Android checked what the screens send (`Playback.kt:116-117`). On iOS a
  switch to a reciter the catalog lacks played the first reciter's file under the
  missing name and saved it, and a surah past 114 crashed; on the web both threw.
- A refreshed catalog without the playing reciter: Android switched to the first
  (`Playback.kt:281`); iOS and the web read the first reciter's timings against
  the old file and saved it. iOS also took the catalog on the URL session's
  thread and told the player later.
- A refreshed catalog that replaced the playing surah's file (a new key) left
  every player on the old file with the new timings: wrong ayat lit, wrong places
  kept. iOS and the web refresh just after launching, so this is the usual case
  after a reciter is rebuilt.
- The catalog's rules are ported to Swift and Kotlin with nothing shared keeping
  them in step: the TypeScript tests built five kinds of broken reciter by hand,
  Swift copied them, Kotlin had one. They already disagreed on a surah with no
  `basmala` field (zod drops the reciter, both ports kept him). `ayahAt` was
  tested only in TypeScript. Each player also turned away an empty catalog
  itself, three times.
- No case sent `setSleep`, so neither port's decoding of it ran in a test.
- The Kotlin tests read `cases.json` at run time without Gradle knowing:
  after a change to a case alone, the tests passed without running.
- The background audio mode was in `app.json`; the rest of what iOS needs for
  the player was in the plugin.
- "2 GB" was 2,000,000,000 bytes on iOS and 2 GiB on Android.
- iOS's module had to emit the favourites' change after toggling; Android's
  favourites say so themselves.
- iOS's `Rules` took the number of surahs as a parameter, always 114.
- Kotlin's catalog checks were split between `Catalog.kt` and `Json.kt`.
- Android learned of a refreshed catalog only at the next download event: a
  refresh that replaced a downloaded reciter's files left him "downloading"
  forever, never fetched the new files, and kept the old ones where nothing
  evicts them. (The authors' third open question.)
- Android fetched the catalog twice when the connection changed during the
  launch's fetch, and told the screens what a refresh put on or took off the
  phone only because the downloads reported after every status.
- TypeScript read only `index.ts`, so a hook missing from `index.web.ts` would
  have shown only in the web bundle.
- Threads: Android told listeners on whichever thread a change came from (iOS on
  the main thread); iOS's cache evicted from its initializer before the player
  set where it reports; iOS's `send` was main-thread-only, so the module hopped
  for it.

### Needless links

- Every player looked a reciter up with a fallback to the catalog's first, so a
  missing one played someone else silently; iOS asked `has` then `reciter` from
  other threads.
- The web hooks read the `<audio>` element themselves, beside the web player,
  without its guard against the 0 a new file reports first: the ring dropped to
  empty on every load.
- `index.web.ts` typed an event as `Parameters<WebPlayer["send"]>[0]`.

### Surplus

- `@bisawt/player` exported `cases.json`; nothing imports it.
- Swift's `Command` decoding was in the core only for the tests.
- `build.gradle`'s `buildConfig` field, once the plugin carries the address.
- `silent()` said it stood in until the native players were built in.

### Special cases

- Goes, into the rules: `Playback.kt:116-117,281,291`, `Player.swift:278`,
  `index.web.ts:162`; the fallbacks to the first reciter; the three empty-catalog
  checks.
- Kept, the platforms': ATS's exception for the plain-HTTP dev server; the xcode
  package's unknown JSON fields; Android not preparing the surah opened at
  launch; a pause pressed during a call (Android pauses ExoPlayer, iOS clears its
  resume); iOS reloading a failed item on play and not seeking in one;
  `pendingStart` and `seeking`; resuming after an interruption only when iOS
  says so; three failures per download on iOS; a paused surah read a megabyte
  ahead; skipping an unchanged catalog; `runCatching` around starting a service
  from the background; `text()` and `whole()` against org.json's coercions; the
  silent player for Expo Go; the web's `ownPause`, refused `play()` and
  `timeupdate` before metadata.

### Bugs the checks found

- iOS crashed on a seek in a surah that had failed to load (AVPlayer raises).
- A pause pressed during a call: iOS resumed when the call ended anyway.
- The phones' ring kept the last surah while paused until play; iOS's ring kept
  the old place while a surah loaded.
- iOS could play a new file from its start for a moment before seeking to the
  ayah, when changing surah while playing.
- Android's DownloadManager starts paused and only its service resumes it, which
  Android may refuse to start from the background; the download service also
  ran in the background while downloads waited for Wi-Fi, so Android stopped it.
- The web: no handler for a file that fails to load (playing over silence,
  play refused after); the player made inside React's snapshot read, which
  re-entered on hydration and made players until the stack ran out; server
  snapshots of favourites and reciters that hydration wouldn't match.
- iOS skipped a failed cache write and then served wrong bytes or none.

### Comments

- Restating the code: `AudioCache.swift:136`, `Downloads.swift:197`,
  `Playback.kt:152`.

### Tests

- The three hand-built catalog test sets above, and the Gradle inputs.

## The fixes

- **One plugin carries the audio address to both players**, written into
  Info.plist and the Android manifest under one name, `BisawtAudioBase`, with the
  background audio mode beside it; `app.config.ts` applies it as a function and
  is typechecked with it.
  - The three ways of the address; the background mode in `app.json`; the
    `buildConfig` field.
- **The rules read the catalog's reciters (`Recordings`) and keep the player's
  reciter in it.** Launching is a rule of its own, `launch(kept)`, from what a
  player keeps (the reciter, the surah and the places, in the web's shape) or
  nothing: Al-Fatihah when nothing or no surah of the Quran was kept, the
  catalog's first reciter when his is gone. A switch to a reciter the catalog
  lacks, or a surah outside 1–114, does nothing. A `refreshed` event loads the
  surah again at the same ayah, with the catalog's first reciter if his is gone.
  Each has its cases (`launches` in `cases.json`); the lookups lose their
  fallbacks; iOS takes a refreshed catalog on the main thread; the web takes one
  only when it changed.
  - The saved reciter; the first launch and kept places four times; the screens'
    unchecked events; the refresh without the reciter; the replaced file; the
    fallbacks.
- **Every reader of the catalog runs `packages/catalog/src/cases.json`**:
  `ayahAt`'s cases, texts that aren't a catalog, and broken reciters, each the
  bundled catalog's first reciter changed by a JSON Patch. `parseCatalog` and
  both ports throw when no reciter is left. Both ports require `basmala`. The
  Kotlin tests declare the shared files as inputs. Kotlin's catalog reading
  moves into `Catalog.kt`; Swift counts the surahs by a constant.
  - The hand-built test sets; the `basmala` disagreement; the empty-catalog
    checks; `setSleep`; the false pass; the split Kotlin checks; `Rules(surahs:)`.
- **Android's downloads follow the catalog**: each download carries its reciter;
  a refresh removes the files it dropped and downloads his new ones. The manager
  is resumed by the player; starting a download starts the service in the
  foreground.
- **The players say where they are as the state changes.** The phones' hook
  reads the position with every state, Android sets it before telling; iOS sets
  it with every seek; the web player reports it, with the length, and the hooks
  no longer touch the element.
- **The players agree on threads and on who reports what**: Android tells
  listeners on the main thread; iOS's `send` hops itself; favourites call back on
  iOS too; iOS's cache starts once wired; Android fetches the catalog once at a
  time and reports what it put on the phone.
- **The web player is made once, as its module runs in a browser**, and its
  server snapshots are what pages were rendered with.
- **TypeScript checks both `index.ts` and `index.web.ts` against `Player`.**
- **2 GB is 2,000,000,000 bytes on both phones.**
- **The bugs above, each in its own commit.**
- **Comments and tests** as listed.

## Check: two rounds of independent reviews

Two subagents after the first fixes (one on the rules, cases and TypeScript,
one on the native players), and two fresh ones after the second, read the code
without this log. Everything above under "Bugs the checks found", the launch
rule, the replaced file on refresh, the ring, the empty catalog, the missing
cases, the Kotlin file split, the Swift constant, the hooks' type check and the
threading came from them. What they raised that stays is below.

## Left as they are, or for the owner

- **QUA audio that isn't an MP3 isn't held to the floor.** Its frames don't
  say what it holds, so a 16 kHz video stream would be re-encoded at 44.1 kHz
  and pass. ffprobe could say its sample rate; the four QUA reciters' audio is
  MP3 (Hassan Saleh, Islam Sobhi) or deleted here (Raad Al-Kurdi, Yasser
  Al-Dosari), so it couldn't be checked against them.
- **A surah v4 can't time at all, where QUA's timeline isn't taken, says
  only the first.** Its report lists v4's problem, not why QUA's timeline
  wasn't taken (no opinion times every pass, or QUA's is confirmed on too few
  starts), as the code said on purpose: those timings are a problem already.
  Saying why would add a problem line to such reports.
- **Our own aligner wasn't in this tree**: `scripts/align/align.py` was only at
  commit `3ca5990`, which no branch held, so `catalog/aligned.json` couldn't be
  remade from a checkout. Brought in after the round with the alignment test's
  other scripts and its report, all but `check.ts`, which called the builder's
  code as it was then.
- The re-encodes' key covers the settings and the ffmpeg build, not the
  muxer's flags (no header, no tags); `reencode.ts` says so, as
  `sameRecording.ts` does of its measuring.

- **Android keeps only what it streamed of a surah** (ExoPlayer reads about 50 s
  ahead), while iOS fetches the rest of the file as it plays. Resuming a surah
  half heard yesterday, offline, plays a minute and fails. Fixing it means a
  Media3 `CacheWriter` filling the surah while it plays: a feature, not a
  refactor.
- **Android has one network requirement for all downloads** (the authors' first
  question), so the last "now" or "wifi" holds for every unfinished one, and a
  reciter asked to wait for Wi-Fi can download on mobile data. Per-download
  requirements would need stop reasons and a connection watcher that survives
  the app being closed.
- **iOS can't be woken when background downloads finish** (the second
  question): the module has no AppDelegate subscriber, so the session's
  completion handler is never called. Downloads still complete; their status
  updates when the app opens. Expo modules can subscribe; a feature.
- **A download that gives up shows "downloading" forever** on both phones (three
  failures on iOS, Media3's on Android), and nothing tries again. It needs a
  shared rule: retry when the connection comes back, or a failed status in the
  screens' `Download` type.
- **The screens send the rules' whole `Event`**, so they stamp `now` themselves
  and could send `position` or `ended`. A narrower request type in `api.ts` would
  change the contract the screens code against.
- **iOS and the web refresh the catalog once per launch; Android tries again
  when the connection comes back.** An iPhone that starts offline in the car
  refreshes at its next launch.
- The position check runs every 250 ms on iOS and 100 ms on Android, which is
  how far into the next ayah a sleep timer goes before it pauses and seeks back.
- iOS moves a streamed surah into a download; Android copies it, so after the
  download is removed the surah stays on an Android phone.
- The change events' names and the `Download` JSON are written in TypeScript,
  Swift and Kotlin with nothing checking them; the iOS plugin and `build.gradle`
  each name `catalog.json` and `surahs.json`, found by Node on iOS and by a
  relative path in Gradle; Android builds a surah's URL and cache key in three
  places; `Catalog` is `{ reciters }`; broken reciters are dropped without
  logging why; the phones' JavaScript imports the bundled catalog only for Expo
  Go; Android reads its launch position from the launch's one load command.
- A refreshed catalog loads the playing surah again even when its file didn't
  change: catalogs change rarely, and a player mostly takes one before anything
  plays.

## Result

- `bun run check`: typecheck and 139 tests pass; prettier and the web export
  pass.
- `swift test`: the 42 shared cases (4 launches, 38 of events) and the
  catalog's 3 `ayahAt` cases, 4 non-catalogs and 19 broken reciters; the iOS
  module's Swift typechecks against the Simulator SDK.
- Kotlin: the same cases pass in `testDebugUnitTest`.
- Debug builds for the iOS Simulator and Android (arm64) on the Mac, playing from
  `bun run dev:audio`: Al-Fatihah with Maher Al-Muaiqly on first launch, next and
  previous by surah at their places, the ring following next while paused, and a
  relaunch resuming the surah at its ayah, on both.

# Round 3: the screens

The `untangle-codebase` skill on the screens, with both additions (Comments and
Tests), from `ac99f87`: `apps/app/src` but the player contract
(`src/player/**`, finished in round 2), `apps/app/assets`, `packages/justify`,
`packages/quran`, the scripts the screens added (`canvaskit.ts`,
`surah-art.ts`, `grain.ts`, `zones.ts`), and the Playwright checks. The native
module was being changed by another round at the same time and was left alone;
the player contract is unchanged. The screens' look and behaviour stay as they
were, apart from the bugs below, each in its own `fix:` commit.

## Two fixes first

- **Offline, the surah in hand and its reciter no longer dim.** The dial dimmed
  every surah not wholly on the phone, and the picker every reciter without it,
  including the one playing: a surah streams into the cache as it plays, so it
  isn't wholly there until it ends. Dimming is for what a tap can't play.
- **The ring and its line read on the sky at dawn and sunset.** The Sky
  theme's one ink is chosen for the top of the page; with the horizon glowing
  under a still dark (or already dark) top, the ring and its line fell to
  1.8–2.8:1 from about Fajr's end to an hour after sunrise and around Maghrib.
  Choosing the one ink against the whole page lowers the top bar instead (the
  unslop round's finding). The ring now measures where it sits on the page and
  takes the theme's ink where that reads, or the least shift of it toward black
  or white (`inkOn`) that gives the line's text 4.5:1 in its middle and the
  ring's stroke 3:1 from top to bottom. Walking every minute of the day in
  seven places, five seasons, ten page heights and three bottom margins, one ink
  always did for the line alone and for the ring alone; only on 1366 px iPad
  pages around dawn could no one ink do both, and then each takes its own. The
  contrast is the ink's, as the sheet's and the top's are measured: the quieter
  steps of text (`SECONDARY`, `MUTED`) stay below 4.5:1 at those times, as
  `MUTED` is in Light all day.

## Baseline

- `bun run check`: typecheck and 147 tests pass; the web export passes;
  Playwright: 11 checks pass, one is skipped (closing the ayat page, phones
  only).
- Screenshots of the listen page, two ayat pages and two text pages, in both
  languages at 390 and 1280 px, in Sky and Dark at a fixed hour, as the
  reference the refactors are compared with pixel for pixel.

## The problems

### Hidden links

- The page's sky, its four colours at `[0, 0.5, 0.93, 1]`, was written in
  `ui/Page.tsx:15`, `ui/Edges.tsx:59` (which must match it exactly, as it draws
  the page over the ayat's edges) and `scripts/surah-art.ts:67`. The ring's new
  ink reads the same gradient.
- The grain's tile, 160 px, was `GRAIN_TILE` in `ui/Grain.tsx:7` and
  `Grain.web.tsx:5`, a copy of `scripts/grain.ts`'s `SIZE`; three components
  required `grain.png`.
- A faded column took two calls that had to agree: `edgeMask(fade)` (a stub on
  the phones) and `<Edges fade>` (a stub on the web), given the same fractions
  (`ayat/Ayat.tsx:49,356`, `about/TextPage.tsx:65,92`). Each caller measured its
  place in the window with a hand-typed ref (`Ayat.tsx:301-310`,
  `TextPage.tsx:42-49`), and the ring needed the same.
- The web address was read in four more places than `paths.ts`, which writes
  it: `lang.ts:19` and `app/[lang]/_layout.tsx` checked for "ar" and "en", and
  the layout listed both again; `listen/Listen.tsx:32` counted segments;
  `listen/address.ts:79` recorded the address it wrote by splitting it and
  taking its fourth part. `address.ts` read the surah from the router's params,
  which can hold one the address has left (a bug, below).
- "Back where you came from, or to the listen page" was written in
  `Listen.tsx:103` and `TextPage.tsx:39`.
- `sheets/Menu.tsx:146,155` spelled out Sky's, Dark's and Light's colours for
  the Theme row's swatches; `app/+html.tsx:9` and `theme/index.tsx:62` each
  picked the morning sky for pages rendered before a browser knows its clock.
  Dark's and Light's grounds, sheets and scrims were spread over three
  ternaries (`theme/index.tsx:40-44`), and colours' channels were read by hand
  beside `sky.ts`'s reader.
- Both stacks spelled out the same screen options (`app/_layout.tsx:45-50`,
  `app/[lang]/_layout.tsx:14-20`).
- The dial and the ayat page each waited their own 4000 ms before going back to
  the recitation (`Dial.tsx:27`, `Ayat.tsx:42`). `Listen.tsx:47` kept the ayat
  mounted 400 ms after closing, which only worked while that outlasted
  `useFade`'s 350.
- The sheet and search each listened for Escape and Android's back button
  (`ui/Sheet.tsx:47-56`, `search/Search.tsx:53-63`).
- What dims offline was worked out in `Listen.tsx:86-88` and again in
  `sheets/Reciters.tsx:103-104`; "the ayah reached, once past the basmala" in
  `Menu.tsx:27`, `Reciters.tsx:42` and `Search.tsx:132`.
- The picker and Downloads defined the same list (`Reciters.tsx:134-146`,
  `Downloads.tsx:270-293`) and the same A-to-Z sort (`:38`, `:48`); search's
  rows shared the row and the caption.
- Downloads' circle says it fills "the way the ring does", and drew it again
  (`Downloads.tsx:221-242`, `Ring.tsx:43-63`): its own turn to the top, mirror
  for Arabic and threshold for the round cap's dot (0.005 against 0.002).
- The ayat page cut the end mark off an ayah's text for its label, with its own
  pattern for the mark (`Ayat.tsx:341`), and kept the mark with the last word in
  the plain text by another (`:429`): `withAyahEnd`'s format, known twice
  outside justify.
- The four text pages' titles were in their texts and again as interface
  strings (`i18n.ts:42,70-72`), and a paragraph's link to a page was turned into
  an address by hand (`TextPage.tsx:109`).
- `SetAhead` set the playing surah at the window's width while the ayat page
  sets it at its own (`Listen.tsx:192`, `Ayat.tsx:64`): the head start held only
  while the two were equal.
- Every Skia layer loaded the font as it mounted (`skia.ts:26`,
  `SkiaLayer.tsx:39`), while the texts kept by size held the first copy;
  `setSurah`'s `key` named its shaper's size, which only the layer kept in step
  (`layout.ts:38`); the layer took a setting's blocks only to count lines.
- The ring's sampled span and its drawing were worked out by hand from the same
  literals (90, −12, 34, 2.2). The top bars sat 14 px under the safe area in two
  places (`Listen.tsx:117`, `TextPage.tsx:55`), so they line up; the ayat
  column's padding, 0.45 of its height, was written twice (`Ayat.tsx:117,312`);
  `Listen.tsx:78,105` looked up the surah's recording twice.

### Needless links

- `search/Search.tsx:22` imported `useFade` from `listen/`. `Listen.tsx` read
  the connection only to hand it to Downloads.
- `SkiaLayer` was a component only so `React.lazy` could load it: it rendered
  null and reported through `onReady`, which made the page tag each drawing with
  its shape and the head start pass a do-nothing callback.

### Surplus

- `GRAIN_TILE` in `Grain.web.tsx`; `Edges.web`'s and `edgeMask`'s stubs.
- `layoutAyah` (`packages/justify/src/lines.ts:32`), used by justify's tests
  only, which measured every ayah twice through it; `justifyLine` exported for
  `lines.ts` alone; `title(surah)` in `@bisawt/quran`, read by its test only.
- Exported for nobody: `rowHeight`, `useTextSize`, `columnWidth`, `shareOf`,
  `CONTACT`, `palette`. Props nothing varies: icon sizes, Chip's empty label
  style, the ⋯ sheet's `downloads` beside `onDownloads`, the ring's `line` as
  possibly missing, `useTextSize`'s web branch (React Native Web's `fontScale` is
  always 1), a block's fade checking "browsing" twice.

### Special cases

- Goes: search focused its field from a 50 ms timer (`Search.tsx:55`); it mounts
  with `autoFocus`. The two round caps' thresholds become one (half a pixel of
  arc).
- Kept, the platforms': the dial's 160 ms wait for a scroll to settle (no end of
  momentum on the web); the flag that tells a glide's own scrolling from a
  finger's, on the dial and the ayat page; snapping by `snapToInterval` on the
  phones and CSS on the web; the picker's scroll to the current reciter a frame
  after opening (its row has to be laid out, and scrolling on every layout would
  jump when a favourite is starred); Share's fallback to copying the link;
  Android's `includeFontPadding`; iOS's padding on a right-to-left scroll view;
  the web's software-painted blocks (WebGL contexts) and plain text until Skia
  loads; Skia's 0.01 px space.
- Kept, the plan's: the ring's line says ayah 1 before the player reaches it;
  the ayat page lights the first block (the basmala where there is one);
  tapping the basmala plays ayah 1.

### Comments

- `ui/title.ts:4` said pages rendered ahead of time carry their own titles from
  `generateMetadata`; they carry none. `SetAhead`'s said Skia isn't loaded on
  the web's listen page, which is false on wide windows. `theme/index.tsx:34`
  restated `alpha`'s signature; `harfbuzzShaper` named script callers it has
  none of; the dial documented two refs under one comment.

### Tests

- `tests/web.spec.ts` wrote the web player's saved state into `localStorage`
  under its own key and shape to stand for a returning listener, and checked
  the theme by reading its storage key.
- "each text page links to the other three" checked one link.
- `packages/quran/src/index.test.ts` tested `title`, which goes.

## The fixes

- **The page's sky is one definition** (`gradientOf`, `STOPS`, `colourAt` in
  `sky.ts`) for the page, its faded edges, the ring's ink and the surah
  pictures, which come out byte for byte as before.
  - The gradient in three places.
- **One faded column** (`ui/Faded`): the web masks it in px, the phones measure
  it and draw the page's sky and grain over its edges. Measuring a view's place
  in the window is one hook (`useWindowPlace`), which measures again when the
  window's height changes. The grain's tile is the image's own size.
  - `edgeMask` and `<Edges>`; the hand-typed refs; `GRAIN_TILE`.
- **`paths.ts` reads the addresses it writes**: an address's language, whether
  it is a surah's and its parts (`surahPathOf`); `LANGS` names the languages;
  `goBack` is the one way back. `useAddress` reads the path, not the router's
  params.
  - The four readers; the split address; the two ways back.
- **The themes' colours are named once** (`FLAT`, `STATIC_SKY`), the stacks'
  look too (`useScreenOptions`), and colours are read by `sky.ts`'s `rgb`.
- **Motion is timed in one place** (`ui/motion.ts`: `useFade`, `FADE_MS`,
  `RETURN_MS`), and one hook puts sheets and search away (`useDismiss`).
- **What plays offline is one rule** (`usePlayable`), and so is the ayah
  reached (`ayahReached`), in `listen/recitation.ts`. Downloads reads the
  connection itself.
- **The lists share one look** (`ui/List.tsx`, `useByName`), and **one `Arc`**
  draws the ring and a download's circle.
- **The ayat's text comes ready from its packages**: blocks carry the words a
  screen reader says (`spoken`), and justify gives the plain-text form
  (`keepAyahEnd`) beside `withAyahEnd`.
- **Skia's side of the ayat is a hook** (`useDrawing`) over a loader
  (`loadDraw`, retried on the web after a failure) and `draw.prepare`; the font
  loads once and each size's text is made once (`textAt`); settings are kept by
  their shaper and give their line counts; `SetAhead` takes the ayat's place
  and measures it.
- **The text pages are named by their own titles**, and a paragraph names the
  page it links to.
- **The ring's inks are worked out where its shape is named** (`ringInks.ts`:
  its sizes, the padding under it and the choice of inks), which the ring, Listen
  and the test that walks the day all use.
- **Small ones**: `BAR_TOP` and `BAR_BUTTON`, one `pad`, one look-up of the recording, the ring's
  span from its own sizes, the surplus above, `@bisawt/quran` depending on the
  catalog at run time rather than only to build.
- **Comments and tests** as listed: the false and restating comments go; a
  returning listener follows a surah's link first, the theme check sees Dark's
  ground on the page and again after the page opens anew, and the text pages'
  check checks all three links and one in a paragraph.

## Bugs the checks found

Each in its own commit, with a Playwright check that fails without it where
the web can show it:

- **Escape didn't put search away from its field** on the web: React Native
  Web's text field stops key events from bubbling to the window.
- **Share on the web** put the link in both the text and the url, and a share
  sheet put away rejects with `AbortError`, which the fallback took for a
  browser that can't share: it overwrote the clipboard and said the link was
  copied. On a phone where sharing failed it said so without copying.
- **The address and the player parted**: the router's params could hold an
  address the page had left. Once the address had followed the player to the
  next surah, opening About played the first surah again; on a wide screen,
  after a link with an ayah (`/en/alafasy/al-baqarah/200`), tapping another
  surah on the dial played that ayah of it; and back from About the address
  stayed on the surah it showed before, whatever the player had moved to.
- **With Reduce Motion the dial still glided back**: its scroll listener was
  made once, under a disabled lint rule, and kept the first render's way back,
  from before the phone said it wants less motion.
- **The phones flashed the morning sky, or Sky over Dark, as they opened**:
  only the web needs that start.
- **The web went blank when Skia couldn't load** (a tab left open across a
  release, a lost connection): `React.lazy` threw into React, which no error
  boundary catches.
- **An ayah reached by the keyboard landed in an empty column** and snapped
  back: the page ignored scrolling that wasn't a finger's or a wheel's while it
  followed the recitation.
- **On a wide screen each tap on the lit surah stacked its address in
  history**, so Back seemed to do nothing as many times.

- **Under About the listen screen took itself for the listen page**: on a phone
  it faded the ayat to the dial and dropped them, so coming back rebuilt them;
  on a wide screen it kept the ayat following the recitation and the screen
  awake behind About. It now keeps the page it showed while another covers it,
  and its ayat rest.
- **The browser's title stayed on the page left**: titles were set when they
  changed, and the pages under another stay mounted. (Keeping the listen
  screen's page under About made a surah's page do it too, until this.) They
  are set when a page comes back into view.
- **A link to a reciter the catalog lacks** kept the address waiting for good
  (a dropped or mistyped reciter), and one the refreshed catalog brought
  overrode a reciter picked meanwhile.
- **A surah's address was ignored after the listen page**: going forward to a
  surah's ayat, or following its link, after another surah had played, was
  taken for the address last handled.
- **A sleep timer showed 15:30 for its first second** when set half a minute
  after opening the ⋯ sheet.
- **The faded edges' grain was off by the column's left edge** on a wide
  screen (not checked on an iPad).
- **Screen readers and the keyboard reached hidden controls**: the top bar's
  faded face and, on a phone, the 114 dial rows under the ayat.
- **The keyboard's arrow and page keys were taken for the page's own
  scrolling**, and a click on an ayah briefly brightened the others (from the
  keyboard fix above, in this round).
- **The reciter picker opened at the top of the list the first time** in a
  session: it scrolled a frame after opening, before the current reciter's row
  existed. Found on the Android emulator, with the refreshed catalog's longer
  list.

## Check: three rounds of independent reviews

Two subagents after the first fixes (one on the listen screen and its parts,
one on the ayat page, the packages, the scripts and the tests), two fresh ones
after the second, and one on the whole scope after the third, read the code
without this log. Most of the bugs above came from them, each reproduced on
the web (or argued from the code where the web can't show it) before it was
fixed, and each has a Playwright check that fails without its fix where the web
can show it. Also from them: the font loaded once, `useDrawing`, `SetAhead`'s
width, `ringInks.ts`, the text pages' titles, `keepAyahEnd`, `FLAT`, the ring's
sizes and the smaller surplus. What they raised that stays is below.

## Left as they are, or for the owner

- **Search's reciter-and-surah results skip the offline check.** A surah result
  goes through the dial's check and its note; a pair with another reciter can't,
  as the player's contract only tells which surahs a reciter has on the phone
  through a hook bound to one reciter. The fix is a plain query in the contract
  (can this reciter's surah play now?), which this round doesn't change. The
  reciter picker likewise dims a reciter who can't play the surah offline but
  still switches to him when tapped: whether it should say why instead, as the
  dial does, is the owner's call.
- **Pages rendered ahead of time carry no title or description.** The browser's
  title is set once a page runs, and the text pages' `description`s, written
  and approved, are read by nothing yet. Rendering them belongs with the
  hosting step, which renders a page for each surah and reciter: a surah page's
  title there should come from its address, not the first launch's state, and
  expo-router's `Head` brings an iOS module that has caused trouble in another
  of the owner's apps.
- **A new size while the ayat page is open** (Android's split screen, a text
  size changed in Settings) drops the drawing in place: on the phones the column
  shows the surah's opening for a moment before it fades and is placed again.
  Resetting on every new size, as for a new surah, would hide the web's column
  for as long as a desktop window is being dragged.
- **The web keeps old drawings' paragraphs** in Skia's memory when the theme or
  the surah changes; freeing them safely needs to know when the page has let go
  of a drawing whose blocks may not all be painted yet.
- `spanOf` in the ayat page is the inverse of the catalog's `ayahAt` (when a
  block is recited); its home is beside `ayahAt`, outside this round.
- **A link's ayah stays in the address**: reloading a page opened from
  `/…/al-kahf/10` after listening on goes back to ayah 10. Whether the address
  should drop a link's ayah once it is applied (so a reload resumes) or keep the
  link as given is the owner's call.
- **Fading in and out is written three ways**: the sheet unmounts when its
  animation ends, the ayat after `FADE_MS` and a margin, and the top bar runs
  its own fade of the same change; search fades in but vanishes at once. One
  hook giving the value and whether to stay mounted would serve them; kept, as
  each is now tied to `FADE_MS` and the look is as it was.
- Sending `switchReciter` only when the reciter differs is written in three
  callers; the plain text's line spacing (1.95 em) differs from Skia's pitch
  (2 em), which may be deliberate.
- Privacy and Terms share one "last updated" date, written in both languages.
- `naturalLine` is exported for justify's test, which measures lines with it.
- The top bar runs its own fade of the same change as the page's middle; both
  take `FADE_MS`, so they stay in step.
- Search disappears at once when closed, though its fade would fade it out:
  kept as it looks.
- The surah pictures keep their own quarter-em space and 2.2 em line box:
  CanvasKit draws them with New Madina alone, with no fallback for the space
  `madinaName` uses. The native players don't bundle the pictures yet.

## Result

- `bun run check`: typecheck and 153 tests pass (147 at the start); the web
  export passes. Playwright: 18 checks on a phone and a desktop window, 29 runs
  pass and 7 are skipped where a check belongs to one of the two (11 and 1 at
  the start).
- The reference screenshots (listen page, two ayat pages, two text pages; both
  languages; 390 and 1280 px; Sky and Dark) come out pixel for pixel as at the
  start, but for the ring's arc in Al-Baqarah at 1x, a few pixels of
  anti-aliasing apart now that the arc turns inside its drawing rather than
  turning the drawing. The surah pictures come out byte for byte.
- On the iOS Simulator and the Android emulator, Release builds playing from
  `bun run dev:audio`: the listen page, play and the next surah, the ayat page
  drawn and following, ⋯, About and back, search focused as it opens, the
  picker and Downloads, Dark kept across a relaunch, Arabic and English;
  VoiceOver's tree on the ayat page holds only what shows; on Android, offline,
  the playing surah stays lit while the rest dim and say why.
- The import graph: `theme` imports nothing of the app; `ui` only `theme` and
  `i18n`; the pages import `ui`, `theme`, `paths` and the player's hooks. The
  sheets and search import `listen/recitation.ts`, a leaf that reads only the
  player, and the ⋯ sheet `about/texts.ts` for About's title.

## The owner's answers, after the round

- A link's ayah leaves the address once the link has opened, so a reload
  resumes where the listener got to.
- A dimmed reciter in the picker stays dimmed, and tapping him says why in
  place of his style, as a dimmed surah does under the ring.
- Pages rendered ahead of time get their titles and descriptions in the
  hosting step.
- A new size while the ayat page is open is fixed on the phones: the old
  drawing stays until it has faded out, then the new one is placed and fades
  in. The web keeps its plain text meanwhile, as before.

# Round 4: the catalog builder

The `untangle-codebase` skill on the catalog builder, with both additions
(Comments and Tests), from `c1f0d86`: `scripts/catalog`, `scripts/upload-audio.ts`
and `scripts/dev-audio.ts`, and `docs/catalog.md`. It grew in two days through
several agents in a row (second opinions, re-encodes and better copies, QUA as
a second source, every pass, our own alignment, repairs, the lost-place and
light checks, the 64 kbps floor, a file repeating itself turned from a refusal
into a note) with no round after it. `packages/catalog` (the format and the
readers the apps use), the players and the app were out of scope.

## Baseline and invariant

- `bun run check`: typecheck and 255 tests pass (97 of them the builder's).
  The two test files that encode and decode audio with ffmpeg failed on a busy
  machine on vitest's five seconds alone (the first commit gives them a minute).
- The seven reciters whose audio is still here (Hassan Saleh, Zaki Daghistani,
  Islam Sobhi, Bandar Baleela, Nabil Al-Rifai, Abdulwadood Haneef, Ibrahim
  Al-Dosari) rebuild `catalog.json` byte for byte as committed, twice, with the
  same reports both times. The others' audio is in the bucket only; a build
  keeps their entries.
- The invariant: the same build writes `catalog.json` byte for byte, and
  reports with the same verdicts and numbers, after every step.

## The problems

### Hidden links

- The pause check's two gates were in two modules, `build.ts:72` (no second
  opinion) and `secondOpinion.ts:230` (with one), each with its own copy of the
  shift rule (1.5 s, 98% agreed); the choice between them (`OPINIONS_TIME`) was
  in `build.ts:93,445`; `build.ts:96` copied the opinions' 98% as a literal
  for a surah taken from QUA, saying in a comment that it was that share.
- Who judges a surah taken from QUA (the other opinions and the aligner's own
  timings) was written twice: as the 98% check's notion of "confirmed", by
  hand, and as the pause check's choice of opinions after. `agreement().offset`
  took an index into one of three opinion lists.
- An opinion's name was read back out of its `source` by `split(" (")[0]`
  (`build.ts:255,256,500,502,522`), the format `secondOpinion.ts` wrote it in.
- The report's wording was spread: two `percent`s that differed without saying
  why (`build.ts:574` to a tenth, `secondOpinion.ts:251` to a hundredth under
  1%), `seconds` twice, surah names written by hand in four places.
- The catalog's path was spelled in `build.ts:55`, `upload-audio.ts:136` and
  `dev-audio.ts:7`; mp3quran's CDN address twice in `secondOpinion.ts`; the
  refusal of a recording that isn't Hafs in `build.ts:211` and `survey.ts:75`,
  worded differently.
- An aligner's timeline (entries with the words heard in each) was typed three
  ways (`serve.ts:19`, `secondOpinion.ts:28`, `timingsOn`'s own).
- The rule for which files to re-encode was in `build.ts:201` for QUA and
  `serve.ts:35` for mp3quran, and the floor (never re-encode below it) in
  `serve.ts`, which scanned every file again for it and took any file not
  named `.mp3` for other audio.
- `repairs` found an entry on the served file by finding the same object
  among the timed file's entries (`m.raw.indexOf(entry)`); `lightAgainst`
  shaped the timings again, saying nothing where they couldn't be.
- `serve.ts:55` kept `sameRecording.ts`'s verdicts by marks only that module
  defines.

### Needless links

- `AyahTiming`, the builder's own vocabulary, was defined in `mp3quran.ts`,
  the module that changes with mp3quran's API; QUA's source, the light and
  lost-place checks, the repairs and the opinions imported mp3quran for it.
  `quaSource.ts` and `secondOpinion.ts` imported each other, and the opinions
  loaded the YouTube downloader for `quaEntries`.
- `build.ts:198` wrote a QUA recording's report line from its catalog's
  internals.
- The uploader would have needed the builder for the catalog's path; the tests
  imported the gate, the notes and the catalog writer from the orchestrator.

### Surplus

- `files.ts:22` `keepChecked` and `build.ts:624`: relinking an mp3quran
  download into `files/` for a reciter kept from an earlier build, the step
  that filled that folder when it began. Every file the catalog names has
  been through a build since, the bucket holds them all, and the uploader
  checks each, here or in the bucket. What was left was a line for each of 48
  reciters saying to build him again: gigabytes of downloads for nothing.
- `build.ts:353` `if (opinions.length >= 2)`: `agreedStart` already takes
  nothing from fewer than two.
- `qua.ts:86` `quaStarts`' `offsets`: no caller passed any. `catalogEntry`'s
  `recitation: _`: the schema drops what it doesn't name.
- Exported for nobody: `buildReciter`, `Built`, the opinions' own builders,
  `OFFSET_SURAHS`, `LEAD_MS`, `RESUME_MS`, `HEARD_MS`, `RECITERS_FILE` and
  others.
- `upload-audio.ts:113` a copy of `download.ts`'s `retry`, with a `.catch`
  that faked a response.

### Special cases

- Go: `build.ts:232` `code ? secondOpinions(code) : []`, the mp3quran-only
  opinions by a null code; `serve.ts:33` `encodeAs`, a parameter for QUA's
  caller, a `Partial` with a cast; `build.ts:625` `source.recitation ?
  audioFile(…) : ""`; the casts reading `again` and `Timing` off a map of
  unions (`build.ts:377,380`); `confirmed!` four times (`build.ts:298-330`);
  `sameRecording.ts:186` a decode that failed silently, read as a short file,
  so as another recording, and kept as one in `matches/`.
- Kept, the rules': a surah taken from QUA keeps "timings it can't give" out
  of its lost lines (they are among the problems already); no offset without
  three other surahs; opinion repairs only on first recitations; `movedTimings`
  clamps at the file's start and `movedOpinion` doesn't (an opinion's start is
  compared, never served); the survey's second request past a long ID3 tag;
  yt-dlp tried three times (YouTube turns some requests away as a bot's).

### Decisions without tests

Which surahs are taken whole from QUA (the reasons not to, the 98%), which gate
holds a reciter, the 10 s light mark: a hundred lines inside `buildReciter`.
Every rule change of the two days touched `build.ts`; `85c7c41` touched
nothing else.

### dev-audio.ts

The phones play from the bucket now. The server has one use left: the apps
take the catalog at their audio address over the one they bundle, so a catalog
built here (a new reciter, a timing fix) can be tried on a phone or the web
before it is uploaded only from a server like this. It served only the files
kept here, a few reciters' since the bucket (404 for the rest), and the catalog
as it was when it started.

### Comments

- `build.ts:1-7` described the build before QUA, the opinions and the repairs.
- `timings.ts:99` said the ayat page lights one start per ayah through a
  return; `timings.ts:17` that an ayah's voice came back within 0.4 s of every
  return (17 of 21, docs/catalog.md); `quaSource.ts:7` that every QUA file is
  re-encoded at 192 kbps; `reencode.ts:39` that the key names LAME's version;
  `sameRecording.ts:31` that a line may lean more where it moves no time by an
  MP3 frame (15 ms); several said "mp3quran" of any aligner.
- `docs/catalog.md` read as a log in places ("Until 9 December…", three dated
  sections of builds), said nothing is uploaded yet, and that kept reciters'
  files are relinked; its table of reciters passing by the opinions showed two
  as out who are in.

### Tests

- No test at the edge of most marks: the gates' 90%, 3%, 98%, 0.37%, half
  timed, 1.5 s and 98% agreed; 98% for a taken surah; 60 s lost, 10 s light,
  2.5 s heard, 2 s resume, 200 ms pause, the voice within a second, the speech
  less 10 dB, three minutes for the depth, a quarter and 3 s for a shift, 250 ms
  between opinions; 64 kbps, 22.05 kHz, 100 ms of junk or padding; 0.5, 15 ms,
  20 ppm, 20 dB and 50 ms for a copy (inside `compare` and `unshared`, behind
  decoding); the survey's 100 ms and 0.01%.
- `light.test.ts:6` passed on any short stretch; `reencode.test.ts:31` checked
  the bitrate against `reencoding` itself; `repairs.test.ts:25` copied the
  pause check's numbers; `mp3quran.test.ts:30` pinned the order words come in.

## The fixes

- **A recording is one kind of thing** (`recording.ts`): an mp3quran one
  (`mp3quranSource.ts`) or a QUA one (`quaSource.ts`) gives each surah's audio
  as its aligner timed it, and what the catalog serves in its place (a better
  copy or a re-encode), each by its own rule. `served()` takes the decision;
  `reencoding()` refuses a source below the floor itself. `timedHafs()` and
  QUA's riwayah refuse a recording that isn't Hafs, the same way for both (all
  four QUA reciters are). `opinionsOn()` says which opinions there are.
  - The mp3quran source inline in `build.ts`; `encodeAs`; `code ?`; QUA's rule
    in `build.ts`; the floor and the `.mp3` guess in `serve.ts`; the two Hafs
    refusals.
- **An aligner's timeline is named once** (`timings.ts`: `AyahTiming`,
  `Words`, `Timeline`; `recording.ts`: `Timed`), and QUA's rows become one in
  `qua.ts`, mp3quran's CDN address lives with its API.
- **The pause check is one module** (`pauseCheck.ts`): the starts
  (`startsIn`), what is confirmed and what is an error, one tally for the gate
  and the report, both gates, the choice between them and one shift rule.
  `CONFIRMED.share` is the one 98% a taken surah is held to too.
- **The repair stage is one function** (`repairs.ts`'s `repaired`): both
  repairs, and who judges a start after them. `lostSurah` decides one surah
  from plain values, tested; opinions carry their `name`; `offset` takes the
  opinion; `lostPlaces` gives indexes; `lightAgainst` takes the timings.
- **Shares, times and surahs are written one way** (`format.ts`), the finer
  percentage named for the mark it shows.
- **The catalog's path is named once** (`paths.ts`), and the relinking goes.
- **sameRecording.ts keeps its own verdicts**, keyed as before; its judging
  (`mapping`, `voiced`) is apart from the decoding; a failed decode is an error.
- **The dev server stands in for the bucket**: the catalog as last built, the
  files kept here, a redirect to the bucket for the rest, paths held inside
  `files/` by where they resolve.
- **A QUA reciter's report names QUA's files**, not "mp3quran's", where it
  lists the re-encodes: the one change to the reports' wording.
- **Comments and tests** as listed: every mark above has a test at its edge;
  `lostSurah` is tested whole; the weak and self-checking tests check
  behaviour. `docs/catalog.md` states each rule as it is, with the numbers it
  rests on, and one list of who is left out and why in place of the dated logs.

## Check: two rounds of independent reviews

Two subagents read the builder as it stood after the first fixes, without this
log: one for hidden and needless links, surplus and special cases, one for the
comments and the tests. From them: the repair stage in one function and who
judges a taken surah, one tally, the floor in `reencoding`, QUA's riwayah,
`quaEntries` in `qua.ts`, the failed decode, the uploader's retry, the edge
tests for the copy check and the survey, and most of the false comments above.

Two fresh ones read it again after those fixes, one for the code and one
holding `docs/catalog.md` to it. From them:

- **A QUA recording with several surahs in one file is refused.** The catalog
  serves a surah's file whole, so such a recording (QUA's
  `abdul_hamid_ghraio_2026_yt`: 114 surahs in 68 files) would play the surahs
  before each one and keep its last ayah lit through those after, and passed
  every check. The four listed have a file per surah.
- **A download yt-dlp didn't finish is never taken for the audio**: only a
  surah's file with an audio extension is, not the `.ytdl` beside a `.part`.
- **The shift rule's window and agreement are worked out in `pauseCheck.ts`**
  (`surahShift`, and the agreed starts counted from the starts), not by
  `build.ts`; `betterShift` takes its window always.
- `docs/catalog.md`: a QUA source that isn't an MP3 isn't held to the floor;
  "none sides with v4" holds for v4's own words too; the basmala isn't held
  to the pause check; a shift needs a quarter more of the starts in a pause,
  not a quarter better; the survey's mark is 100 ms plus 0.01%; the problems
  list missed two; the copy check's search, the repeats' half second, the
  depth's fallback and the mended start's bounds were unstated; a reciter
  whose source changes must be built; `unzip`, `ffprobe` and `yt-dlp` are
  needed; Al-Matrood was missing from those left out.

## Left as they are, or for the owner

- **The kept verdicts' keys don't cover the measuring.** `matches/` is keyed
  by the two checksums and `SAME` and `ENDS`, not `RATE`, `SEARCH_S` and the
  rest, and `levels/` by four of the decode's settings, not its arguments.
  Widening them re-matches every copy and re-decodes every file, and a match
  measured with today's ffmpeg could differ in its last bits from the one kept,
  moving a timing by a millisecond: the time for it is the next change to the
  measuring, which needs a new key anyway. `sameRecording.ts` says so.
- **The pause-check line names the second opinion where the pause gate held
  the reciter.** Hassan Saleh's (our alignment of 22 surahs) says "99.6%
  confirmed with the second opinion"; it is true, but the gate that held him is
  the pause check. It also says "QUA's" where the report says "QUA v5.1.0".
  Changing either changes those lines' wording, and the survey shows them.
- `movedTimings` clamps at the file's start and `movedOpinion` doesn't; one
  mover for both could move an opinion's start near 0 and change a decision.
- `Recording.timed` and `inPlace` are two calls, the second taking the
  first's result: the order is the data's.
- The dev server's bucket address copies the app's default `AUDIO_BASE`, which
  the scripts can't import without the app's `EXPO_PUBLIC_AUDIO_BASE` pointing
  it at the server itself.
- `ourAlignment`'s test reads the real `catalog/aligned.json`.
- `repeatedPasses`' 0.5 is `SAME.ncc`, tested at its edge in `mapping`, not on
  audio.

## Result

- `bun run check`: typecheck and 280 tests pass (120 of them the builder's).
  Prettier is clean.
- The seven reciters rebuild `catalog.json` byte for byte after each step, and
  their reports are identical but for Hassan Saleh's and Islam Sobhi's lines
  that name QUA's re-encoded files (above).
- `scripts/catalog`, `upload-audio.ts` and `dev-audio.ts`: 2,874 lines of code
  and 1,163 of tests before, 3,000 and 1,494 after; `build.ts` from 632 to
  353. The added code is mostly the rules' own comments in the new modules
  and the repair decision moved out of `buildReciter`.
- The import graph has no cycles. Only `build.ts` reads the stages together,
  and only its test imports it. `repairs.ts` reads the opinions,
  `pauseCheck.ts`, `light.ts` and `lostPlace.ts`; the sources read the APIs
  (`mp3quran.ts`, `qua.ts`) and the copies' modules; the core (`timings.ts`,
  `pauses.ts`, `mp3.ts`, `format.ts`) reads nothing of the sources, the
  opinions or the repairs.

# Run 1: the whole app

The first of three runs of the `untangle-codebase` skill over the whole app
before the car, with both additions (Comments and Tests), from `feat/v1` at
`bea0309`: the packages, the screens, the players' JavaScript and native
sides, the config plugin, the site's Worker, the scripts and the checks.
Most code since round 4 is the website, the players' offline and "staying"
work, screen readers and the icons. `scripts/catalog/`, untangled in round 4,
was left alone. The player contract (`api.ts`, the native module,
`cases.json`) is unchanged.

## Baseline

- `bun run check`: typecheck and 333 tests pass; the web export passes.
- Playwright on the dev server: 40 runs pass and 8 are skipped (one timed out
  on the busy machine and passed alone); the hosting checks: 20 pass, 2 are
  skipped.
- Kotlin: 86 tests (the 64 shared cases, 6 catalog, 5 filling, 5 waiting, 6
  staying). Swift: 15 tests, the 64 shared cases and the catalog's among them.
- Prebuild's Android and iOS projects, kept to compare with after.

## The problems

### Hidden links

- Staying is a rule both phones run (`ios/Core/Staying.swift`,
  `android/.../core/Staying.kt`), and each held it to its own copy of the same
  six tests (`StayingTests.swift`, `StayingTest.kt`), line for line: the
  pattern round 2 removed for the catalog. The two ports already key the
  failed file differently (sha256, file key).
- `Library.swift:105-106` wrote the new catalog whether or not the staying
  reciters' surahs were kept; Android keeps neither (`CatalogStore.kt:105-107`,
  `bb2fbeb`). A bug on iOS, below.
- `pages.ts` read a surah's address twice: `pageAt` and `unlistedSurahAt`,
  each with the slug, the ayah and its bounds, and a copy of the catalog's id
  rule; the Worker asked one after the other (`serve.ts:125-136`) and took the
  language from whichever answered.
- The release's layout and caching were written in three programs: `_worker`
  and its paths in `serve.ts`, `web-release.ts:91` and twice in
  `check-live.ts`; `REVALIDATE` in `serve.ts` and `check-live.ts`, `IMMUTABLE`
  in `web-release.ts` and `check-live.ts`. The live check expected the policy
  to name `AUDIO_BASE` where the release writes its origin, and
  `wrangler.jsonc`'s `run_worker_first` named the folder with nothing holding
  it to the code.
- `web-release.ts:223` listed a reciter's fields by hand for `site.json`, as
  the builder did before round 1.
- The surah pictures' size and path were in `surah-art.ts` and again in
  `pages.ts` (`PICTURE_SIZE`, `surahPicture`); the icon's day ground copied
  the duha sky's colours and said so; its tinted dot was a literal beside
  `INKS.tinted.dot`, which nothing read; `icons.ts`, `surah-art.ts` and
  `canvaskit.ts` each found CanvasKit their own way.
- `skia.ts` named New Madina's family, required its file and kept its 2.2 em
  line, each a copy of `fonts.ts`'.
- `Playback.kt` wrote "whole on the phone, or the one the player holds" three
  times: the rules' `playable`, the screens' surahs on the phone, and the check
  that tells them those changed.
- `scripts/align/align.py:337` read `packages/quran/text.json`, gone since
  `797848d`. A bug, below.
- `useDrawing` set a surah from its text without knowing when the text came:
  `useBlocks` asks again for a text that didn't load, the drawing didn't. A
  bug, below.

### Needless links

- The player module's plugin wrote the app's Android launcher icon, kept a
  late link as the activity's intent, and took a new text size in place
  (`plugin/index.ts`, `plugin/icons.ts`): a change to the icon or the text
  size changed the player module, and its header still spoke of icons a theme
  switches to, gone since `bea0309`.

### Surplus

- `plain-asset-paths.js`' `plainPath` export; Swift's `State` decoding and
  Kotlin's `stateFrom`, read only by the shared cases; Kotlin's public
  `hasBasmala` and `timingProblem`; `Setting`, `SkiaText`, `WindowPlace` and
  `missingTitle` exported for their own files; `useLingering`'s `ms`;
  `vitest.config.ts`' plugin tests, gone since `47ff383`.

### Special cases

- Goes: the Worker's second branch for an unlisted reciter, and
  `page?.lang ?? unlisted?.lang ??` for what is always the address's language.
- Kept, the system's: the screens checking `playable` before sending play or
  toggle, so a tap that can't play says why (the rules do nothing then); a
  link to the open surah without an ayah leaving the player alone (the ayat
  page writes that address itself), in the voice in hand: since the review of
  13 December, a link carries its reciter in the one `open` event, and one in
  another voice opens there paused. A link waiting for a reciter the catalog
  doesn't list yet keeps its surah: a page covering it (About) doesn't end the
  wait, another surah or the listen page does (the listen page at once, even
  before the player reaches the link's surah), and the late reciter switches
  only that surah; TalkBack's exception to `chosen()` on the
  lit ayah; the web's `ownPause`, refused `play()` and `timeupdate` before
  metadata; Android's `held` and the idle Load; the late link and the page
  Android brings back; the release's check that an ayah's page renders as its
  surah's.

### Comments

- False: `plugin/index.ts`' theme icons; `surah-art.ts`' lock screen and car;
  `player/config.ts`' surah pictures; `app.config.ts`' dark launch ink (the
  icon's night ink, not isha's); `+html.tsx`' language set by the app;
  `@bisawt/quran`'s Node text at once; the play icon's second comment;
  `Ayat.tsx`' "selected" (not on Android); `check-live.ts`' titles and both
  languages; Android's `later` "until the player next starts"; the ports'
  "as zod reads it" (since `08fe806`) and "can't drift apart"; Swift's
  "commands cross to the screens".
- `docs/web-deployment.md`: one inline script; nosniff on every response; the
  not-found page's reason (unlisted reciters are served the app since
  `699100e`); what the live check checks.

### Tests

- The staying twins above.
- The inline scripts' hash worked out in the test as in the code.
- The Reduce Motion check passed with a wheel that never moved the dial.
- No case for a later pass with more than `[ayah, start]`, or an ayah that
  isn't whole, though all three readers turn both away.

## The fixes

- **Both phones run one set of staying cases** (`staying.json` beside the
  ports, with an "about"): who stays, which failed file a staying reciter
  waits for, and the catalog played with what stays, now checked for every
  reciter of the bundled catalog. Gradle reruns on it; the Kotlin tests share
  their JSON helpers.
  - The twin tests.
- **iOS keeps a new catalog only once what stays through it is kept**, as
  Android does.
  - `Library.swift`'s write order on a full disk.
- **`pageAt` reads a surah's address once**, and says it is an unlisted
  reciter's where it is; the id is held to the catalog's own rule.
  - `unlistedSurahAt`, its copy of the ayah check and of the id rule, the
    Worker's second branch and its language chain.
- **`worker/site.ts` names the release's layout and caching**, for the
  Worker, the release and the live check; the live check and the hosting checks
  expect the origin of `AUDIO_BASE` in the policy, as the release writes it; a
  test holds `wrangler.jsonc` to the folder.
  - The copies of `_worker`, the paths and the two cache rules; the CSP's
    origin against `AUDIO_BASE`.
- **The release takes a reciter's fields from `ReciterInfo`**, reads
  `CATALOG_FILE` and makes the sitemap once.
- **Android's own parts leave the player's plugin** for `plugins/android.ts`:
  the launcher icon and the text size. The late link stays beside
  `withPageBack` and `Page.kt`, as the two decide together which page or link
  MainActivity's intent carries. Applied in the same order, prebuild writes
  the same Android and iOS projects, compared file by file but for Xcode's
  random object ids.
  - The needless link above.
- **The pictures' scripts load CanvasKit from `canvaskit.ts`**, take the
  picture's size and path from `pages.ts`, and the icon's day ground from
  `SKIES`; run again, they write every icon, launch picture and surah picture
  byte for byte as committed.
- **`fonts.ts` names New Madina's family, file and line**; `skia.ts` takes
  them.
- **The ayat are drawn from the blocks the page loads**: `useDrawing`,
  `prepare` and `setSurah` take them, and the head start (`SetAhead`) loads
  them as the page does, so a surah's text has one loader and one way to ask
  again (Skia still loads meanwhile). On the web the head start now asks again
  for a text that didn't load, as the ayat page always did.
  - The three loaders behind the plain-text bug below; the fix's watch on the
    loader, which this replaces.
- **`Playback.kt` asks one `playsOffline`.**
- **The ports keep only what the players run**: the cases' state decoders
  move into the tests.
- **Comments, docs and tests** as listed.

## Bugs the checks found

Each in its own commit:

- **The aligner couldn't start** (`align.py`): it read the Quran's text from a
  file split into one per surah an hour before the aligner came in. It reads
  the mms model's surahs from `text/NNN.json` now; the quran model brings its
  own text.
- **iOS could delete a staying reciter's files after a full disk**: the
  catalog was kept though the surahs he stays on weren't, so the next launch
  had nobody staying and the downloads' tidy-up removed his old files.
- **The web left a surah as plain text for good** when its text came only on
  the second asking: with the ayat open, the next surah reached with the
  connection down was never drawn, until the surah, the size or the theme
  changed. A Playwright check fails without the fix.
- **A screen reader heard only "paused" for a dimmed surah in hand**, where
  its row shows it needs a connection; it hears both now.
- **A catalog a phone couldn't keep stayed unkept**, on both phones (found by
  a review of the fix above): the player went on with it, and a later settle
  took the catalog it played for the one on the phone, so it dropped
  `staying.json` and left the old catalog, and the next launch removed the
  staying reciter's new files (iOS) or fetched his old ones again (Android).
  Each phone now remembers the catalog the next launch starts from.

## Check: a review of each half

Two fresh subagents read the code and this run's diff, one on the native
players, the shared rules and the plugin, one on the site, the screens and the
scripts. Neither found a change of behaviour beyond what the commits say. From
them: the catalog kept once it can, the late link back beside the page, the
one text loader, the live check's policy origin (the first version held the
site to its own `site.json`, which can't fail where it should), the staying
cases' checksums apart from their files, the Reduce Motion check counted from
the furthest offset, and three comments.

## Left as they are, or for the owner

- **Staying is still kept in four places on each phone** (the library's
  overlay, the downloads' tidy-up and failure exemptions, the player's
  settling), and taking a catalog is written twice, `Library.take` and
  `CatalogStore.take`, line for line, without a shared case for what they
  write and in what order. The redesign both survey agents proposed (the
  download keeps what a downloaded reciter plays; `take` as a pure decision in
  the ports' core with cases) changes native behaviour on both phones and
  needs a refreshed catalog on a device to check: for a run with the phones
  at hand.
- **iOS may drop a background session's completion handler**: the sessions
  are made as the player starts, before `handleEvents` stores iOS's handler,
  and `urlSessionDidFinishEvents` finding none drops it. Remembering finished
  sessions could also answer a later wake early; it needs a device.
- **Android brings back a stopped download** if the app ends while its surahs
  move (`stopping` lives in memory), on mobile data, until the refused surah
  stops it again. A stop reason in Media3's index would keep it.
- **Android shows no download progress from Android 13** without
  `POST_NOTIFICATIONS`, which the app doesn't ask for: the owner's call.
- iOS keeps a download asked for a reciter the catalog lacks, and throws on
  an unknown `when`; Android ignores the first and takes the second as "now".
  Starting one download clears every reciter's failures (iOS) or mismatches
  and held-back files (Android).
- **Why the player stopped is worked out by the screens** (`stopped.ts`): a
  link to a reciter the catalog lacks, while playing offline, shows the
  "needs a connection" note. `useAddress` knowing it opened a link, or the
  rules saying why they didn't play, would end the guessing; the second
  changes the contract.
- **The web player tells a change by identity**, the phones by value, and
  `step` returns a new state for `interrupted` while paused and the same
  sleep set again: the web saves and renders for nothing.
- iOS writes "plays with no connection" twice in `Player.swift`, from two
  sources: the rules' closure is made before the player exists, and the
  screens' list reads each folder once for 114 surahs.
- Android compares the connection as a bare string in seven places.
- Keeping a view from screen readers and the keyboard is written four ways
  (the page under a sheet, the top bar's faces, the dial, the sheet); the
  ring's spoken line differs by platform (the web's includes the clock); the
  reciter picker joins its spoken parts by hand; Menu keeps its own 2 s note.
- The launch screen's colours in `app.config.ts` copy two of `SKIES`, which
  Expo's config loader can't load (`zones.json`'s import attributes).
- Nothing checks the committed icons, surah pictures, grain, zones or Quran
  text against their scripts; run again, all but `zones.json` (prettier's
  form of the script's) come out byte for byte.
- `title` in every `packages/quran/text/NNN.json` is read only by the
  extract's test; the DigitalKhatt commit is pinned twice (font and text);
  `extract.ts` names a surah's file apart from the loader's `fileOf`.
- The Kotlin tests read JSON with the JVM's org.json, which turns away what
  Android's coerces, so the `text()` guard can't fail a test there.
- "2 GB" in the Downloads note copies the players' cache limit.
- The not-found page writes its own opening tag beside `withHead`.
- An Arabic version number takes the decimal separator (٠٫١٫٠).

## Result

- `bun run check`: typecheck and 337 tests pass (333 at the start); prettier
  is clean; `bun run web:build` writes the same 12 pages, 2 not-found pages
  and 303 files, and `site.json` byte for byte.
- Playwright on the dev server: 42 runs pass and 8 are skipped (the new
  check on both projects); the hosting checks: 20 pass, 2 are skipped; the
  live check passes against the release under `wrangler dev`.
- Kotlin: 83 tests (the 64 shared cases, 6 catalog, 5 filling, 5 waiting, and
  the 3 staying lists, each running every case). Swift: 12 tests, the shared
  cases with the two new broken ones among them. Both fail on a changed staying
  case.
- Prebuild writes the same Android and iOS projects. The icons, launch
  pictures, notification icons, favicons and surah pictures come out of their
  scripts byte for byte.
- On the iOS Simulator, a Debug build with this branch's Swift: the listen
  page on first launch, the dial read as before by VoiceOver's tree, and an
  ayat page opened by a link, drawn and lit.
- Lines (code and tests), all but the catalog builder: code 12,930 before and
  12,946 after; tests 3,600 and 3,733, of which the staying cases' JSON is 61
  and the new Playwright check 23.
- The import graph: the worker's `site.ts` sits under the Worker, the release
  and the live check; the ayat page no longer imports `@bisawt/quran`, which
  only the blocks read; the pictures' scripts import `canvaskit.ts`,
  `pages.ts` and `sky.ts`, not the other way.

# Run 2: the whole app

The second of the three runs over the whole app before the car, with both
additions, from `feat/v1` at `a06dbee` (run 1 merged). It took up what run 1
left for want of the phones (the Mac's simulator and emulator were at hand
this time), what an independent review of run 1 found, the special cases run
1 left, and what three survey agents found across the screens, the site and
scripts, and the packages. `scripts/catalog/` was left alone.

## Baseline

- `bun run check`: typecheck and 337 tests pass; prettier is clean.
- Kotlin: 83 tests (the 64 shared cases, 6 catalog, 5 filling, 5 waiting, 3
  staying lists).

## The problems

### Hidden links

- Each phone kept its catalog and what stays through it in two files,
  `catalog.json` and `staying.json`, written one after the other, and took a
  refreshed catalog for the session whether or not it could keep it. Four
  fixes (`70ab78f`, `bb2fbeb`, `7c95aac`, `d566aea`) ordered and retried the
  writes, and the review found what was still open: once nobody stayed any
  more, `staying.json` went first and a catalog the phone hadn't kept was
  never tried again in the session (`Library.swift:110-113`,
  `CatalogStore.kt:108-111`), so the next launch read the catalog before and
  the downloads' tidy-up removed a reciter's new files (iOS) or fetched his
  old ones again (Android). Writing the catalog first, as the review asked,
  doesn't close it: either order leaves the next launch reading a catalog
  other than the one played. A bug, below.
- The downloads wrote "a downloaded reciter keeps the files of both
  catalogs" by hand: iOS's tidy-up and its move of a stopped download into
  the cache, Android's removal and its lookup of a download's surah.
- `stopped.ts` told a link's move from the player's own by comparing the
  address's reciter with the one playing, a copy of `useAddress`'s rule for
  where a link sends the player that missed the voice standing in for an
  unlisted reciter. A bug, below.
- The web player made a second `Recordings` beside the player's own
  (`index.web.ts:37-43`), with its own surah lookup and "the web streams
  only", read only for the first state.
- `PageName` and `ThemeName` were written beside `PAGES` and `THEMES`.
- `DOCUMENT_START` lived in the Worker's request handler, and the release
  imported it from there; a language's text direction was worked out in the
  Worker and again in the app's layout.
- The dial's lens points 6.37 and 0.5/0.51 were where `scaleAt` and the mark
  turn, worked out by hand; its English names and the listen page's top bar
  copied Inter's family and the buttons' 44 px.
- The rules had branches no shared case reached, so a port could drop one and
  pass: playing the surah already playing, a step on past An-Nas, a seek
  while paused after a timer ran out, a surah's end with a timer running, a
  kept place past its surah's last ayah (written three ways).
- The alignment test's `locate.py`, `mp3quran_v4.py` and `qua_timings.py`
  read the builder's cache as laid out on 9 December, which round 4 changed;
  nothing said so.

### Needless links

- The web player told the screens of a new state by identity, the phones by
  value: an interruption while paused, or the same sleep set again, saved
  and drew again for nothing.

### Surplus

- `Section`, `PageText`, `Palette`, `Place`, `Day` and `StringKey` exported
  for their own files; `api.ts`'s re-export of the rules' `Event` and
  `State`; `pageAt`'s language for an unlisted reciter's address.

### Special cases

- Goes: Android's connection as a bare string compared in seven places; the
  `stopping` set Android held in memory only (a bug, below); `staying.json`'s
  own write, delete and retry (`keptJson`, `forget`); hiding a view written
  four ways (the page under a sheet, a falling sheet, the top bar's faded
  face, the dial under the ayat).
- Kept, the system's: the web asking every five seconds for a surah's text
  that didn't load (no other signal says the connection is back), now said
  once to the console; the failed setting dropped from what is kept; the top
  bar's buttons taking themselves out of the Tab order, which on Android also
  rules a hardware keyboard, where a hidden view doesn't.

### Comments

- False: the text page's "title over a back arrow"; "Without Skia the web
  keeps its plain text" said of the phones too; the alignment test's
  scripts, by omission.

### Tests

- "A share put away copies nothing" looked for the note right after the tap,
  before a copy could show it: it couldn't fail.

## The fixes

- **A phone keeps its catalog and who stays through it in one file, and takes
  a catalog, or a change in who stays, only once it is written.** A refresh
  it can't keep is fetched again when the connection comes back; a reciter
  who can take his new files tries again as the next surah lands or the
  player next starts. What the next launch reads is what the phone last
  played from our storage, so the write order, the retry and `keptJson` go.
  - The two files, their order, `forget`, `keptJson`, and the review's
    finding.
- **The library and the catalog store give a reciter's recordings in both
  catalogs** (`recordings`), and the downloads ask for them.
- **Where a link sends the player is one function** (`playedAt`, beside the
  address rules), which `useAddress` and the stop note both read.
- **The web player compares states by value and gives the catalog as the
  rules read it** (`recordingsOf`); the web side builds its source once.
- **One `hidden()`** hides a view from screen readers everywhere, and on the
  web from the keyboard and the mouse with `inert`; the dial no longer takes
  itself out of the Tab order.
- **Android's connection is an enum**, as on iOS.
- **The lists give their types**; `DOCUMENT_START` sits in `site.ts`;
  `dirOf` in `i18n.ts`; the dial's lens points are named beside its curves,
  its font and the bar's height taken from `fonts.ts` and `BAR_BUTTON`.
- **Five shared cases** for the uncovered branches; each fails with its
  branch removed.
- **Comments, docs and the share check** as listed.

## Bugs the checks found

Each in its own commit:

- **A catalog the phone couldn't keep could cost a reciter his new files**
  at the next launch (the review's finding), above.
- **iOS could drop what a background download's wake waits on**: the
  completion handler was stored on the downloads' queue after `Player.shared`
  had made the sessions, which may deliver their events and finish first; it
  was then never called. It is held as iOS hands it over, and a session whose
  events finish with no handler waiting is remembered, so the handler is
  called at once when it comes (the app's module can start the player
  first).
- **Android carried on a download it had stopped** if the player ended
  while the arrived surahs moved to the cache: the reciters stopping lived
  in memory, and his arrived surahs still in Media3's index read as a
  download to carry on, on mobile data too. They are kept with the downloads'
  other settings before anything moves, until the reciter's last download is
  removed; a cut-short move ends at the next start, and a start's retry of
  failed surahs leaves a stopping reciter's alone.
- **A link to a reciter the catalog doesn't list yet said its surah needed a
  connection**, when the player was playing offline. (The first fix took the
  voice after the move as the stand-in, which silenced the note for a voice
  picked while such a link's address showed; it is the voice before.)
- **The web stopped showing changes where the browser refuses the page its
  storage**: the reads were guarded, the writes threw after the player had
  taken the change, so a timer set while paused never showed. A Playwright
  check refuses the storage; it fails without the fix.
- **A failed setting of a surah failed for good** since run 1 dropped the
  line that forgot it (`3520b18`).
- **The listen page offline warned every five seconds** since run 1 gave the
  head start the ayat page's retry.
- **The web's lock screen kept a reciter's old name** after a refreshed
  catalog renamed him, once the player told changes by value (this run's
  own regression, found by its review).

## Check: a review of each half

Two fresh subagents read this run's diff, one the native players, one the
rest. Theirs, done: the stand-in voice above; the Media Session above; the
release's not-found page still working out its direction; the share check
passing over plain http on another machine, where a page has no clipboard;
Android clearing a stop's mark before Media3 removed his surahs, and its
retry and recheck adding a stopping reciter's surahs again; iOS's module
starting the player before iOS hands the handler over. Theirs, said here:
the value comparison and `hidden()` change small things on the web, under
`refactor:`: the web saves and draws less, and a hidden view's control
loses the keyboard's focus at once (to the page) rather than as the code
moves it, and a falling sheet can't be reached; the e2e checks of where the
focus lands pass. A warning said once per surah is said again for a surah
left and come back to. And for the owner, below: a catalog that an app
update ships before the phone fetched it from our storage.

## Check: the phones

On the Mac, against a local stand-in for the bucket (`serve-test/` in the
Mac's folder) serving three catalogs that each give a downloaded reciter
(Hudhaifi) one new file, refusing a file on request:

- iOS Simulator, a Release build of this branch: Hudhaifi downloaded whole
  (114 files); a new catalog kept him on his surahs, in one kept file, while
  the server refused his new file three times; his new file landing while the
  phone couldn't write (the folder made read-only) left him on his surahs and
  both files on the phone, with "catalog not kept" logged; writable again,
  the next launch took the new file and removed the old one. A third catalog
  served while the phone couldn't write wasn't taken (none of its files was
  asked for), and was at the next launch. The background wake couldn't be
  shown: the simulator went on downloading after the app ended but didn't
  wake it within minutes.
- Android emulator, a Release build of this branch made debuggable to read
  its files: the same walk through the three catalogs, read from Media3's
  index and the kept file, came out the same, and an earlier install's
  catalog.json in the old form was passed over for the bundled catalog. A
  stop the player's end cut short, seeded as the kept mark over Hudhaifi's
  114 finished surahs, ended at the next start: they left the index for the
  2 GB of surahs played (881 MB moved), the mark cleared, and nothing was
  fetched again. A reciter whose every file the server refused stopped after
  Media3's retries, and his row offered the download again. Rebuilt after
  the review's Android follow-up: a reciter whose tenth surah the server
  refused stopped with nine in, which moved to the surahs played (323 MB)
  as the index emptied, the mark cleared once his last download was gone,
  and nothing was fetched after; a mark left with no download cleared at the
  next start.

## Left as they are, or for the owner

- **Staying still takes four steps on each phone**, the library's overlay,
  the downloads' tidy-up and failure exemption, and the player's settling,
  as the requirement has four moments: what plays, what stays on the phone,
  a new file that can't be fetched, and the last new file landing. Each now
  reads the library's one answer (`recordings`, the kept file), and the
  rules for who stays and which failure he stays through are the shared
  cases'. The redesign run 1 noted, the download keeping what a reciter
  plays, would move the overlay into each phone's downloads for no fewer
  steps.
- **Why the player stopped is still worked out by the screens**: the note
  reads the move and the address, now through the address hook's own rule.
  The rules saying why they didn't play would end the guessing and change
  the contract on three ports.
- **Two readers of a surah's address**: `pageAt` (the Worker, the titles)
  answers 404 to what `surahPathOf` (the address hook) forgives on purpose,
  an ayah the surah lacks or a reciter id the catalog's rule refuses, so a
  hand-edited link still opens its surah on a phone. Both build on
  `surahOfSlug` and `paths`; making them one would change one side.
- **iOS's background wake is fixed by reading, not seen**: the simulator
  didn't wake the app for the finished downloads within minutes. A reciter
  removed while his downloads finished with the app closed leaves their
  files until the next launch's tidy-up, as before this run.
- **A phone with the two files from before** starts from the catalog the
  app ships (today the bucket's) and fetches nothing new; a `staying.json`
  left on a development phone is never read.
- **An app update whose shipped catalog gives a downloaded reciter new
  files**, on a phone that never kept a catalog because our storage's
  matched the one shipped, starts with nobody staying: iOS's tidy-up removes
  his old files, Android fetches the new ones, as before this run. Keeping
  the shipped catalog at the first launch would carry staying across
  updates, at the cost of playing that kept catalog, not the newer shipped
  one, until our storage is reached. For the owner.
- The checks still sleep where they wait for the dial's four seconds (they
  say so) and the hosting check's one second for a link that mustn't be
  rewritten; Playwright can't import `RETURN_MS`, which motion.ts keeps with
  React Native.
- The deploy's "message = full SHA" is the workflow's and the doc's to pass;
  the Quran text and site scripts take `REPO` and `CATALOG_FILE` from the
  builder's `paths.ts` (round 4's folder); the icons check loops over one
  document; the web flag is written in seven files and `rtl={lang === "ar"}`
  in five; search's fade passes its own 220 ms; `setSurah` is kept by surah
  while it sets the blocks it's given.

## Result

- `bun run check`: typecheck and 345 tests pass (337 at the start); prettier
  is clean; `bun run web:build` writes the same 12 pages, 2 not-found pages
  and 303 files.
- Playwright on the dev server: 44 runs pass and 8 are skipped (the new
  storage check on both projects); the hosting checks: 20 pass, 2 are
  skipped. The storage check and the share check each fail with the code
  they guard put back.
- Kotlin: 88 tests (the 69 shared cases and launches, 6 catalog, 5 filling,
  5 waiting, 3 staying lists). Swift: 12 tests, the 64 rule cases and 5
  launches among them. Each new case fails with its branch removed.
- The phones, above.
- Lines, all but the catalog builder (`.ts`, `.tsx`, `.swift`, `.kt`, `.py`
  and the shared cases' JSON; tests are the unit, Swift, Kotlin and
  Playwright files): code 13,679 before and 13,787 after, tests 3,685 and
  3,785. Most of the code added is the fixes and what they say: Android's
  kept stop, iOS's handler either way round, the web's storage guard and the
  link rule; the tests added are the five cases (38), the storage check
  (17), the lock screen's and the share check's.
- The contract: `api.ts` no longer re-exports the rules' types (nothing read
  them there); `cases.json` has five more cases and no changed rule; the
  native module is unchanged. Each phone's `catalog.json` now holds the
  catalog as a string with who stays through it.

# Run 3: the whole app

The last of the three runs over the whole app before the car, with both
additions, from `feat/v1` at `125c2e0` (run 2 and its review merged). It
carried out the lead's decision on the question run 2 left for the owner,
weighed the four nits the review of run 2 left, took up what three survey
agents found across the native players, the screens and packages, and the
site and scripts, and checked the whole app on the Mac's simulator and
emulator. `scripts/catalog/` was left alone.

## Baseline

- `bun run check`: typecheck and 345 tests pass; prettier is clean.
- Playwright on the dev server: 44 runs pass and 8 are skipped; the hosting
  checks: 20 pass, 2 are skipped.
- Kotlin: 88 tests. Swift: 12 tests.

## The problems

### Hidden links

- A phone kept a catalog only once it fetched one from our storage that
  differed from the copy the app ships (`Library.swift:43-53`,
  `CatalogStore.kt:53-57`), so whether an app update's copy replaced the one
  played hung on whether our storage had ever changed. A bug, below.
- Android said twice what a download keeps: the reciter's `recordings` for a
  removal and a download's surah, and `files()`, every file either catalog
  names, for what a new catalog removes (`Downloads.catalogChanged`). The two
  agree only while no reciter's file is another's.
- Android read a download's reciter back from its data by hand in eleven
  places, and named the settings file the place, the favourites and the
  downloads share in three classes.
- iOS named a surah's part and ranges files by hand beside `Files`; the
  downloads' tidy-up and the cache's eviction each read a file's checksum
  back by dropping its extension, so a change to how a file is named would
  have the tidy-up delete every download. Whether a surah is downloaded was
  asked three ways, one in the library; three tries were `< 3` and `>= 3`.
- iOS told the screens of a new catalog twice, as a new catalog and as a
  change of the surahs on the phone: a copy of the screens' store's rule
  that a new catalog is both (`src/player/index.ts`).
- The ⋯ sheet kept its own copy of the rules' test for a sleep timer that
  has run out (`Menu.tsx:118-128`, `index.ts:101`).
- The live check's page checks ran only after a deploy, and nothing ran them
  before it: a change they disagreed with, say how a page writes its
  canonical link, passed the hosting checks and failed once the site had
  changed.
- `dev-audio.ts` copied the bucket's address that `AUDIO_BASE` falls back to.

### Needless links

- The listen page took the downloads' status only to hand it to the
  Downloads sheet and to tell the ⋯ sheet whether to offer it, so each
  progress report (twice a second on iOS, each second on Android) drew the
  whole page again, dial and ayat included.

### Surplus

- `blend`, `Track`, `NativePlayer`, justify's `Feature`, and the Quran
  extract's `DIGITALKHATT`, `TEXT_DIR` and `QPC`, exported for their own
  files.

### Special cases

- Goes: playing an ayah, and a search result in the voice playing, skipped
  the check that a tap on the dial or the ring makes (a bug, below).
- Kept, the system's: keeping the shipped catalog at a launch with no
  record (the requirement); the screens' check before a tap that would play,
  now one function.

### Comments

- False: who starts each player (iOS also from the downloads it wakes the
  app for, Android also from the downloads' service); Android's "one
  writer" of the surahs played; `Locked` guarding only what the JavaScript
  thread reads; `Rules.swift` porting only `step`; the Worker's revalidate
  rule set on unchanging files, which is Cloudflare's own default.

### Tests

- The Swift cases applied a JSON Patch two ways: the staying cases passed
  the value whatever the operation.
- The web player's check that the same state tells nothing didn't check the
  state's identity, which is what React reads.

## The fixes

- **A phone keeps the catalog it plays from its first launch on**, as the
  lead decided: the first launch, or one whose kept file the app can't read,
  keeps the shipped catalog with nobody staying. After an app update the
  phone plays the catalog it kept until it reaches our storage, then takes
  what changed as before, and a downloaded reciter stays on his surahs while
  his new files come. No rule changed: who stays, the file he stays for and
  the catalog played with him are the staying cases' as before; what changed
  is when each phone writes its record, so no case was added.
  - The first problem above.
- **Every tap that would play the surah in hand goes through one check**
  (`playing` in `Listen.tsx`), which sends it or says why it can't play.
  The ayat read it as they're tapped, so they keep one tap and don't draw
  again each time what can play changes (the review's catch).
  - The skipped check.
- **Android's downloads ask a download's own reciter's recordings**, and
  `files()` goes; one accessor reads a download's reciter; `settings()` names
  the settings file.
- **iOS's `Files` names a surah's three files, reads the checksum back and
  says whether a surah is downloaded**; the downloads name their tries.
- **iOS tells a new catalog once.**
- **The Downloads sheet and the ⋯ sheet hear the downloads**, not the
  listen page.
- **The rules export `timerDone`**, which `step` and the ⋯ sheet read.
- **The hosting checks run the live check's page checks** against the
  release under `wrangler dev`, through Bun, as the live check is run
  (Playwright's loader can't read the catalog's JSON it imports). The
  recording it asks our storage for stays the live check's alone.
- **`config.ts` names `BUCKET`**, which `AUDIO_BASE` and the stand-in read.
- **The web player keeps its state when the rules give the same one**
  (the review's third nit, below).
- **Comments, surplus and the Swift patch** as listed.

## Bugs the checks found

Each in its own commit:

- **An app update could cost a downloaded reciter his files**, on a phone
  that had never kept a catalog because our storage's matched the one
  shipped: the update launched onto its own copy with nobody staying, and
  iOS's tidy-up removed his old files (Android fetched the new ones), so
  offline his surahs needed a connection. The lead's decision, above.
- **Tapping an ayah of a surah that can't play now did nothing and said
  nothing**, and a search result pairing a surah with the reciter playing
  skipped the check the same way; the lit ayah dipped as if it played. Now
  the note says the surah needs a connection, as the dial and the ring do.
- **Android backed up its kept catalog** (found by the review): the record
  was in `filesDir`, which Auto Backup restores to a new phone, while the
  surahs it says are on the phone are in `noBackupFilesDir` and don't come
  back; with a record on every phone from its first launch, a restored phone
  would start from an old catalog and a staying reciter with no files. It is
  in `noBackupFilesDir` now, as iOS keeps its own out of backups.

## The review of run 2: its nits

- **A "done" mark iOS never clears** (`Downloads.swift`): left. Apple's
  header for `URLSessionDidFinishEventsForBackgroundURLSession:` says the
  session delegate gets it after the app received
  `handleEventsForBackgroundURLSession`, so each mark is matched by its wake
  in the same process, and the marks live in memory only. A rule for a
  sequence iOS doesn't produce would be a special case of its own.
- **The whole catalog rewritten on the main thread at each change in who
  stays**: measured. The write is the cheap part (5 to 38 ms for 3.6 MB on
  the JVM); the time is the three JSON passes that work out the catalog
  played with a staying reciter (`surahsOf`, `withStaying`, `parseCatalog`,
  about 500 ms warm on the JVM). On the main thread, in the update check
  below: iOS Simulator 221 ms to start staying and 22 ms to stop; the
  Android emulator 1,186 ms and 118 ms. It happens only when a refreshed
  catalog changes a downloaded reciter's files, twice. Left, for the lead:
  the fix is the take's work off the main thread on both phones (who stays
  worked out on the main thread, the record built and written on the
  catalog's own thread, taken on the main thread only if nothing was taken
  meanwhile), a change to the staying flow's threading that wants its own
  check on both phones.
- **`state = next.state` when the values are the same** (`web.ts`): done.
- **An old-format `catalog.json` and a leftover `staying.json`**: the first
  is now replaced at the first launch of a build with this run's fix, since
  it can't be read as a record and the shipped catalog is kept in its place.
  `staying.json`, on the development phones that had one, is never read and
  is left: deleting it would be code for those phones alone.

## Check: a review of the run

A fresh subagent read this run's diff, commit by commit, and walked the
first-launch fix through a first launch, a kept file in the old form, an app
update offline then online, and a disk that can't be written. It found no
bug in twelve of the commits. Theirs, done: the ayat drawing again with each
change in what can play, and the backed-up record, above. Theirs, said
here: removing `files()` removes a download in two cases it was kept before,
a reciter renamed with his files' paths kept, and a file one reciter shares
with another; neither is in the catalog the builder writes. And for the
lead, below: an app update whose catalog check refuses an entry the kept
catalog has.

## Check: the phones

On the Mac, Release builds of this branch (with two timing logs added to the
Mac's copy only), against the stand-in bucket of run 2 serving two catalogs:
`a`, the catalog the app ships, and `b`, which gives Hudhaifi a new
Al-Fatiha (another recording's whole entry, 0:51 against his 1:02). Build B
is build A with `b` as its shipped catalog, installed over A.

- iOS Simulator, in Arabic: A's first launch kept `a` with nobody staying
  (21 ms). With Hudhaifi downloaded (114 files) and the stand-in stopped
  (the simulator follows the Mac's network, so it can't go offline), B
  launched on the kept `a`, his old Al-Fatiha still on the phone, and played
  it ("0:05 of 1:02"). The stand-in back, serving `b`: the catalog was taken
  with him staying, his new file came in a moment later, he took it, and his
  old file went; Al-Fatiha then showed 0:51.
- Android emulator, in English: the same, offline in airplane mode: the
  first launch kept `a` (104 ms); B launched on the kept `a`, the picker
  showed only Hudhaifi able to play Al-Fatiha, and it played from the phone.
  Back online, with his new file held back 30 s by the stand-in, the kept
  record was `b` with him staying on his surahs; once the file was in, `b`
  with nobody staying, his old Al-Fatiha gone from Media3's index and the
  new one in, and the player went on into Al-Baqarah from the phone.
- The whole app. Android in English: the listen page and the dial, the
  ayat page lit and following, the ⋯ sheet (the sleep timer and its cancel,
  Light, Downloads, Share), the reciter picker offline, search (a pair
  played); in Arabic: the listen page, the ayat page, the ⋯ sheet, Downloads
  and About; the icon in the app drawer. iOS in Arabic: the listen page, the
  ayat page lit and following, the picker, the ⋯ sheet (Dark, the sleep
  timer, About), the icon on the home screen; in English: the dial (a browse
  glides back), search (a pair played), Share with its link's preview. On
  Android, offline: Al-Ikhlas played on into Al-Falaq, fetched ahead, which
  ended into An-Nas, opened paused and dimmed; tapping the ring and tapping
  one of its ayat each said "An-Nas needs an internet connection" (the
  second is this run's fix). Android brought back An-Nas's ayat page after
  its process was killed in the background. Nothing looked or behaved
  wrong. Screenshots: `~/.cache/bisawt/shots/untangle-3/`.

## Left as they are, or for the owner

- **The staying take's main-thread time**, above: for the lead.
- **An app update whose catalog check is stricter** (the review's): a
  launch reads the kept catalog with the new app's `parseCatalog`, which
  leaves out a reciter it finds broken, and iOS's tidy-up at that launch
  removes every file of a downloaded reciter neither catalog lists, offline
  too; he downloads again once our storage gives a catalog with him. Android
  keeps his downloads until a fetched catalog says he's gone. This was so
  before for a phone that had fetched a catalog; keeping one from the first
  launch makes it every phone's. A check added to the catalog wants either
  the shipped copy's entry for a reciter the kept catalog loses, or a tidy-up
  that waits for a fetched catalog: for the lead, with the first such check.
- **The ring and the page before a surah's first word**: with the player at
  the start of a surah whose basmala begins after 0 ms (most do, by a few
  tens of ms), the ring says "Ayah 1 of N" while the ayat page lights the
  basmala. Whether the ring should say "Basmala" there is the owner's call;
  the web check expects "Ayah 1".
- **Android's Downloads sheet counts a download for every reciter whose
  surah has its file**, by file: a test catalog that gave Hudhaifi another
  reciter's file showed that reciter at 0%. The catalog's files are each a
  reciter's own (`<reciter>/<surah>.<hash>.mp3`), so it can't happen.
- The staying overlay that can't be read falls back to the fetched catalog
  in `take` on both phones; both catalogs parsed before, so it can't fail.
  iOS passes the staying surahs as JSON `Data`, Android as a map; both are
  small.
- The web lock screen takes its language from the page's `lang`, which the
  Worker writes into a released page; on the dev server it can be Arabic on
  an English page until the next event.
- The Playwright checks keep off the bucket by `AUDIO_BASE` as their own
  process sees it; a dev server started with another address isn't kept off.
  Two sleeps in `web.spec.ts` (Skia kept off, 2 s; one of 1 s) and the
  release's origin read from the environment rather than the export stay.
- `spanOf` (the inverse of `ayahAt`) stays in `Ayat.tsx`; the alignment
  test's scripts stay as run 2 recorded them; the Worker refuses a page that
  doesn't start as the release checks it does.

## Result

- `bun run check`: typecheck and 345 tests pass, at every commit; prettier
  is clean; `bun run web:build` writes the same 12 pages, 2 not-found pages
  and 303 files.
- Playwright on the dev server: 44 runs pass and 8 are skipped; the hosting
  checks: 22 pass and 2 are skipped (the live check's on both projects),
  and the new one fails with the live check's canonical link changed. The
  web player's identity check fails without its fix.
- Kotlin: 88 tests. Swift: 12 tests.
- The phones, above. The two changes after the review (the ayat's one tap,
  Android's record out of backups) were checked by the type check, the e2e
  checks and Kotlin's build, not again on the phones.
- Lines, all but the catalog builder (as run 2 counted them): code 13,787
  before and 13,826 after, tests 3,785 and 3,804. Most of the code added is
  the first-launch keep and what it says on both phones, and `Files`'
  names; the tests added are the hosting check and the identity check.
- The contract: `api.ts`, the native module and `cases.json` are unchanged;
  `@bisawt/player` exports `timerDone`. A phone's `catalog.json` is now
  written at its first launch.

# After run 3: the staying take off the main thread, and the ring's basmala

A short round from `feat/v1` at `826c6a3` on what run 3 left for the lead and
the small items of its review. No rule and no case changed.

## The staying take

Run 3 measured the main thread held for a second on the Android emulator when
a refreshed catalog changes a downloaded reciter's files, and proposed working
out who stays on the main thread and the rest on the catalog's own thread,
taken only if nothing was taken meanwhile. Done a step further:

- **Each phone's catalog has a thread of its own** (`Library.queue`,
  `CatalogStore.worker`). A take works out who stays, builds the catalog played
  and writes the record there, then swaps the catalog in on the main thread,
  where the player reacts as before. The thread waits for the swap before its
  next take, so each take starts from the one before: nothing can be taken
  meanwhile, and no record is written from a catalog already replaced, which a
  dropped take would have left on the phone.
- **Who stays is worked out there too**: on Android it reads Media3's index of
  downloads, a lookup per surah, which run 3's proposal would have kept on the
  main thread (4 to 16 ms on the emulator).
- The guarantees hold as before: the record is written whole before the swap;
  a failed write swaps nothing; two takes never overlap; a reciter removed
  mid-stay is read as removed when his take runs; the overlay, and with it the
  timings of the surahs he stays on, is unchanged. Between the write and the
  swap, the downloads' tidy-up reads the catalog before, which keeps more
  files, not fewer.

Measured as run 3 did (Release builds with timing logs in the Mac's copy only,
Hudhaifi downloaded, the stand-in bucket giving him Alafasy's Al-Fatiha and
back), two runs each, the main thread held by the take (0 is under a
millisecond):

| | to start staying | to stop |
| --- | --- | --- |
| iOS Simulator, before | 205, 215 ms | 30, 31 ms |
| iOS Simulator, after | 0, 0 ms | 0, 0 ms |
| Android emulator, before | 1,039, 1,120 ms | 108, 99 ms |
| Android emulator, after | 0, 0 ms | 0, 0 ms |

The player's own reaction to a new catalog (the surah in hand loaded again if
its recording changed, the downloads and the screens told), which followed the
take before too, took 3 to 42 ms. Off the main thread the take now takes 0.2 to
0.3 s on the simulator and 1.5 to 2.3 s on the emulator, longer than on the
main thread while the app is starting.

On both phones, with the new file refused: the kept record had Hudhaifi
staying, he played his old Al-Fatiha from the phone (1:02 long), and his
download didn't stop. With the file let through: the record had nobody
staying, his old file was gone, and Al-Fatiha, in hand, was the new one (0:51
long), which iOS played from the phone. Screenshots: `~/.cache/bisawt/shots/polish/`.

## The ring and the page before a surah's first word

The ring's line said "Ayah 1" at a surah's start while the ayat page lit the
basmala, for the many recordings whose basmala starts a few milliseconds in.
As the lead asked, the line follows the page: it names the block `litBlock`
lights, so before the recitation reaches anything it says the basmala where the
recording says one, and ayah 1 where it doesn't, in both languages and to
screen readers. The checks that took the ring's ayah count at a surah's start
for the surah read it off the dial now.

## Small items

- The ⋯ sheet asks the platform whether to offer Downloads, rather than
  `useDownloads`, which drew it again with each progress report.
- The hosting check's Bun child loads no `.env` file and stops after 30 s.
- Android tells the screens at once when the player starts holding a surah to
  play offline, as iOS does; a tap on one of its ayat was refused for up to
  half a second.

## Left

- A launch still reads the kept catalog, and builds the one played with a
  staying reciter, on the thread that starts the player; that is the launch's
  cost, not a refresh's.

## Result

- `bun run check`: typecheck and 345 tests pass, at every commit; prettier is
  clean; `bun run web:build` writes the same 12 pages, 2 not-found pages and
  303 files.
- Playwright on the dev server: 46 runs pass and 8 are skipped; the hosting
  checks: 22 pass and 2 are skipped.
- Kotlin: 88 tests. Swift: 12 tests.
- The contract: `api.ts`, the native module and `cases.json` are unchanged.

# Run 4: the ayat page's text

The `untangle-codebase` skill with both additions (Comments and Tests), from
`feat/v1` at `56abbbf`, on the code the ayat page's text touches, after the
owner saw it restructure on the mobile web: `@bisawt/justify`, `@bisawt/quran`'s
loading and its text files' widths, `scripts/quran/extract.ts`,
`apps/app/src/ayat/`, the head start in the listen page, and their docs. The
four commits before it (`9a4b574`, `8d113f5`, `81ad31f`, `56abbbf`) set the
web's plain text in the lines the drawing will have, kept every ayah's word
widths with the text, and swapped the drawing in within one frame; this run
untangles what they left.

## Baseline

- `bun run check`: typecheck and 349 tests pass.
- The lead's frame scripts against the dev server: every block as tall plain as
  drawn and no plain line past the column, in Chromium and WebKit, for Al-Kahf
  and Al-Baqarah at 390 px and Al-Kahf at 1440; the swap in one frame with no
  blank or faded frame, the lit ayah moving 0 px in Chromium and 1 px in
  WebKit. A variant that holds Skia back 4 s, so the reader is surely browsing
  when it comes (the lead's browse case raced it once): the ayah in the middle
  of the screen moves 0 px in Chromium, 1 px in WebKit.
- Release builds with timing logs, in the Mac's copy only, on the iOS
  Simulator and the Android emulator, and the same logs in desktop Chromium
  (below).

## The problems

### Hidden links

- The widths each surah's text file keeps were made in `extract.ts` (HarfBuzz
  at 1000 px, `widthsOf`'s two lists), read by justify's `wordsAt` as a bare
  pair of lists with a comment saying how the script made them, and typed
  again in `@bisawt/quran` (`Widths` in `loader.ts`, with its own note on the
  units).
- Justifying started from those widths, HarfBuzz's scaled in doubles, and
  measured each stretch with Skia, in 32-bit floats, and kept a stretch when
  the word's width changed. A bug, below.
- A block's height was written three ways: the drawing's `(lines - 1) * pitch +
  lineHeight` (`draw.tsx:29`), its canvases' the same again (`:63-65`), and the
  plain text's padding of `(MADINA_LINE - PITCH) / 2` em around lines `PITCH`
  tall (`Ayat.tsx:570-572`). The two agreed because the sums did.
- The page knew where its blocks lay from two sources: the drawing's heights,
  and before it the browser's layout of the plain text, reported by each
  block's `onLayout` into `laid` (`Ayat.tsx:149,157,503,540`). The plain text
  is set in the drawing's lines and heights, so the two always agree; yet the
  swap mapped the middle ayah from one to the other (`kept`, `:282-289`) and
  placed the page again (`:274-279`).
- Which lines are justified was decided twice: justify's `justifyLine` kept a
  line of one word at its natural width, which the drawing centres, and the
  plain text set every line but an ayah's last across. A bug, below.
- A drawing's size was a string (`Drawn.size`) beside its text size, its width
  not kept on its own; the page gave its blocks the window's column while a
  drawing of another size still showed. A bug, below.

### Needless links

- `measureWords`, `UNITS_PER_EM` and `naturalLine` were exported from justify's
  main entry, which the app bundles, for the script and the tests.
- A block took its text and widths only so its plain text could break its own
  lines, the lines the page now needs for its geometry.
- `SetAhead` sat in the ayat's place on the listen page and repeated the
  page's sizing (column, text size, ink) to fill the caches the page reads.
  What it saves is New Madina loaded into Skia, which no size changes (below).

### Surplus

- The column passed as 0 until the page had a width (`useDrawing` draws
  nothing without one); the drawing in the frame loop's check (the page has a
  place for the lit ayah only with a drawing or the web's plain text); an
  initial state always null; `size` in an effect's dependencies beside the two
  numbers it was made of; `lineBreaks` exported for a test.

### Special cases

- Goes: the swap's `web && m.placed && was === null` branch and `kept()`;
  `reach`'s `if (!drawing) return`, which made the swap call it; `onLayout`
  passed only while the plain text shows; `justifyLine`'s own check for a line
  of one word, now the rule both ask.
- Kept, the platforms': the raster painted in a layout effect (the swap's one
  frame needs it painted before the browser shows it); a touch kept the
  button's; the plain text unhinted and unwrapped; the phones' old drawing kept
  until it fades and the web's dropped at once; Skia's 0.01 px space.

### Comments

- `SetAhead`'s said it set the surah at its width, and `setSurah`'s that kept
  settings spare another ink's justifying; measuring ended with the kept
  widths. `useDrawing`'s said the phones always have Skia, of a catch that a
  font failing to load would also reach.
- `docs/plan.md` said the pages built ahead of time show the ayat as plain
  text, in "the released DigitalKhatt font", that Skia loads only on the ayat
  page, and that justifying was still to be timed in the app.

### Tests

- `extract.test.ts` checked justify's measuring again, kerning included, as
  justify's tests do.
- Justify's "measured once in the font's units are those measured at each
  size" compared HarfBuzz's scaled sum with HarfBuzz's own: it could not fail.
  What the app relies on, that Skia measures what the kept widths say, was
  checked nowhere.
- The layout test pinned the breaks both the plain text and the drawing share,
  not the plain text's lines.

## The fixes

- **Justify keeps an ayah's word widths both ways**: `Widths` and `wordsAt`
  beside each other, `widthsInUnits` (HarfBuzz, Node only) to make them; the
  script calls it, `@bisawt/quran` types its text with it (a type dependency
  on justify, the direction the data goes). `measureWords`, `UNITS_PER_EM` and
  `naturalLine` leave the main entry. `bun run quran:extract` writes
  `packages/quran/text/` byte for byte as before.
  - The three spellings of the widths; the exports; the extract's duplicate
    test.
- **A block's height is written once** (`pitch.ts`: `PITCH`, `blockHeight`),
  for the drawing, its canvases and the plain text, which centres its lines in
  it. The same floats as before; every plain line within 0.003 px of where it
  sat.
  - The three heights.
- **The page is placed by its lines' geometry, plain or drawn**: it works out
  the plain text's lines itself (`plainLines`) and their heights as the
  drawing's, so it knows where every block lies as soon as the text is there,
  whichever shows. Only a drawing of another size (the phones', after the old
  one fades) places the page again.
  - `laid` and `onLayout`; `kept()` and the re-placing; `reach` doing nothing
    before the drawing.
- **Justify says which lines it justifies** (`justifies`); `setLines` and the
  plain text both ask it.
  - The plain text's copy of the rule.
- **A drawing carries its column width and text size** (`Drawn`), and the page
  is set at both while it shows.
  - The size string; the blocks in the window's column under an old drawing.
- **The head start loads only what it measurably buys** (`LoadAhead`): New
  Madina on the phones, the surah's text on the web, through the page's own
  loader. It no longer takes a place on the page or reads the theme.
  - `SetAhead`'s copy of the page's sizing; its false comment.
- **An ayah's block and its plain text have a file of their own**
  (`Block.tsx`), moved as they were: `Ayat.tsx` (596 lines, 459 after) is the
  page's motion.
- **Comments, docs and tests** as listed: the extract's test now measures
  Al-Kahf 1, 15 and 110 with CanvasKit, as `skia.ts` does, at 25, 28 and 50 px,
  and expects the kept widths within a fiftieth of a pixel (they come within
  0.005 px a word, 0.01 px a gap; scaling by a thousandth more fails it); the
  layout test reads the plain text's lines.

## Bugs the checks found

Each in its own commit:

- **The web painted every one-line ayah a pixel taller than its box**, and the
  browser squeezed it back: at 25 px a line is 55 px, which floating point
  makes 55.00000000000001, and the raster's size was rounded up (111 pixels for
  110 at 2x, 166 for 165 at 3x). Rounded now; a Playwright check reads Al-
  Ikhlas's rasters against their boxes and fails on the phone without the fix.
- **Justifying left DigitalKhatt's rules in some lines** (from `81ad31f`): a
  stretch that changed nothing counted as one, as the two engines' widths of
  the same word differ in the last bits, and a word so marked was barred from
  the other kinds of kashida. With a 32-bit shaper standing in for Skia, 34 of
  2,904 lines of Al-Baqarah, Al-Kahf and Ya-Sin came out otherwise. A word now
  takes the shaper's width before its first stretch; a test fails without it.
  The first 17 lines of Al-Kahf justify in 7.4 to 7.6 ms in desktop Chromium
  (6.4 to 7.1 before).
- **The plain text set a lone word at the line's start**, the right edge, where
  the drawing centres it, so it moved when the drawing came: on the web only in
  a column under about 200 px (Al-Imran 17 first); at twice the text size on a
  phone's column Al-Baqarah has 61 such lines, which the phones only draw.
- **On a phone, a new size put the old drawing in a column of the new width**
  for the 150 ms it fades out: off-centre, or past the edge. Argued from the
  code; the web drops a drawing of another size at once.
- **After a new size while the page was browsed, the ayat in view stayed
  empty** on the web, until the next scroll or the return 4 s later: this
  run's placing by the geometry had dropped the swap's call that worked out
  which blocks are near the screen. It is worked out again whenever the
  geometry changes; a Playwright check widens a phone's window while browsing
  Al-Baqarah 100 and fails without the fix.

## The lead's questions

- **`SetAhead`**: measured in Release builds with timing logs. On the iOS
  Simulator it loaded New Madina into Skia at launch, 63 to 103 ms of the JS
  thread (11 to 18 ms reading the file), then Skia's text at the size, 5 to 9
  ms, and broke Al-Baqarah's lines in 2 ms; on the Android emulator 13 ms, 3
  and 1.4. The ayat page opened after it with all of that ready. So it still
  buys the font, which no size changes, and 5 to 11 ms that depend on the
  page's size; `LoadAhead` keeps the first and pays the second when the page
  opens, no longer again with each surah the listen page plays on to.
- **`measureWords` and the Skia shaper**: `measureWords` stays the definition
  of an ayah's words (widths and kerned gaps); it is justify's own now, used by
  `widthsInUnits` and the tests. The `Shaper` measures what justification
  stretches, as its comment and `skia.ts`' say; it also measures a word before
  its first stretch now (the bug above).
- **`setSurah`'s kept settings**: still worth it, and the plan asks for it
  ("keep the results"). The lines it keeps justified are what a new ink or the
  page opened again would justify again: the first screen's 17 lines take 2.5
  ms on the simulator, 3.7 on the emulator, 6 to 9 in desktop Chromium; with
  the setting kept, 0 (a new ink then costs only painting, 4 to 8 ms).
- **The swap's re-placing**: dead. With it skipped and only the blocks near
  the screen worked out, the frame traces showed the swap in one frame, the lit
  ayah and the middle ayah moving 0 px in both engines, browsing included, where
  the re-placing moved them 1 px in WebKit. The page now places itself by the
  lines' geometry, so there is nothing to re-place.
- **`Ayat.tsx`**: the block and its plain text separate cleanly
  (`Block.tsx`, 130 lines), as above.

## Check: three reviews

Two fresh subagents read the code after the first fixes, one on the packages
and the script, one on the ayat page; a third read the round's diff after the
second fixes. From them: the justification bug, the copied rule for justified
lines (both found it), the test that couldn't fail, the plan's false
sentences, the phones' resize, the narrower head start and the surplus above;
from the third, the browsing regression, the plain text set again at every
width of a wide window, the head start's unhandled font error, the size check
written twice (`sameSize`) and two comments with the old rule. What they
raised that stays is below.

## Left as they are, or for the owner

- **Which text an ayah's widths measure** (the ayah with its end mark, the
  basmala without) is written in `extract.ts` and in `blocksOf`. A mismatch
  would give NaN lines; the tests catch it (every ayah's word count, four
  surahs' widths against the font, Al-Kahf's against Skia).
- `useDrawing` decides that the web drops a drawing of another size and the
  phones keep it; the page handles the phones' fade. One caller now; kept with
  its comment.
- `draw.tsx` branches on the platform (rasters on the web, canvases on the
  phones) in one file rather than a `draw.web.tsx`; the two share the setting,
  the paragraphs and the heights.
- Vite warns on every test run about `text.ts`' dynamic import (the file's name
  comes whole from `fileOf`); it loads fine. Quieting it means the loader
  taking surah numbers.
- `DrawnLine.width` (round 1's), `Line.width` read only by justify's tests,
  `QuranText` exported with the function that takes it, Metro's `keys()` typed
  but not called; `fileOf` beside `surahFile` and the unread `title` (run 1).
- **A phone's size changed and back within the 150 ms fade** (the third
  review's, from before this run): the old drawing's fade-out goes on to 0
  after its effect is cleaned up, the drawing of the first size comes back at
  once without a new shape, so nothing places the page or fades it in, and the
  ayat stay invisible until the next surah or size. The fix stops the fade in
  the cleanup and places the page again, which has to agree with the far
  return's own fade on the same value; for the lead, with the phones at hand.
  Fixed after the run (`6fa827a`): the cut-short fade's cleanup fades the page
  back in, so no placing is needed; a drawing of a third size fades it out
  again from there.
- On the phones `LoadAhead` also works out the playing surah's blocks, which
  are always at hand there (under a millisecond), to keep one loader; New
  Madina failing to load there (it ships with the app) is told by the page
  when it tries again.

## Result

- `bun run check`: typecheck and 351 tests pass (349 at the start), at every
  commit; prettier is clean; `bun run web:build` writes the same 12 pages, 2
  not-found pages and 303 files; `bun run quran:extract` writes
  `packages/quran/text/` byte for byte as committed.
- Playwright on the dev server: 51 runs pass and 9 are skipped, the three new
  runs among them (the rasters on both projects, the browsing resize on the
  phone); the hosting checks: 22 pass, 2 are skipped.
- The lead's frame scripts and the held-back variant, at the start and at the
  end:

  | | before | after |
  | --- | --- | --- |
  | Blocks taller plain than drawn; plain lines past the column (both engines, Al-Kahf and Al-Baqarah at 390, Al-Kahf at 1440) | 0; 0 | 0; 0 |
  | The swap | one frame, none blank or faded | the same |
  | The lit ayah's move at the swap, Chromium / WebKit (top, deep) | 0 / 1 px | 0 / 0 px |
  | The middle ayah's move while browsing, Skia held 4 s | 0 / 1 px | 0 / 0 px |
  | One-line ayat painted a pixel taller than their box (Al-Kahf at 2x, Al-Ikhlas at 3x) | 4 of 10, 5 of 5 | 0 |

- The phones: Release builds of the final code on the iOS Simulator and the
  Android emulator. Al-Baqarah's ayat page, opened from the listen page, is
  pixel for pixel the shot taken before the round, below the status bar (no
  pixel differs by more than 40 of 255); scrolled, the blocks coming into view
  are drawn. Not seen on a device: the phones' resize fix (the emulator didn't
  apply a new system text size to the running app).
- Lines (code / tests): justify 473 / 129 to 506 / 133; `@bisawt/quran`'s
  loading 84 / 30 to 79 / 30; the extract 129 / 74 to 120 / 101;
  `apps/app/src/ayat` 1,032 / 44 to 1,044 / 58 (`Ayat.tsx` 596 to 459,
  `Block.tsx` 132, `pitch.ts` 9); `web.spec.ts` 530 to 556. In all, code 1,718
  to 1,749 (the stretch fix, `justifies`, `pitch.ts` and what they say),
  tests 807 to 878 (the Skia check, the 32-bit shaper's, the three Playwright
  checks).
- The import graph: `@bisawt/quran` imports justify's `Widths` type, the
  direction its data goes; the ayat page imports `pitch.ts`, which imports
  `ui/fonts`; `Block.tsx` imports `pitch.ts` and the drawing's type, not the
  page. Nothing imports anything more volatile than itself.
- The contract, `packages/catalog/catalog.json` and the audio are unchanged.

# Run 5: the car

The `untangle-codebase` skill with both additions (Comments and Tests), from `feat/v1` at `156fdfc`, on what the car
added or changed from `b8f4c03` on (about 35 commits by five agents: the test, the build, its review's fixes, an unslop
round, and the reciters' groups with the Arabic check): the rules' one-step `playSurah` and Recent, the search and its
ports, the car's rows in Swift and Kotlin, Android Auto, CarPlay, Siri, the plugins, the shared cases and their docs. It
also took up the right-to-left question the reciters' round left.

## Baseline

- `bun run check`: typecheck and 374 tests pass; prettier is clean.
- Kotlin: 150 tests. Swift: 19 tests.
- Android Auto on Google's Desktop Head Unit (Android Auto 18.1 on a Play emulator), from a Release build of `156fdfc`,
  with the phone in English and the app in Arabic.

## The problems

### Hidden links

- The words the player shows itself were written three times: the car's `Words` in `Car.kt` and in `Car.swift`, copies
  of eleven of `i18n.ts`'s, which nothing held to the app's ("from the app's own where it has them"). The «أبو» rule
  that came the same day changed all three by hand (`b55e61a`).
- Why a surah can't play, «تحتاج سورة الملك إلى اتصال بالإنترنت», was written in `i18n.ts`, in `Library.kt` for
  Android Auto and in `Siri.swift` for Siri, pinned by no case. Android Auto's ayah buttons and its root named
  themselves in `Library.kt`, apart from the car's words.
- A recitation's media ID, `<reciter>/<surah>`, was built in `Car.kt`, `Car.swift`, `Library.kt`, `Playback.kt` and
  `Siri.swift`, read back in `Library.kt` and twice in `Siri.swift`, and split again in `PlayAudio.swift` for the
  reciter's ID. The two phones read one with an empty part differently.
- What a spoken request plays, given what it names (the reciter in hand for a surah alone, the surah in hand for a
  reciter alone, the one in hand for nothing said, nothing for words that name nothing), was decided in `Library.kt`
  and in `Siri.swift`, pinned by no case, and the two differed on a request of spaces.
- Android Auto's media service listed every list a car could hold, to ask Media3 which were held (`browsable`): it
  numbered the surahs' groups again as `Car.kt` does, a group of reciters for every reciter, and both languages'
  suffixes, so a change to the groups in core would have had cars stop hearing of a list's changes.
- CarPlay kept its own list of tabs, and told a tab by its having an icon, where Android Auto reads the root's rows
  from core. The tabs' words, after the first fix below, were looked up by the lists' ids, which tied the two.
- iOS named a surah's picture by hand in `NowPlaying.swift`, where Android names it in core with a test that finds every
  picture in the module's folder; `surah-art.ts` pointed at `Playback.kt`, where Android named it before.

### Needless links

- `PlayAudio.swift` read a reciter's ID out of the recitation's ID.
- `plugin/carplay.ts` held Siri (its entitlement, Info.plist, the App Intent's file, the app delegate) and React
  Native's late start, which is for the intents iOS runs in the phone's scene, not for CarPlay's.

### Surplus

- `RECENT`, exported from `@bisawt/player` for its own file.

### Special cases

- Goes: `chosen.ts` left the reciter out of a pair whose reciter is the one in hand; `Library.kt`'s paging, which gave
  every page the whole list when one page could hold it; `onGetItem` giving a favourite's row (his style) for a
  recitation's ID where any other reciter's gave his name; Swift's `letter` guarding an empty name the catalog's check
  refuses.
- Kept, the platforms': the language in a group's ID on Android Auto, which can't retitle an open list, and CarPlay's
  reopening of one; a row that can't play now still playable on Android Auto, which opens anything else as a list;
  `CarScreen`'s swallowed provider error, which means no car; the App Intent's schema-fixed properties; React Native's
  late start; the CarPlay entitlement given to the Simulator's builds alone until Apple grants it.

### Comments

- False: `Car.kt` and `Car.swift` said the platforms' code only turns rows into items or templates; `surah-art.ts` named
  `Playback.kt`; `Player.swift` left Siri out of who starts the player; `playSurah`'s reciter, in all three rules, was
  "as the car and spoken requests ask", where search's pairs give one too; the media service's "as a place changes
  with every ayah of the surah in hand", which the rows stopped showing in `7a6ed62`.
- Restating: Now Playing's own description and its picture's.

### Tests

- `chosen.test.ts` pinned the left-out reciter above.
- `voice.json` pinned what a request names, not what it plays; nothing pinned the refusal's words, a media ID read
  back, or iOS's pictures.

## The fixes

- **The player's own words are one file every runtime reads** (`modules/bisawt-player/words.json`): the car's lists,
  the title, the refusal, Android Auto's buttons and root, in both languages. Both phones bundle it, as they bundle
  the surahs' names and the spellings, and fill a word in as `t()` does, the «أبو» rule included (`Core/Words.swift`,
  `core/Words.kt`); `i18n.ts` takes the same words into its tables. `needsConnection` makes the refusal in core, and
  `car.json` pins it. The tabs name their words by key.
  - The three copies of the words; the refusal's three; the buttons' and the root's names.
- **A recitation's media ID is the core's**, `Recitation.id` and its reading back, which Android Auto, the session,
  CarPlay and Siri use; `car.json`'s runners read every row's ID back to what it plays, and both phones read an ID with
  an empty part as naming nothing. Siri's `Item` carries the reciter's ID for the App Intent.
  - The ID in nine places; `PlayAudio.swift`'s split.
- **What a spoken request plays is the core's** (`asked`, on the search's `spoken`), and `voice.json` gives what each
  request plays with a surah and a reciter in hand.
  - The fill-in's two copies; the request of spaces.
- **Android Auto tells the cars of the lists they subscribed to**: Media3 records a subscription and then calls the
  library's `onSubscribe`, for Android Auto's old-style browser too (Media3 1.11.1's `MediaLibrarySessionImpl` and
  legacy stub), so the library keeps the lists held with the rows their cars last heard of, tells them of a change,
  and forgets a list no car holds. `browsable` goes, and nothing outside core numbers a group. `onGetItem` gives a
  recitation as a recitation; a page is the page asked for.
  - `browsable`; the paging; one ID, two items.
- **CarPlay's tabs are the root's rows**, each a list whose parent is the root.
- **Siri has its own plugin file** (`plugin/siri.ts`), with React Native's late start; a fresh iOS prebuild gives the
  same project but for Xcode's random IDs.
- **iOS names a surah's picture in core** (`Core/Artwork.swift`), with Android's test.
- **Comments, `RECENT` and `chosen.ts`** as listed.

## Bugs the checks found

Each in its own commit:

- **Android Auto threw on a recitation of a reciter the catalog no longer has**, offline: the library asked whether it
  could play before anything asked whether the catalog had him, and `CatalogStore.recording` threw; Media3 caught and
  logged it, and nothing played. A car can keep such an ID from before a refresh (Android Auto's home screen showed a
  session's last items after the app was stopped). Seen on the emulator through Google's Media Controller Test app,
  offline, asking for `gone/18`: the exception before, none after. Such an ID is now refused as one that names
  nothing, as Siri refused it.
- **An Arabic line of Android Auto's lists sat now and then on the right of the rest on a phone set to English** (the
  question below).

Along the way, in the refactors that made two copies one, and said in their commits: a request of spaces now plays
the one in hand on iOS, as on Android, where iOS took it as words that name nothing; an ID with an empty part names
nothing on iOS, as on Android; a pair picked in search names its voice even when the screen's state, a moment behind
the player's, says it is the one in hand; a page after the first of a list that fits on one page is empty; a car no
longer hears of a list once more just after subscribing.

## The right-to-left question

The reciters' round saw Android Auto lay rows out left to right on a phone set to English and read «الفاتحة – يونس»
and «أ – ب» as backwards. On the head unit, from a Release build of `156fdfc`, with the phone in English and the app
in Arabic, the shots enlarged: every Arabic line reads right to left within itself («الفاتحة» on the right of «يونس»,
«أ» of «ب», «ماهر» of «المعيقلي», and «١–١٠» as one to ten). What runs left to right is Android Auto's layout, which
follows the phone: the tabs, the rows' start, the chevrons. What was off is where a line sits: Android Auto sets some
lines by the phone's direction and others by their own, so a row's detail sat now and then on the right under a title
on the left, and Now Playing set its title on the right over its reciter on the left in one layout, and the other way
round in another.

Tried, in a Release build that read the choice from a system property: an isolate around each Arabic line (U+2067 …
U+2069), a right-to-left mark before it, and no-break spaces. The isolate put every line where the phone's lines go,
reading as before, with no boxes, Now Playing's included; the others changed nothing. Android Auto's lists now take
it (`core/Isolated.kt`, with its test): a line whose direction differs from the phone's is isolated in its own, and
only for Android Auto's own browser (Media3's `isAutoCompanionController`), as the phone draws its screens. Now
Playing's title and reciter come from the media session, which a car's own displays and watches also read over
Bluetooth, where nothing here shows how the marks would look, so they stay as they were. A line in the phone's
direction is left alone, so a phone and an app in the same language show what they did. Not seen: a phone in Arabic
with the app in English, as the emulator's Android Auto has only its English resources and stayed left to right with
the phone in Arabic; there an English line isolated either sits where the phone's lines go, or where it sat before.
CarPlay is left as it is: its lines can't be seen until Apple grants the entitlement, and the evidence is Android
Auto's.

## The lead's questions

- **Anything decided in one platform's code that the cases don't pin?** Before: the refusal's words, what a spoken
  request plays, a media ID read back and iOS's pictures; all four are in core now and pinned (`car.json`'s refusals
  and IDs, `voice.json`, the artwork tests on both phones). Left to one platform, as each car's own: Android Auto's
  language in a group's ID, its isolates and its paging; CarPlay's reopening of a group and its tabs' icons; and the
  collation each phone orders names with, which `car.json`'s groups pin for both.
- **Each name made in one place per runtime?** Now yes. Every word comes from `words.json`, and each name made of them
  (a row's title and detail, «الكهف، الآية ١٠», «بصوت أبي بكر …», a group's title, the refusal) is made in
  `Car.swift` or `Car.kt` on the phones and by `t()` on the screens. A surah's or a reciter's own name in the app's
  language (Siri's item, the lock screen's artist) is the catalog's, picked where it's shown.
- **Two notions of "a car is here"?** They answer two questions, and one can't do the other's work. The ayah buttons
  ask whether Android Auto shows the app on a car's screen: Android Auto reads them from the platform's session, which
  the lock screen shows too (the phone's media controls showed them while the head unit was connected), and only its
  provider says it is projecting. The lists ask whether a browser holds them: Media3 tells every subscribed browser, a
  car or not, of a change. Buttons by subscription would put them on the lock screen whenever any browser holds a
  list; lists by projection would work every list out at every ayah while a car is connected and leave other browsers
  unheard. The second is now Media3's own subscription rather than a list of every id.
- **Does `plugin/carplay.ts` separate cleanly?** Yes: CarPlay (its scene and entitlement) and Siri (its entitlement,
  Info.plist, the App Intent's file, the app delegate, and React Native's late start, which is for the intents iOS runs
  in the phone's scene). The generated project is the same.

## Check: a survey and a review

A fresh subagent surveyed the car's code before the fixes, and its list matched this one; its four suspected bugs
were the stale reciter (confirmed above), the request of spaces, the paging and the one ID with two items. A second
read the round's commits after them: every string the car shows is the same, byte for byte. From it, done: the
isolates kept off the media session (they were on it), a second car subscribing to a list no longer hiding a change
from the first, the IDs with an empty part, and two comments in the native rules. Said here: the refactors' small
changes in behaviour, above. Left: `voice.json`'s cases keep one surah and one reciter in hand, so a request wrongly
naming Al-Mulk or Minshawi would pass as the one in hand; no request in them names either.

## Left as they are, or for the owner

- **The search's native `search`** is used by no screen or car on the phones; only `spoken` is. It stays: it is what
  holds the ported folding, keys and spellings to the screens' through `search.json`, and `spoken` stands on them.
- **`car.json`'s 55 reciters are a copy of the catalog's**, so a new reciter changes the real groups with every case
  green; the cases pin the rule with today's names, and `byName.test.ts` the picker's order against them.
- The search's data checks (every surah by its names, every spelling) are written in each runner, as the cases can't
  list them; the bundled files are listed in the plugin and in Gradle, one list per build system.
- **The web's lock screen** shows the surah's name without the ayah, where the phones show «الكهف، الآية ١٠»; the web
  has no car.
- Kotlin's `Shelf` takes its collation and Swift's sorts with its own: Android's is ICU's, which the JVM's isn't, so
  the tests give Kotlin ICU4J.
- **Now Playing's alignment on a phone set to English**, above: for the owner, once a car's own displays can be seen.

## Result

- `bun run check`: typecheck and 374 tests pass at every commit; prettier is clean at every commit. Kotlin's and
  Swift's tests pass at every commit too: Kotlin 150 to 153 (the refusals, the isolates), Swift 19 to 21 (the
  refusals, the pictures), and both phones read every row's ID back.
- Playwright on the dev server: 51 runs pass and 9 are skipped, as at run 4; the hosting checks: 22 pass, 2 are
  skipped.
  `bun run web:build` writes the same 12 pages, 2 not-found pages and 303 files.
- Android Auto on the head unit, from the round's Release builds, with no JavaScript running: from a cold start, each
  tab, a group, a surah picked from it, a reciter's group, the ayah buttons, next and previous from the wheel, the
  open Recent list following the surah played, the lists in English, and spoken requests in both languages through
  the Media Controller Test app, one starting the app; offline, an ID of a reciter the catalog lacks refused without
  an exception. Shots: `~/.cache/bisawt/shots/untangle-car/`.
- iOS: the Release build for the Simulator, whose Now Playing log gave «الفاتحة، الآية ١» with the surah's picture
  from the shared words and the core's name for it, and an unsigned device build. CarPlay and Siri can't be seen here.
- Lines (code / tests), before and after: TypeScript 1,387 / 158 to 1,371 / 156; Swift 1,657 / 295 to 1,711 / 321;
  Kotlin 1,524 / 207 to 1,568 / 221; the plugins and Gradle 402 to 416; the shared cases and data 6,623 to 6,679
  (`words.json` 37 of them). The words left three copies for one file and a reader on each phone (`Words`, with the
  case rule `t()` has), the isolates and the pictures' tests added code, and the plugins' split a header.
- The import graph: each phone's `Language` reads `words.json` and hands the core its `Words`, and `i18n.ts` imports
  the module's `words.json`, the direction the words go; nothing imports anything more volatile than itself.
- The contract, `packages/catalog/catalog.json` and the audio are unchanged.

# Run 6: the launch

The `untangle-codebase` skill with both additions (Comments and Tests), from `feat/v1` at `b330fe1`, on what the
launch prep added or changed from `b37ce30` on (about 30 commits by six agents and the lead): the release pipeline,
the store listing's folder and its check, the site's app links and its offer of the app, the stores' icons, the small
car and player glitches, and an unslop round. The screenshots' script and images were left out halfway through, as
another agent is redrawing them.

## Baseline

- `bun run check`: typecheck and 390 tests pass; prettier is clean; `bun run fastlane:check` loads the three lanes;
  `store check` passes on a copy of the store folder with a stand-in AppGallery ID.
- `bun run web:build` writes 14 pages and 2 not-found pages for the Worker, 315 files; the hosting checks: 26 pass,
  4 are skipped. Playwright on a dev server with the stores' stand-in IDs: 78 runs pass and 30 are skipped.
- Kotlin's and Swift's tests ran at the end only: the round changes nothing in them but comments.

## The problems

### Hidden links

- The app bar was spread over four files: its style and markup in `app/+html.tsx`, its script in `stores/stores.ts`,
  the colours it takes from the app in `app/_layout.tsx` (four CSS custom properties, named again in `+html.tsx`'s
  style), and its pausing of the player in `player/index.web.ts`.
- The bar's style copied the theme: its fallbacks wrote the sky's hairline and chip fill as `rgba(ink, 0.11)` and
  `0.08`, which `theme/index.tsx` makes `sep` and `fill`, and named the interface's fonts by hand, as `ui/fonts.ts`'s
  `uiFont` does.
- `stores/stores.ts` copied the app's scheme and package from `app.json`, and a test held the copies to it.
- The AppGallery app ID goes in `store/store.json` for the release and in `stores.ts`'s `IDS` for the site, and
  nothing held the two together; `docs/web-deployment.md` said the IDs were in one place.
- The shared release tool is pinned to one commit in `package.json`, `apps/app/package.json` and the `Gemfile`, and
  only the docs said the three must match.
- The stores' icons and Google Play's feature graphic are drawn by `scripts/store-screenshots.ts art` from
  `icons.ts`'s `picture`, so a change to the icon needs both scripts run: `a32b92c`, the icon's bigger word, redrew
  both sets.

### Needless links

- `player/index.web.ts`, the web player, imported the app bar's event from `stores/stores.ts`.
- `stores/AppPage.web.tsx` took `TitleBar`, a page's title beside the back arrow, from `about/TextPage.tsx`, loading
  the text page's whole module for one bar.

### Surplus

- `SITE` was defined in `site.ts`, for `app.config.ts`, and re-exported from `paths.ts`: two importers took it from
  one, seven from the other.
- Exports nothing else used: `STORE_NAMES`, `STORE_OF_DEVICE` and `APP_LINK_OF_DEVICE` (`stores.ts`), `APPLE_FILE`
  and `androidPath` (`plugins/links.ts`), `APP_LINKS` (`check-live.ts`), `APPLE_APP_LINKS` (`web-release.ts`).
- `release.yml`'s AppGallery job checked that `store.json` names the app, after the Check job's `store check`, which
  every job waits for, had failed without it (and `appgallery publish` fails without it too).
- `smartBannerArgument(site)` took `SITE` from its one caller.

### Special cases

- Kept, Android Auto's: a refusal while the player is idle shown as the player's error, not a passing note, and the
  root telling once more of a tab it adds; iOS's wait for the first network report; Google Play's draft for an app it
  has never published. Each is in one place and says why.
- Kept: the app page's own cases, in the Worker, which serves it only once a store lists the apps, as the release
  knows, and in `+html.tsx`, which gives it the redirect rather than the bar; `tests/hosting.spec.ts`'s pair of
  checks that skip on whether a store lists the apps, one for each state of the release (the Worker's unit tests run
  both).

### Comments

- False: `plugins/links.ts` put `SITE` in `paths.ts`; the car's headers (`Car.kt`, `Car.swift`, `CarPlay.swift`)
  and App Review's notes promised three tabs, where Recent comes in once something has played;
  `docs/web-deployment.md` left the app page out of the pages the release keeps for the Worker.
- Said twice: `playwright.config.ts` named the stand-in IDs' variable for the offer's checks in two comments.

### Tests

- `tests/app-banner.spec.ts` and `tests/app.spec.ts`, one feature, each carried the stand-in stores' pages, the user
  agents, the touch points' script and the check that the server has the stand-ins.
- `stores.test.ts` checked the scheme and package copies, that `STORES`' keys are `LISTED`, which is made from them,
  and that the tests run without the stand-ins; it checked the hand-set IDs only for their shape.
- `app.spec.ts`'s last test looked for `location.replace` in the pages' source, where the bar's checks show phones
  staying on other pages.
- `app-links.test.ts` turned Android's patterns back into Apple's to compare them, repeating `androidPath`.

## The fixes

- **The app bar is one module** (`stores/AppBar.tsx`): what is drawn before the app's scripts run, its style, markup
  and script, and the list of its colours, which gives the style's first colours, the theme's palette for the sky the
  page is rendered with (`paletteOf`, now exported), and the ones the app sets later. `stores/AppBarSync`, which the
  root layout renders (nothing on the phones), sets them as the sky and the theme change and pauses the player when
  Open leaves for the app. Its fonts are `uiFont`'s. `+html.tsx` keeps the document, Apple's banner and the app page's
  redirect; `stores.ts` the stores, which device takes which, and the redirect.
  - The bar in four files; the player importing its event; the copied `sep`, `fill` and font names.
- **The site's offer reads the app's scheme and package from `app.json`**, and `stores.test.ts` checks each store page
  the site offers against what the apps and the release use: Google Play's against `app.json`'s package, AppGallery's
  against `store.json`'s app ID, and the App Store's ID is digits. The two places for AppGallery's ID stay, as they are
  set at different times: `store.json`'s from the day the app is created in AppGallery Connect, for the release and
  its dry runs; `stores.ts`'s once AppGallery lists the app, so the site never links to a page that isn't there.
  Safari's banner script reads `SITE` itself. The hosting checks read whether the release offers the apps from its
  own `site.json`.
  - The scheme and package copies; AppGallery's ID in two places, held by nothing; the circular and shape-only test;
    `smartBannerArgument`'s parameter.
- **`scripts/release-tool.test.ts`** reads the three pins of the shared release tool and fails until they match.
- **`TitleBar` is a file of its own beside the text pages** (`about/TitleBar.tsx`), which the app page takes; not in
  `ui/`, which imports only `theme` and `i18n` (round 3), as the bar goes back through `paths.ts` and reads the
  page's language. The web's heading level it and the text pages use is `a11y.ts`'s `headingLevel`.
- **`SITE` is imported from `site.ts` alone**; `paths.ts` is the addresses.
- **One browser spec for the offer** (`tests/stores.spec.ts`), with the bar's checks and the app page's in a group
  each; the `location.replace` check goes. The Android filter's test takes an address each claimed path opens, and
  the web's own pages, and asks that the filter, matched by Android's own pattern rules, opens exactly those
  Apple's file does. `stores.test.ts` also checks `store.json`'s AppGallery ID is digits, as the AppGallery job did
  at release.
- **The surplus and the comments** as listed: the unused exports, the AppGallery job's dead check, the false
  comments, `playwright.config.ts`'s repeated one.

## The lead's questions

- **Is the AppGallery app ID one fact in two places?** Yes, set at two moments for two readers: `store.json`'s from the
  day the app is created in AppGallery Connect, as every `store check`, dry run and release needs it; `stores.ts`'s
  once AppGallery lists the app, so the site never links to a page that isn't there. Reading `store.json` from
  `stores.ts` would still need a second switch for "listed", and would put the release's settings in the site's
  bundle; so the two stay, and `stores.test.ts` now holds the site's to the release's (and Google Play's to
  `app.json`'s package).
- **Is there one way to import `SITE`?** There wasn't: two importers took it from `site.ts`, seven through `paths.ts`.
  Now all nine take it from `site.ts`.
- **Is `EXPO_PUBLIC_BISAWT_STAND_IN_STORES` the simplest way to test an offer that's off?** Yes. The offer is written
  into each page's head from IDs fixed when the page renders, and runs before any of the app's scripts, so a browser
  can only see it from a server that rendered with IDs; a flag at the server's start reaches the head and the app
  alike, and the stand-ins are three constants beside the real IDs. The release refuses a build made with the flag
  (`web-release.ts`). Left: that check reads its own environment, and `bun run web:build` runs the export and it in one
  command; run apart by hand, an export with the flag finished without it would pass.
- **One place for every icon, or two scripts?** Two scripts that must be run together: `store-screenshots.ts art`
  draws the stores' icons and Google Play's feature graphic with `icons.ts`'s `picture`, so the icon's bigger word
  (`a32b92c`) redrew both sets. The fix is to move `art` into `icons.ts`, which draws "the mark and everything made
  from it", leaving `store-screenshots.ts` the screens alone and `icons.ts` exporting nothing. Not made: another agent
  is reworking `store-screenshots.ts` and its images now. Made after the run: `icons.ts` draws the stores' icons with
  the app's, and `store-screenshots.ts art` draws only Google Play's feature graphic, which is now part of the dial
  design (`store-design.ts`), so `icons.ts` still exports `picture` for it.
- **Android Auto's two refusals and the root's resend: one place each, said once, pinned?** One place each, in
  `Library.kt`: the words are the core's `needsConnection`, pinned for both phones by `car.json`; the choice between
  the passing note and the player's error is `onSetMediaItems`', cleared at the next pick or when the player leaves
  idle (`tell`); the resend is `tell`'s, from the tabs the root added. Each is explained once, in Library's comments.
  No test pins how they are shown: `Library` talks to Media3's session, which the module's JVM tests don't have, so
  the head unit is their test (the glitches' shots). They are Android Auto's behaviour, so they stay.
- **Shawared's release: copied and unused, or for the shared tool?** Copied and dead: the AppGallery job's check that
  `store.json` names the app (dead in Shawared too); it goes. For `ieasybooks/release`, not changed here: the Android
  release signing (`withReleaseSigning` here, `with-release-signing.js` in Shawared and Mofied) is one plugin in three
  copies; the Fastfile's check for a profile missing an entitlement (`missing_entitlements`, `CAPABILITIES`) and the
  first App Store version held for release by hand (`automatic_release: !live.nil?`) are Bisawt's, and would serve any
  app whose App ID gains a capability or that launches anew; `release.yml`, `release-please.yml` and `commits.yml` are
  Shawared's line for line but for the names, the Xcode, the vault check's list and those steps, so reusable
  workflows there would leave each app only those.

## Check: a survey and a review

A fresh subagent surveyed the launch's code before the fixes; its thirty findings are folded in above, or left below
with the reason. A second read the round's commits after them, and found no change in what the bar draws, says or
does, and nothing new in the phones' bundles. From it, done: `TitleBar` moved out of `ui/`, where it had broken the
rule above; the Android filter's test made exact, where the first rewrite sampled too few addresses and matched
Android's patterns as Apple's (a filter missing `/en/*/*`, or with a pattern left as Apple writes it, passed it; both
fail it now, tried); the AppGallery ID's digits check, which the dropped release step had held; App Review's notes;
two comments. Said here: the browser now downloads the bar's module for `AppBarSync`, a few kilobytes, where it
downloaded `stores.ts` for the player's event before; and `AppBarSync` sets the bar's four colours again when the
sky's minute ticks, the same values.

## Left as they are, or for the owner

- **The upload key's fingerprint** in `release.yml`, `assetlinks.json` and `app-links.test.ts`: the shared key signs
  Bisawt on AppGallery for good, and the test holds the published file to it.
- **The bundle ID and team in the Fastfile**, as `app.json` has them: the app's identity in the stores, fixed for its
  life, and Shawared's shape.
- **`ruby-version: "3.4"`** in the workflows where `mise.toml` pins 3.4.7: CI takes the newest 3.4 `setup-ruby` has
  built for the runner, as Shawared's does.
- **The release's Check job runs `bun run check`** on a commit whose checks main already passed: the only checks a dry
  run gets, and Shawared's.
- **The bar's sizes** (Open's 34 px and its radius, the 14 and 13 px text) are the chips' (`ui/Chip.tsx`), in CSS that
  runs before React Native; its comment says so.
- **`Connection.swift` signals its semaphore at every report**, where only the first is waited for: harmless, and a
  phone round for nothing.
- **The app-links files' names** in four places: Apple's and Google's fixed names.
- **`app-links.test.ts` lists the web-only pages by hand**, so a new text page fails it until someone decides.

## Result

- Every commit passes `bun run check` and prettier on its own: 390 tests at the start, 391 at the end (the release
  tool's pins added; in the stores' test, the AppGallery ID's digits in place of the scheme and package copies).
  `fastlane lanes` loads the three lanes; `store check` passes on a copy of the store folder with a stand-in
  AppGallery ID; actionlint gives the four notes it gave before (its 1.7.7 doesn't know `queue:`, and an info on
  `release-please.yml`), none new.
- `bun run web:build` writes the same 315 files; every page the Worker serves is byte for byte as before but for the
  three hashed scripts' names, and `site.json` is unchanged. The hosting checks: 26 pass and 4 are skipped, as
  before.
- Playwright on the dev server with the stand-in IDs: 77 runs pass and 29 are skipped. The offer's checks, one file
  now, give 26 and 20 where the two files gave 27 and 21 (the `location.replace` check goes from both projects, and
  the app page's check of its head now runs in both); the rest give 51 and 9, as before. The dev server renders the
  listen, surah, text and app pages with the same markup and scripts; the bar's style gives its colours on `:root`
  rather than as fallbacks, the same values.
- Kotlin: 156 tests pass; Swift: 21, on the Mac. The native files changed only in comments, so Android Auto on the
  head unit and the Simulator build weren't run again; the store images are untouched, and `bun scripts/icons.ts`
  leaves the tree clean.
- Lines, before and after (non-blank): workflows and fastlane 1,496 to 1,491 (the dead step); site and links 985 to
  1,046 (the bar's module, with its header, its one list of colours and `AppBarSync`'s twenty lines, where the
  layout set the colours in five; `TitleBar`'s own file and imports); scripts 829 to 831 (`SITE`'s own imports);
  native 1,506 to 1,507 (comments); tests 1,668 to 1,654 (the two browser specs made one; the release tool's and the
  stores' checks added).
- The import graph: the web player imports nothing of the offer; `ui` still imports only `theme` and `i18n`;
  `stores.ts` reads `app.json` and `site.ts`, `AppBar.tsx` those, `i18n`, the theme, the fonts and `stores.ts`, and
  the root layout `AppBarSync`, which is nothing on the phones.
- The contract, `packages/catalog/catalog.json`, the audio and the store images are unchanged.
