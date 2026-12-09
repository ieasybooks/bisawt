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
