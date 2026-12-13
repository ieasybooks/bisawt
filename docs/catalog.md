# The catalog

For each reciter and surah, the catalog holds the exact audio file, when each ayah starts in it, and the file's checksum. Timings only match the file they were measured on, so the builder works from those exact files, and they are what goes to our storage.

- `catalog/reciters.json`: the reciters, edited by hand. It is the source of truth.
- `scripts/catalog/`: the builder, which takes each recording's timings and audio, checks them, and writes the catalog.
- `packages/catalog` (`@bisawt/catalog`): the catalog's types and reading, the surahs, and `catalog.json`, the copy the app ships with.

## What the app ships

- `SURAHS` (`packages/catalog/src/surahs.json`): the 114 surahs with their Arabic and English names, one spelling each, and their ayah counts, from quran.com's chapter list, with the counts checked against DigitalKhatt's text. The Arabic names write their first hamza as the mushaf's surah headings do («إبراهيم», «الإنسان», «الانفطار», «الانشقاق»); search finds them whatever their hamza.
- `catalog.json`: the reciters and their timings. The app bundles it, so even a first launch from the car has everything, and refreshes it from our storage, so a new reciter or a timing fix needs no store update. A phone keeps the catalog it plays from its first launch on, so the copy an app update brings is read only by a phone launched for the first time; the others take what changed from our storage, where a downloaded reciter stays on the files he has until his new ones are in. Read it with `parseCatalog`, which leaves out a reciter whose entry is broken rather than failing the rest. The iOS and Android players read it with their own ports of `parseCatalog` and `ayahAt`, and all three run `packages/catalog/src/cases.json`, so they agree on what each time recites and on which reciters are broken: a check added here needs a case there.

The Quran's text and the search spellings are in `packages/quran`: [quran.md](quran.md).

## Format

```json
{
  "reciters": [
    {
      "id": "muaiqly",
      "name": { "ar": "ماهر المعيقلي", "en": "Maher Al-Muaiqly" },
      "style": "mujawwad",
      "surahs": [
        { "file": "muaiqly/001.82cba81f14ee.mp3", "bytes": 758298, "sha256": "82cba81f14ee…", "duration": 62616, "basmala": null, "ayat": [7521, 14002, …] },
        …
      ]
    }
  ]
}
```

A surah where the reciter goes back, as an imam does in prayer (Khalid Al-Jalil's Al-Infitar: he begins its last ayah, 19, goes back to 18, then recites 19 in full):

```json
{ "file": "jalil/082.….mp3", …, "basmala": 769, "ayat": [4841, 9278, …, 104840, 112367], "again": [[18, 119363], [19, 133703]] }
```

- `id`: lowercase letters, digits and hyphens. It is also the reciter's part of web addresses (`/en/alafasy/al-kahf/10`).
- `style`: `murattal` or `mujawwad`, shown under the reciter's name.
- `surahs`: all 114, Al-Fatihah first. A reciter without all 114 isn't in the catalog.
- `file`: the key under the audio address, `<id>/<surah, 3 digits>.<first 12 hex digits of sha256>.mp3`. A key never takes other bytes; a replaced file gets a new key.
- `bytes` and `sha256`: the file's size and checksum.
- Times are whole milliseconds from the start of the file. `duration` is the file's playing time.
- `ayat`: when each ayah is first recited, `ayat[0]` being ayah 1. As many as the surah has ayat, in order.
- `basmala`: when the basmala starts. It ends where ayah 1 starts. `null` in Al-Fatihah, where the basmala is ayah 1, in At-Tawbah, which has none, and where the reciter doesn't say it.
- `again`: each later pass, `[ayah, start]`: where the reciter goes back to an ayah he has recited, as an imam does in prayer, or goes on with one he went back from. Absent where he never does. Each is an ayah the surah has (not the basmala), starts after that ayah's first recitation, after the pass before it in the list, before the file ends, and never with an ayah's first recitation; a surah with one that doesn't is broken. The builder writes none right after a pass of its own ayah (an ayah said twice in a row is one pass).
- The recitation is these passes in time order: the basmala, each ayah's first recitation and each later pass (`passes`). Each lasts until the next one starts, and the last until the file ends.

`ayahAt(timing, ms)` says what is being recited: the ayah of the pass there, 0 for the basmala, or `null` before it, where a reciter may say the isti'adha. A `Timing` is a surah's `basmala`, `ayat` and `again`. The players (`packages/player`) run on it too, and `packages/player/src/cases.json` gives its timings in this shape, so the ayah a player reports is the one the ayat page lights.

Where a reciter goes back, the light, the lock screen's ayah and the place a surah resumes at follow `ayahAt`. Tapping an ayah plays its first recitation, as does resuming at a place, a link to an ayah and switching reciter. The car's ayah buttons move by ayah number, to the pass of it nearest in their direction: on, to the first pass of the next ayah that starts after the player (so at an ayah's first recitation, before the imam goes back, on goes to the ayah after it); back, to the last pass of the ayah before that started before it. A step on never goes back in time: on from a repeat after which the next ayah isn't said again, it goes forward past that ayah to the next one the reciter does say, or to the next surah. A sleep timer that runs out pauses at the start of the pass that follows, a later pass too. On the ayat page, an ayah taller than the clear middle scrolls through the pass being recited.

## catalog/reciters.json

```json
{ "id": "muaiqly", "recitation": "maher-muaiqly/r3", "name": { "ar": "ماهر المعيقلي", "en": "Maher Al-Muaiqly" }, "style": "mujawwad" }
```

The list's order is the app's order: Maher Al-Muaiqly first, as the reciter the app opens with, then the others by how much listeners want them, a reciter's two recordings side by side, murattal first. Demand was read on 9 December 2026 from ten signals over 103 reciters (YouTube, Spotify, Google Trends, tvquran.com, Google Play, Assabile, Quran Pro); the reciters it didn't rank come last. `recitation` is the mp3quran recording that the audio and timings come from, by its code: one of the recordings listed at `https://api.mp3quran.net/v4/recitations?has=ayah_timings`. `style` is ours to choose, whatever mp3quran's says.

Where mp3quran's file for a surah won't do, two fields put another in its place (see [Files in place of the aligner's](#files-in-place-of-the-aligners)):

```json
{ "id": "abdulbasit", "recitation": "abdulbasit-abdulsamad/r3", …, "replace": { "from": "https://archive.org/download/halalweb-hwqaarabm_202001/hwqaarabm{surah:03d}.mp3", "sha256": { "1": "6fce9a74…", … } } }
{ "id": "juhany", "recitation": "abdullah-juhani/r1", …, "reencode": true }
```

- `replace`: a better copy of the same recording for the surahs listed under `sha256`, from the address `from` with the surah's number in it, pinned by its sha256.
- `reencode`: the surahs whose file is re-encoded, or `true` for all.

A recording mp3quran doesn't time can come from QUA instead, by `qua`, its slug in QUA's release, in place of `recitation` (see [QUA](#qua)). `replace` and `reencode` are for mp3quran's files only: a QUA recording's are re-encoded wherever they need it.

```json
{ "id": "raad-kurdi", "qua": "raad_al_kurdi_yt", "name": { "ar": "رعد محمد الكردي", "en": "Raad Al-Kurdi" }, "style": "murattal" }
```

Recordings made in prayer are in, as `murattal`: the catalog carries every pass (`again`), and the players light whatever ayah is being recited. The build's report counts the returns. Idrees Abkar, Salah Bukhatir, Khalid Al-Jalil and Nasser Al-Qatami are in this way.

## Commands

- `bun run catalog:survey` checks every reciter on the list without downloading the audio. For each file it reads the size and the first 64 KB, and it checks that mp3quran's release accepted the timings, and their shape. 64 KB can't show what comes after them, so the survey also compares the file's size at the first frames' bitrate with its playing time in mp3quran's release, and says it can't tell about a file where the two differ by more than 100 ms plus 0.01% of its playing time (the first 24 reciters' 2,736 files differ by 263 ms at most, in a two-hour Al-Baqarah): a bitrate change further in, junk, or frames without padding, which the build reads the whole file for. It writes the table to edit the list from, `~/.cache/bisawt/shortlist.md`, with every other timed Hafs recording under it. A reciter timed by QUA is listed unchecked: there is nothing to read ahead of the build.
- `bun run catalog:build [id …]` builds the reciters named, or all of them, and writes `packages/catalog/catalog.json` in the list's order and a report per reciter, `~/.cache/bisawt/reports/<id>.md`. A reciter not built this time keeps his surahs, with his name and style as the list now has them, if they still pass the catalog's checks: one whose `recitation`, `qua`, `replace` or `reencode` changes must be built for it to count. One whose files or timings fail is left out, the reasons among his report's problems. If every one is left out, it writes no catalog.
- `bun run audio:upload [id …]` (`scripts/upload-audio.ts`) puts the catalog's files in the bucket the apps read, `https://bisawt-audio.ieasybooks.com`, each under its key and checked against the catalog's sha256 before it goes and the bucket's MD5 after, then `catalog.json` itself once every file it names is there. It reads the catalog first as the apps do (`parseCatalog`), and sends nothing of one they would refuse, with no reciter to play, or would leave a reciter out of. Naming reciters uploads only their files. A file deleted here must still be in the bucket as the catalog names it: the bucket's MD5 of it vouches for it once the uploader has checked those bytes and kept their MD5 in `~/.cache/bisawt/md5s.txt`; until then it reads the copy back and checks its sha256. On 13 December 2026 every file had been deleted here before the uploader kept MD5s, so its next full run reads back all of them, 99 GB. Its header says how to run it with the bucket's keys.
- `bun run dev:audio` (`scripts/dev-audio.ts`) stands in for the bucket, to try a catalog built here on a phone or the web before it is uploaded: the apps take the catalog at their audio address over the one they bundle. It serves `catalog.json` as the build last wrote it, the files kept here, and sends the apps to the bucket for the rest. Point an app at it with `EXPO_PUBLIC_AUDIO_BASE`.

The build stops, rather than leave a reciter out, when mp3quran's release didn't accept a surah's timings, or when a downloaded file isn't the one it timed (its sha256 differs). Either means the timings can't be trusted for that file: delete the file to download it again, and if it still differs, mp3quran has replaced it since the release.

Everything downloaded or worked out stays under `~/.cache/bisawt`, so a rebuild fetches and decodes only what is new: mp3quran's answers in `mp3quran/` (delete it to ask again), QUA's release in `qua/`, voltarostudio's in `voltaro/`, the audio in `audio/<recording>/` (`audio/maher-muaiqly/r3/001.mp3`, by the recording rather than the reciter, so a reciter given another `recitation` gets that recording's files; QUA's in `audio/qua/<slug>/`), better copies in `replacements/`, re-encodes in `reencoded/`, each file's loudness in `levels/` (by checksum and how it was measured, so a change to the measuring decodes them all again), and each copy's match with the file it stands for in `matches/` (by the two checksums and the marks it was judged by, not how it was measured: a change to the measuring needs a new key there). ffmpeg and ffprobe must be installed, unzip for QUA's release, and yt-dlp for audio QUA takes from YouTube.

Every file the catalog names is kept under its key in `~/.cache/bisawt/files/` (`files/muaiqly/001.82cba81f14ee.mp3`): exactly those bytes, as a hard link to the download, the better copy or the re-encode, so nothing is stored twice. That folder is what the uploader sends and the dev server serves.

## Where the audio and timings come from

A reciter's recording is an mp3quran one (`mp3quranSource.ts`) or a QUA one (`quaSource.ts`). Either gives each surah's audio as its aligner timed it, the aligner's entries (`[ayah, start, end]` at the voice, ayah 0 the basmala, every pass listed in order) with the words it heard in each, and what the catalog serves in the file's place, if anything.

### mp3quran

The timings are mp3quran's v4 release `2026.10.8`, published on 4 December 2026 and pinned in `RELEASE` (`scripts/catalog/mp3quran.ts`). mp3quran made them by its own forced alignment of the Quran's text to each recording. A release never changes: a correction comes as a new one, so moving to it is a reviewed rebuild, and a diff of `catalog.json` shows what moved. A recording must be Hafs, and every one of its surahs' timings accepted by the release.

- `https://api.mp3quran.net/v4/recitations?all=true&has=ayah_timings&locale=ar` (and `en`): the recordings with timings, each with its `code`, its numeric `id`, its riwayah, and its audio: a surah's file is `audio.base` followed by `audio.files.original`, `{surah:03d}.mp3`. The build downloads them three at a time.
- `https://cdn.mp3quran.net/timings/<release>/manifest.json`: whether the release accepted each recording's surahs, or turned them away (a failed alignment, the wrong surah, silence).
- `https://cdn.mp3quran.net/timings/<release>/recitations/<id>.json`: a recording's timings, 2 to 3 MB. For each surah, the sha256 and size of the file it was timed on (`word_timings.audio`), its ayat as recited (`ayah_timings.ayahs`), each `[ayah, start, end]` in milliseconds, and each word each time it is heard (the basmala isn't timed by word).

Why v4, from a test on 9 December 2026 against v3, our own forced alignment (a Quran-trained wav2vec2 model) and a ground truth (everyayah.com's per-ayah files for Husary and Minshawi, cut from the same recordings and found in mp3quran's files):

- v4 is timed on the very files we build from: each surah's sha256 matched our downloads, all 114 of each of the 21 reciters then built.
- It is as close to the ground truth as our own alignment: the same pause as the cut for 661 of Husary's 662 starts and 924 of Minshawi's 928, against 619 and 561 of 799 for v3. It puts 6,234 of Maher's 6,236 starts in the same pause as our alignment, and where they differ, v4 is right: a held «نٓ», surahs recorded without the basmala, repeats.
- It fixes v3's mistakes. In Maher's recording alone, v3 starts ayah 1 after «ال» of «الم» or «الر» in 11 surahs (13:1 by 9.5 s), and the next ayah inside the held letters of «يس» or «حم» in 11 more.
- Its basmala is within 150 ms of our alignment's in all 112 of Maher's surahs; finding the basmala in the pauses before ayah 1 put it 7 s late in Ar-Ra'd and Hud, after a late ayah 1.

### QUA

Quranic Universal Audio (`github.com/QUD-Technologies/quranic-universal-audio`) publishes its own forced alignment of 242 recordings, among them some mp3quran lacks, as release zips. The catalog reads release v5.1.0 (`qua.ts`): its index and catalog are pinned by sha256, and each recording's zip by the index's. It is a [second opinion](#a-second-opinion) on mp3quran's timings, and the source of a reciter listed by `qua`:

- **The audio** is fetched from the addresses in QUA's catalog as QUA's `download_audio.py` does (`quaSource.ts`): a file as it is, a YouTube video's best audio by yt-dlp (`YT_DLP` names it, if `yt-dlp` isn't on the path). QUA's script asks YouTube as its Android app does, which YouTube now answers with pictures only; yt-dlp's own default works. YouTube turns some requests away as a bot's, asking to sign in, and answers when asked again minutes later: the builder tries each three times, 5 and 10 s apart, and a rerun fetches only what is missing. A recording that holds several surahs in one file is refused: the catalog serves a surah's file whole.
- **The timings** are QUA's rows, from where the surah starts in that audio (`chapter_offsets_ms`), and its basmala from `specials.json`. QUA lists every recited span as a row: besides each ayah's canonical one (its first complete take), a repeat, a false start and a partial take are rows too (`canonical: false`); the report counts those at least 80% as long as the canonical one as whole repeats. Every row goes through the same rules as mp3quran's entries ([below](#the-timings)), so the light follows a QUA reciter's repeats as it does an mp3quran one's, and a false start of an ayah runs on into its full take as one pass. Each row carries its words (QUA's word tier), for the [lost-place check](#where-an-aligner-lost-its-place). The recording must be Hafs, as QUA's catalog says.
- **The file** the catalog names is the audio as it is where it is an MP3 that passes [the file checks](#the-files), our re-encode of it at its own rate where it is one that doesn't, and our MP3 of it at the rate QUA aligned (192 kbps, 44.1 kHz, its channels) where it is other audio, such as a video's. That audio isn't held to the floor first: only an MP3's frames say what it holds. A copy is found on the audio's timeline as [any copy](#files-in-place-of-the-aligners) is, and the timings move by it. Like any catalog file, it is pinned by its sha256 in `catalog.json`.
- **What can't be checked.** QUA publishes no checksum or playing time of the audio it aligned. Its release cut checked that each file was still the one it aligned, to 2 s, but its figures aren't in the release. So the pause check, run on our file, is the gate, and the timings must end within the file, as always.

## Checks

For each reciter the build measures every file and finds its pauses, gathers the second opinions, makes the repairs, puts the timings in the catalog's shape, looks for repeated stretches, and holds every start to the pause check (`build.ts`).

### The files

A file is turned away (`mp3.ts`) if:

- **Its bitrate varies.** Players find a time in a constant-bitrate MP3 by arithmetic, so a tap on an ayah lands on it exactly. In a variable-bitrate file they guess from a 100-point table, which in a two-hour surah lands a tap seconds away from its ayah. LAME's `Xing` tag (and Fraunhofer's `VBRI`) marks a variable bitrate even when the first frames agree.
- **It is under 64 kbps or 22.05 kHz.** Below these, MP3 drops the treble that tells sīn from shīn and gives ṣād its hiss. At 48 kbps an encoder keeps little above 10 kHz, and a 16 kHz file nothing above 8 kHz. Recitation is a single voice, so 64 kbps keeps it clear. mp3quran's 32 kbps recordings, such as Abdul Basit's murattal, are below the line. A variable bitrate is held to it on average. No re-encode lifts a file over it: one at 64 kbps of a 48 kbps file has no more treble than its source, so an MP3 below the line is refused, never re-encoded, whether mp3quran's or QUA's.
- **It has junk between frames** worth more than 100 ms. Seeking by arithmetic counts junk as audio. Adel Al-Kalbani's Al-Baqarah has 1.5 s of it, spread through the file.
- **Its frames aren't padded.** At 44.1 or 22.05 kHz an MP3 frame holds a fraction of a byte more than a whole number, and an encoder adds a byte to some frames to make up for it. One that never does gives a file that plays 0.1 to 0.5% longer than its bytes say at its bitrate, so a tap lands late, and later the further into the file: Kalbani's Al-Insan, 6 minutes at 64 kbps, by 1.7 s at its end. A file is turned away when that comes to more than 100 ms anywhere in it, not only at its end: a stretch without padding followed by one with too much ends even, with every seek in between late. In the 2,736 files of the first 24 reciters it is never more than 1 ms.
- **ffmpeg reports damage while decoding it** (`envelope.ts`). A damaged cover picture isn't damage to the audio: Al-Tablawi's files carry a GIF labelled PNG.
- **It holds no recitation to hear** (`pauses.ts`): its speech, the 95th percentile of its loudness, is under -45 dB. A silent file has no pauses, so its starts would all read as joined and pass the pause check among the reciter's others. On 13 December 2026 the catalog's 6,270 files were at -14 dB in the middle and -32.5 dB at the quietest, Idrees Abkar's Ya-Sin.

The build reads every frame of every file, so a bitrate change, junk or a missing padding byte anywhere in it is found.

### Files in place of the aligner's

A timed file that fails these checks can still be in the catalog, by one of two ways (`serve.ts`):

- **A better copy** (`replace.ts`), for a file below the floor: the same recording, found elsewhere at a better quality. Abdul Basit's murattal is 32 kbps at 11 kHz on mp3quran; archive.org's `halalweb-hwqaarabm_202001` has it at 192 kbps on the same timeline, beginning 100 ms into mp3quran's file and running 9 ppm faster (84 ms more by the end of Al-Baqarah). Its twin item there, `Abdulbasit_Abdulsamad_Mojawwad_MP3_Quran_144`, is another edit: its Al-Baqarah lacks 4.2 s that mp3quran's has, after the 80th minute, which no line carries timings across.
- **A re-encode** (`reencode.ts`), for a file whose only fault is its encoding: a variable bitrate, junk between frames, frames without padding. LAME makes a constant-bitrate MP3 at the source's sample rate and channels, and at its bitrate, or the next standard one up from a variable bitrate's average (64 to 320 kbps). A source below the floor is never re-encoded ([above](#the-files)). It is written without a LAME header: with one, players that read it (ffmpeg, so browsers, and ExoPlayer) skip the encoder's 1,105 samples of delay, and others may not, 25 ms apart. Without it every player decodes the same samples, and the delay is part of the offset the timings move by. Without tags or encoder names either, so the same source, settings and encoder give the same bytes; each re-encode is kept under `~/.cache/bisawt/reencoded/`, by the source's sha256, the settings and the ffmpeg build.

Both start from the file its aligner timed (mp3quran's checked by its sha256, as always), and both must prove that the timings carry over to the file that takes its place (`sameRecording.ts`):

- **The same recording, on one line.** The two are decoded whole, to one 8 kHz channel, never by seeking (which is what goes wrong in such files), and the new one is found in the original by normalised cross-correlation, within a minute either way, near the start, near the end, and every ten minutes between: coarsely over a minute of loudness, then to the sample, within 25 ms, over its loudest 10 s. The offsets must lie on one line, none more than 15 ms off it, with a correlation of at least 0.5 at each place: the same recording matches at 0.86 to 1.0 from mp3quran's 32 kbps 11 kHz files, at 0.7 and up in the hiss of Abdul Basit's mujawwad, and another recording under 0.12. The line may lean by up to 20 parts per million, as the clocks of a file resampled once do, or more where that moves no time by over 15 ms; the timings move by it.
- **All of the voice, and no more.** Neither file may hold voice beyond the stretch the two share on that line: a copy that ends before the last ayah does lacks some of it, and one with an outro or a dua after the last ayah would keep that ayah lit all through, which comparing the shared stretch alone can't see. Where either reaches more than 50 ms past the other (the two MP3 frames an encoder's delay and padding take), its loudest 50 ms there must stay 20 dB below its speech (its 95th percentile; silence counts as 50 dB below the loudest). Over the 583 files the catalog served in place of mp3quran's or QUA's on 9 December 2026, it was 31 dB below or more at every end. Within the stretch the two share, every second where either file has voice must have it in the other, give or take 50 ms: where one has, the other's loudest 50 ms there must be less than 30 dB below its speech. The seconds start every 50 ms, so a silence of 1.2 s or more is found wherever it falls, with the 50 ms either side and the 10 ms the measuring rounds to (seconds end to end missed one from 1.1 to 2.9 s, and seconds a tenth of a second apart one of 1.2 s 5 ms off them). A copy muted or blanked for a few seconds lacks those ayat, which the places above, from a minute in and ten minutes apart, can miss. On 13 December 2026, in six of Abdul Basit's archive.org copies and five re-encodes, the other file was 19.5 dB below its speech at most; a copy muted for seconds is 45 dB below.

Then the new file goes through every check here, and the pause check runs on its own audio. The report lists each file put in place and how the timings moved.

The reciters with files in place of mp3quran's, and why:

- Abdul Basit's murattal (`replace`): all 114 files from the archive.org copy, each 100 ms earlier and 9 ppm faster than mp3quran's. 47 of the copies end 0.5 to 0.9 s before mp3quran's files do (on that line), but mp3quran's is silence there, 36 dB or more below his speech, so they lack none of his voice.
- Abdul Basit's mujawwad (`reencode: [6, 7]`): Al-An'am and Al-A'raf each have 14 or 15 runs of 558 bytes of junk, one every 9 MB of the file (every 561 and 584 s), that ffmpeg skips as "Header missing", about 35 ms each. The re-encodes sit 25 ms later, on one line.
- Abdullah Al-Juhany (`reencode: true`): all 114 files are of variable bitrate at 48 kHz, re-encoded at 128 kbps (160 kbps for the 14 whose average is over 128), 23 ms later.
- Adel Al-Kalbani (15 files): 2 to 12, 18 and 29 have 1 to 19 runs of 1,707 bytes of junk each (107 ms), and Al-Insan and Al-Mursalat (64 kbps) no frame padding.
- Yasser Al-Qurashi (Ya-Sin and As-Saffat): no frame padding; 25 ms later.

No better copy was found for Yasser Al-Dosari's An-Nisa on mp3quran (his 2026 studio set, from QUA, is in instead) (16 kHz, variable bitrate; quranicaudio's and Tarteel's copies both have 0.3 s in three places that it lacks), mp3quran's six 32 kbps files of Muhammad Jibreel (8 and 22 to 26, another recording from the rest of his, which quranicaudio has), or Abdullah Al-Matrood's 35 files at 16 kHz (another recording from quranicaudio's).

### The timings

`surahTimings` (`timings.ts`) puts an aligner's entries in the catalog's shape:

- **Each start sits 200 ms ahead of its voice.** An aligner's starts are at the voice (mp3quran's 40 ms before it, the median for Maher), so a tap there could clip the first consonant. Where the pause after the ayah before is shorter than 400 ms, the start goes halfway into it, so it never takes that ayah's end; where there is no pause, it stays at the voice.
- **Ayah 0 is the basmala.** Al-Fatihah's basmala is its ayah 1, and At-Tawbah has none. Elsewhere a surah without an ayah 0 is one the reciter recorded without the basmala, and its `basmala` is `null`. The isti'adha isn't timed: it falls before the basmala, where `ayahAt` gives `null`.
- **Every pass is kept.** mp3quran lists an ayah recited again as often as it is recited, in order, and QUA's rows do the same. Its first recitation goes in `ayat`, and each time the reciter goes back to it in `again`, placed ahead of its voice by the same rule.
- **An ayah said twice in a row is one pass.** The light is the same either way, and mp3quran's second entry for it often starts mid-ayah, at a phrase the reciter repeats (in Abkar's, Al-Jalil's and Bukhatir's recordings, 38 to 44% of these entries start after the ayah's second word), where a step back shouldn't land. So reciters who only ever do this, like Alafasy and Ghamdi, come out as without it.
- **A return timed inside an ayah's entry goes back to that ayah where it ends.** mp3quran gives the two sayings of the ayah gone back from as one entry around the return: Abkar recites 15:49, begins 15:50, goes back to 15:49, then recites 15:50 again, and 15:50's entry runs from its first word to its last, over the return. Where an entry ends before one before it does, the builder adds a pass of that ayah where the return ends, if the next entry starts 2 s or more later (`RESUME_MS`). mp3quran's own word timings show that ayah's voice coming back in all 21 such returns of the 24 reciters and the 6 prayer recordings built with repeats on 9 December 2026 where the next entry starts 2.5 s to 86 s later, or none follows: within 0.4 s in 17, and 3 to 13 s later in Shatri's and Husary's mujawwad, with their long pauses. In the 17 where the next entry starts within 1.1 s, all in one stretch of Sahl Yassin's An-Nisa, no word of it comes back.
- **A file that repeats a stretch of itself is noted, not refused.** A later pass that is the very audio of an earlier one is the file repeating a stretch of itself, not the reciter going back: an imam's second recitation of an ayah is a new performance. The listener hears that stretch again, and the light follows it as it follows any later pass, so it is on the right ayah all through. The owner doesn't mind an ayah heard again, so the report lists each such stretch under "Where the file repeats itself", and it keeps no reciter out. `sameRecording.ts` looks for the loudest 3 s of each later pass (all of it, if shorter; one under half a second isn't looked for) in each earlier pass of its ayah (from a second before it to a second after), by normalised cross-correlation at 8 kHz, and holds it to the mark that tells a copy of a recording from another, 0.5. On 9 December 2026, over the 456 later passes in 121 surahs of the 25 reciters then listed who go back, a return matched its ayah's earlier pass at 0.28 at most, and a copy at 0.93 to 1.00: all 81 later passes of Ibrahim Al-Dosari's Ibrahim as QUA times it (ayat 1 to 27 four times over, 0.95 to 1.00), and 8 in four more files, each the same audio second by second: Islam Sobhi's Al-Kawthar (the surah twice over), Bandar Baleela's Ash-Shura 24 and 25 (33 s, from 6 s into 24), Nabil Al-Rifai's Ash-Shu'ara 46 to 48 (14 s) and Abdulwadood Haneef's Ali 'Imran 131 (5 s).

Anything else is a problem: a missing or unknown ayah, an ayah first recited no later than the one before it, a pass that starts no later than the one before it, a start that isn't a whole number of milliseconds from 0, the basmala recited again, going back twice in a row, or timings that end more than a second after the file does.

- **Going back twice in a row** is the alignment lost in a stretch it can't follow. An imam goes back, then recites on from there. On 9 December 2026 it happened only in three stretches of the 30 recordings then built: Saleh Al-Habdan's 37:51–53, where mp3quran's words read backwards (the last word of 53, then 52 from its third word, then 51); his Ar-Rahman 41–44, around its refrain; and Sahl Yassin's An-Nisa 53–64, where mp3quran stretches ayah 64 over 404 s and times 63, 60, 59, 58 (for 120 ms), 57, 56 and 54 backwards inside it.

### Where an aligner lost its place

An aligner sometimes loses its place, and the starts can't show it, because the ones it lacks simply aren't there. Khalid Al-Jalil recites An-Naml 64 to 93, goes back to 64 and recites on to 93 again; v4 has one entry for 64, 368.6 s long, over the whole first 65 to 93, and times only the second pass, so 64 would be lit for six minutes. Two checks find this, and either is a problem unless the surah is [repaired](#repairs):

- **An entry with none of its ayah's words** (`lostPlace.ts`). v4 times each word, each time it hears it (QUA's rows carry theirs), and where the alignment is lost, it finds the ayah's words at the two ends of its entry and none between. An entry that holds none of them for over 60 s (`LOST_MS`) is lost. On 9 December 2026, over the 116,107 entries 15 s or longer of the 49 reciters then listed, the longest such stretch was under 6.6 s at the 99th percentile and 11.4 s at the 99.9th, and 41.2 s at most, in a long ayah of Husary's mujawwad (then Kalbani's 35.2 s and Budair's 32.1 s); Al-Jalil's An-Naml 64 holds none for 104.7 s, and Ibrahim Al-Dosari's Ibrahim 22 for 124.3 s. The basmala, which v4 doesn't time by word, isn't checked.
- **The light against an opinion that follows every pass** (`light.ts`). Where QUA times our very bytes ([below](#a-second-opinion)), its rows say what is recited all through a surah, repeats too. The builder lights each surah as the app does (its `passes`) and as QUA's rows do, and a stretch of over 10 s (`LIGHT_MS`) where the two light different ayat is a problem. QUA lights a row's ayah until the next row starts, or 2.5 s after the row ends where none follows sooner (`HEARD_MS`): it leaves an ayah out now and then (Husary's 11:7, Thubaiti's 16:114–116, Luhaidan's 3:199), and its row before ends where that ayah begins, so it says nothing there. On the 49 reciters listed on 9 December 2026, where v4 is right, or no one can tell, the light differs for 7.8 s at most: Al-Jalil's 82:17 and 82:18 have the same words but for «ثُمَّ», and Abkar's 55:69 and 55:71 are the same refrain, so which one he went back to can't be heard. Where v4 lost its place it differs for 19.4 s (Abdullah Al-Khalaf's 55:26–28: he goes back from 28 to 26 and recites on, and v4 times 29 and 30 there), 29.2 s (Muftah Al-Saltani's 5:118–120: he goes back from 120 to 118, which v4 misses), 346 s (Al-Jalil's An-Naml) and 421 s at a stretch (Ibrahim Al-Dosari's Ibrahim). voltarostudio times each ayah once, so it can't do this.

Neither says which aligner lost its place, and QUA can be the one: the same words come round again in Ar-Rahman's refrain. So where either finds a surah lost, or v4's timings of it can't be had at all, the builder takes that surah's timings whole from QUA only where the evidence says v4 is the one that lost it, and QUA's timeline holds up there ([Repairs](#repairs)).

### The pause check

Every pass's start should fall in a pause in the recording: each ayah's first, and each later one; the basmala's isn't held to it (`pauses.ts`, `pauseCheck.ts`).

The builder measures each file's loudness every 10 ms with ffmpeg (`envelope.ts`): one 8 kHz channel, above a 100 Hz cut, averaged over 50 ms. Each level is measured against the voice around it: the loudest level within a second on either side, but never less than the file's speech (its 95th percentile) minus 10 dB. That floor covers pauses longer than two seconds, where no voice is that near. A reciter's voice rises and falls by 10 dB or more within a surah, so measured against the whole file, a soft passage would pass for a pause.

A pause is at least 200 ms that stay a set depth below that voice. Each reciter gets his own depth: the middle of the depths of his files of 3 minutes or more (of all his files, where none is that long). A file's depth is where Otsu's method best splits its levels, measured against the voice, into two groups. One reciter's recordings share their echo and noise, while a short surah, opening on digital silence, would set its bar far below its pauses. Mishary Alafasy's pauses sit 11 dB below his voice, in his echo; Maher Al-Muaiqly's fall 37 dB.

Each start is then:

- **in a pause**, or within 250 ms of one;
- **joined**, with no pause within 2.5 s, where the reciter carried one ayah into the next, as in «الم ۝ اللَّهُ»;
- **off**, with a pause 250 ms to 2.5 s away. These are the failures to look at.

The report also gives a control: the share still in a pause when every start moves 3.7 s, which ought to break them all. On the first three reciters, 2% to 17% stay in a pause when moved, against 92% to 99% unmoved. A recording with many short breaths, like Sudais's, passes more by chance, so its check proves less. Loudness can't tell a joined ayah from a start that is wrong by more than 2.5 s inside continuous recitation, so the report lists every joined start, to check by ear.

The report also lists surahs where moving all the starts by the same amount, up to 3 s in steps of 50 ms, puts at least a quarter more of them in a pause (the middle of the best such shifts). That is the sign of timings measured on another cut of the file. Only shifts that keep the surah's timeline in the file count, from its first pass (the basmala too) to its end: timings late by some amount still have every voice they time at or after the file's start, so a real shift never needs one before it, while a short surah whose pauses come every few seconds can fit one by chance. Nasser Al-Qatami's Quraysh opens on ayah 1 at the file's first moment, and fit 2.5 s earlier, though QUA and voltarostudio agree with three of its four starts and hear ayah 1 begin 0.4 s in.

Where no [second opinion](#a-second-opinion) times at least half of a recording's starts, a reciter passes when at least 90% of his starts are in a pause, at most 3% are off one, and no surah fits better with every start moved more than 1.5 s, unless an opinion that times that surah agrees with at least 98% of its starts as they are ([our own alignment](#our-own-alignment)). Below 90% the check proves too little: Hani Al-Rifai's echo fills his pauses, so 93% of his starts read as joined and his timings can't be told right or wrong. Most reciters' short surahs fit better half a second earlier, which a listener hardly sees; Salah Bukhatir's Ash-Sharh fits 2.6 s later, which they would. The marks were set on 9 December 2026 from the first 21 reciters, where every one who passed had 93% or more in a pause and 2.5% or fewer off.

### A second opinion

Some reciters barely pause, and some fill their pauses with echo. Sudais joins ayat in under 200 ms; only 6% of Hani Al-Rifai's starts read as in a pause. Loudness can't confirm their timings, though they may well be right. Another aligner can: two built apart that hear an ayah begin at the same moment of the same bytes confirm it. `secondOpinion.ts` takes every second opinion there is on a recording's files:

- **QUA** (`qua.ts`), release v5.1.0, where it times mp3quran's files at the address ours come from (mp3quran's v4 addresses redirect there). QUA publishes no checksum of the files it aligned, so for each surah the builder asks mp3quran's CDN, and uses the surah only if the file there has our size and MD5 (the CDN's ETag) and was last changed before QUA's release was cut, on 29 November 2026, when QUA checked that each file was still the one it had aligned. All its rows: every pass it hears, a repeat or a false start too.
- **voltarostudio**'s `quran-word-timings-mp3quran` on Hugging Face, revision `0d8f5e7` (v3.7): its own CTC alignment of 139 mp3quran recordings, made without mp3quran's timings, for the files whose sha256 in its `audio-sha256.csv` is ours. It times each ayah once (one row per ayah, every one of its 866,007), so it can't follow a repeat.
- **Our own alignment** of single surahs, in `catalog/aligned.json` ([below](#our-own-alignment)), of any recording.

Each is compared with where the recording's aligner (v4, or QUA for a reciter it times) hears each pass begin, not with our starts, which sit 200 ms ahead. Each aligner places a start in its own way, the same all through a recording: QUA 40 to 135 ms before v4 (290 ms in Husary's murattal), voltarostudio from 10 ms before to 70 ms after. So an opinion **agrees** on a pass when, less its difference from v4's first passes, one of its starts of that ayah is within 250 ms of the pass's voice, the margin that puts a start in a pause. That difference is measured without the surah judged: the middle of the opinion's median differences in the other surahs it times, at least three of them, or the opinion has no say in that surah. Measured with it, an opinion that times that surah alone takes the surah's error for its own way, and agrees with any shift (eight starts all 3 s early, against our alignment of that surah alone, all "agreed"); three others keep any one of them from setting it either. QUA has a start for every pass; voltarostudio, with one per ayah, confirms one of its passes, usually the first. On the reciters in the catalog on 9 December 2026, QUA agrees on 99.3% of the starts of the 13 it times, and voltarostudio on 97.8% of the 21 it times: it is half a second to a second off on a few percent of some reciters' starts, and its Ibrahim for Ibrahim Al-Dosari is 20 minutes off.

It catches what is wrong. mp3quran's earlier timings (v3) put 22 of Maher's starts and 408 of Minshawi's a second or more from where the voice begins; neither opinion agrees with one of them. And it finds v4's own mistakes: in Alafasy's 8:64 and 64:14 and Ghamdi's 40:42, v4's start is off a pause, and both opinions hear the ayah begin 1.2 to 1.5 s earlier, where v3 has it.

With a second opinion, a start is **confirmed** in a pause, or where an opinion agrees on it, and one off a pause that no opinion agrees on is an **error**: each ayah's first recitation and each later pass alike, which QUA's rows confirm where they time the same pass (in the 21 reciters then listed who go back, on 9 December 2026, 142 of their 191 later passes were in a pause, and QUA confirms 27 more). Counting all of QUA's rows matters: where a reciter begins an ayah, stops after a few words and begins it again after a pause (Abdullah Khayyat's 18:5 and 36:27), QUA's canonical row is the second take, and its row for the first agrees with v4 word for word.

Where the opinions time at least half of a recording's starts, a reciter passes when at least 98% of his starts are confirmed, at most 0.37% are errors, and every surah that fits better with all its starts moved over 1.5 s has the opinions agreeing on at least 98% of its starts as they are. The marks were set on 9 December 2026 from the 24 reciters then in the catalog: the least confirmed had 99.4%, and the most errors were Abdullah Basfar's 23 of 6,236 (0.37%). Fares Abbad's An-Nas fits 1.6 s later, but both opinions agree with all six of its starts: he joins ayat 1 and 2, and 4 and 5, so the shifted starts land on his breaths within the ayat. A recording the opinions time in only a few surahs, as our own alignment does, is held to the [pause check](#the-pause-check).

These pass by the opinions (as built on 9 and 10 December 2026):

| Reciter | In a pause | Second opinions | Confirmed | Errors |
|---|---|---|---|---|
| Abdulrahman Al-Sudais | 92.9% | voltarostudio | 99.4% | 21 |
| Fares Abbad | 96.6% | QUA, voltarostudio | 99.9% | 6 |
| Ali Jaber | 88.7% | QUA, voltarostudio | 99.9% | 1 |
| Hani Al-Rifai | 6.3% | QUA, voltarostudio | 99.4% | 1 |
| Salah Al-Budair | 77.7% | QUA, voltarostudio | 99.8% | 1 |
| Tawfeeq Al-Sayegh | 96.1% | QUA, voltarostudio | 99.9% | 4 |
| Abdullah Khayyat | 88.3% | QUA, voltarostudio | 99.8% | 9 |
| Zaki Daghistani | 82.4% | QUA, voltarostudio | 99.3% | 10 |

No surah has an opinion that disagrees with v4 all through it: per surah, the opinions' median difference stays within a quarter of a second of the recording's, but for voltarostudio's broken Ibrahim. So the builder takes a surah's timings from an opinion only where v4 lost its place ([Repairs](#repairs)).

### Our own alignment

A recording that only QUA times has no second opinion, so a surah whose starts fit better shifted can't be settled by agreement. For such a recording, our own aligner (`scripts/align/align.py`, from the [alignment test](align-test.md): the Quran-trained wav2vec2 model `rabah2026/wav2vec2-large-xlsr-53-arabic-quran-v_final` and a banded Viterbi) can be a second opinion on single surahs: `catalog/aligned.json` keeps, by recording (`recitation`, or `qua/<slug>`) and surah, the full sha256 of the file it heard (the one the recording's aligner timed, under `~/.cache/bisawt/audio/`, not the catalog's copy of it) and where it hears each ayah's voice begin; an entry for any other file is ignored. It needs no GPU for short surahs (half a minute of CPU for each minute of audio): `python3 -I scripts/align/align.py <name> 93 … 114 --device cpu --files <folder of the recording's files, named 093.mp3 …>`, whose `onsets` are the `ayat` kept. It has aligned Juz 'Amma (93 to 114) of Raad Al-Kurdi and Hassan Saleh:

- It agrees with QUA on every one of the 157 starts of each, within 250 ms of QUA's, less QUA's steady 120 ms (Raad) and 140 ms (Hassan) before it, measured on the other 21 surahs and the same in each; on Raad's Az-Zalzalah (which fit 3 s later) and Hassan's Al-Ikhlas (2.6 s earlier) within 140 ms. Both were false alarms: Raad's Az-Zalzalah basmala begins at the file's first voice and four of its starts sit in pauses, and Hassan's Al-Ikhlas starts in pauses but for ayah 4, joined to 3; their pauses come every 3 s or so, which a 3 s shift lands on by chance.
- It tells a real misfit from a right one: on Salah Bukhatir's Ash-Sharh, where mp3quran's earlier timings (v3) fit 2.6 s later, it agrees with v3 on only three of the eight starts (v3 drifts to 0.76 s off by ayah 8), and with v4 on all of ayat 2 to 8, within 60 ms (it can't time ayah 1 of a surah recorded without the basmala, which it needs).

### Repairs

Where other aligners agree on what v4 got wrong, the builder takes their word (`repairs.ts`), and each reciter's report lists every repair, by start or by surah:

- **A start off a pause, which every opinion hears elsewhere, in a pause.** Where v4's start is off a pause and no opinion agrees with it, and every opinion, at least two, hears the ayah begin within 250 ms of the others (each less its own difference from v4), the builder takes their mean as the ayah's voice, if it falls between the entries before and after the ayah's and the start it gives, 200 ms ahead by the same rule, is in a pause. Only an ayah's first recitation: QUA alone times the later passes, and one opinion can't outvote the aligner. On 9 December 2026 this mended 47 starts in 15 of the 54 reciters then listed, Alafasy's 8:64 and 64:14 and Ghamdi's 40:42 among them, moved 1.2 to 1.5 s earlier, and 9:38 in five reciters, where v4 starts late.
- **A surah where v4 lost its place, taken whole from QUA.** Where [either lost-place check](#where-an-aligner-lost-its-place) finds a surah lost, or v4's timings of it can't be had at all (going back twice in a row, among others), and QUA times it on the same bytes, the builder takes every pass of QUA's timings of it, but only where the evidence says v4 is the one that lost its place:
  - v4's timings of the surah can't be had at all; or
  - v4's own words say so (an entry with none of its ayah's words for over 60 s), or another opinion, voltarostudio or our alignment, sides with QUA against v4 (in a stretch where the two part, where the light differs or v4's entry holds none of its words, it hears an ayah begin at one of QUA's passes of it and at none of v4's), and no opinion sides with v4 the other way round, which leaves it split.

  Where nothing but another opinion siding with v4 speaks, v4 isn't shown right either: an opinion that times each ayah once can't follow a return, and puts the ayah after it where the return begins, as v4 does when it misses the return (Al-Ajmi goes back from 69:24 to 19, and both v4 and voltarostudio have 25 begin there). So the surah isn't taken, and the light check's difference stays a problem.

  QUA's timeline must then hold its shape, not lose its own place, and be confirmed on at least 98% of its starts in that surah, the share the second opinions' check holds a whole recording to: in a pause, or agreed by voltarostudio, our alignment, or v4's own timings, which lose their place in a stretch, not all through (in Al-Jalil's An-Naml v4 times the second pass of 65 to 93 as QUA does, and voltarostudio the first). It goes on v4's reference first: each pass moves by QUA's own difference from v4, measured on the reciter's other surahs, since QUA hears an ayah begin 40 to 290 ms before v4 does, and its starts would otherwise sit that much earlier than the reciter's others. Its starts then face the pause check with the reciter's others, confirmed by the same opinions. Its light is then QUA's, so the light check has nothing left to compare there. Where the evidence is split or missing, or QUA's timeline doesn't hold up, the reciter is out, the reason in his report.

  Taken this way: Al-Jalil's An-Naml (v4's 64 holds none of its words for 104.7 s, voltarostudio sides with QUA at 27 of 65 to 93, timing them in the first pass, and QUA's timeline is confirmed on 122 of 123 starts), Al-Khalaf's Ar-Rahman (voltarostudio sides with QUA at 28 to 30, and all 81 of QUA's starts are confirmed), each 130 ms later on v4's reference, and Ibrahim Al-Dosari's Ibrahim (v4's ayah 22 holds none of its words for 124.3 s; 100 ms later, all 133 of its starts confirmed).

## Who is left out, and why

Every reciter in `catalog/reciters.json` is built and passes; these recordings were tried and are not in it (their audio isn't kept):

- **Muhammad Siddiq Al-Minshawi's mujawwad** (mp3quran's `muhammad-minshawi/r2`), the most asked for: no other aligner times it, only 78.1% of its starts are in a pause (21.3% joined; Al-'Asr has none of its 3, An-Nas one of 6), and v4 loses its place in Al-An'am (ayah 51's entry holds none of its words for 220 s), goes back twice in a row in Al-An'am, Al-Anbya and Ad-Dukhan, and has the basmala twice in Al-Ikhlas. No source can time those surahs.
- **Maher Al-Muaiqly's murattal** (`maher-muaiqly/r1`): the pause depth his files give (38.8 dB) leaves 99.6% of his starts joined, so only QUA can confirm them, and it agrees on 97.8%, under 98%. There are no errors, and the light differs from QUA's for 12.5 s in all, so his timings are likely right, but the check can't show it.
- **Mahmoud Ali Al-Banna's mujawwad** (`mahmoud-banna/r2`): only voltarostudio times it, and 97.5% of its 6,291 starts are confirmed, under 98%, with 34 errors (0.54%), over 0.37%, spread over 24 surahs, 0.4 to 2.5 s from a pause, with no pattern to mend. 88.1% are in a pause, and mp3quran times none of his basmalas.
- **Muhammad Al-Muhaisni** (`muhammad-muhaisni/r1`), a prayer recording that goes back 96 times: no other aligner times him, so the pause check is the gate, and he fails it: 84.2% of his 6,072 starts in a pause (under 90%), 6.5% off (over 3%), and Al-'Asr fits 2.9 s later. v4 goes back twice in a row in Al-'Ankabut and Al-Haqqah, with no opinion that times every pass to take them from, and Al-An'am's file is damaged ("Header missing") with timings past its end.
- **Hatem Fareed Al-Waer**: the pause check, with 88.9% of his starts in a pause and 4.4% off.
- **Saleh Al-Habdan** and **Sahl Yassin**: v4 goes back twice in a row ([above](#the-timings)).
- **Muftah Al-Saltani**: only the light check finds his Al-Ma'idah lost. He goes back from 120 to 118 at 41:54, which v4 misses: it times nothing from 41:47.7 until 119 at 42:23.6, so 120 stays lit through 118 and 119 again. QUA follows him, and is very likely right, but v4's words can't show a gap between its entries, and no other aligner times him, so nothing says which one lost its place.
- **Ahmad Al-Ajmi**, a prayer recording that goes back 124 times: of his five surahs where v4 lost its place around a return, Sad (v4 goes back twice in a row; QUA's timeline confirmed on all 100 starts) and Az-Zumar (voltarostudio sides with QUA at ayah 16; 81 of 81) would be taken from QUA, but three can't be. Al-Mulk is split: v4's 12 holds none of its words for 63.9 s, but voltarostudio has 12 begin with v4, at 2:28.4, where QUA hears him go back from 11 to 6. In Al-Haqqah, v4 and voltarostudio have 25 begin at 3:40.7, where QUA hears him go back from 24 to 19, and nothing else says v4 lost its place. In Al-Ma'arij voltarostudio sides with QUA at 22 and 23, but QUA's timeline is confirmed on only 61 of its 65 starts (93.8%). In Al-Mulk and Al-Haqqah the timings themselves suggest QUA is right, but no aligner built apart shows it.
- **Muhammad Jibreel** on quranicaudio (QUA's `mohammed_jibreel_qdc`): QUA has no row for 3:38, and marks 9.6 s of silence after 3:37 where he recites it, so Ali 'Imran can't be timed. mp3quran's copy of the same surah (which v4 times) is other bytes, and six of mp3quran's files of him are another recording, so neither source times all 114.
- **Abdullah Al-Matrood**: 35 of his files on mp3quran are 16 kHz, and quranicaudio's copies are another recording.
- **Yasser Al-Dosari's Tarteel set** (QUA's `yasser_al_dosari_tarteel`, mp3quran's recording trimmed): its Al-'Ankabut is 16 kHz, under the floor, and every file is trimmed to the ayat, so no surah has its basmala. His 2026 studio set (`yasser-dosari`, from QUA) is in instead.
