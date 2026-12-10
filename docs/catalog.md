# The catalog

For each reciter and surah, the catalog holds the exact audio file, when each ayah starts in it, and the file's checksum. Timings only match the file they were measured on, so the builder downloads those exact files, and they are what goes to our storage.

- `catalog/reciters.json`: the reciters, edited by hand. It is the source of truth.
- `scripts/catalog/`: the builder, which reads mp3quran.net's timings and the audio.
- `packages/catalog` (`@bisawt/catalog`): the catalog's types and reading, the surahs, and `catalog.json`, the copy the app ships with.

## What the app ships

- `SURAHS` (`packages/catalog/src/surahs.json`): the 114 surahs with their Arabic and English names, one spelling each, and their ayah counts, from quran.com's chapter list, with the counts checked against DigitalKhatt's text.
- `catalog.json`: the reciters and their timings. The app bundles it, so even a first launch from the car has everything, and refreshes it from our storage, so a new reciter or a timing fix needs no store update. Read it with `parseCatalog`, which leaves out a reciter whose entry is broken rather than failing the rest. The iOS and Android players read it with their own ports of `parseCatalog` and `ayahAt`, and all three run `packages/catalog/src/cases.json`, so they agree on what each time recites and on which reciters are broken: a check added here needs a case there.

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

Where mp3quran's file for a surah won't do, two fields put another in its place (see [Files in place of mp3quran's](#files-in-place-of-mp3qurans)):

```json
{ "id": "abdulbasit", "recitation": "abdulbasit-abdulsamad/r3", …, "replace": { "from": "https://archive.org/download/halalweb-hwqaarabm_202001/hwqaarabm{surah:03d}.mp3", "sha256": { "1": "6fce9a74…", … } } }
{ "id": "juhany", "recitation": "abdullah-juhani/r1", …, "reencode": true }
```

- `replace`: a better copy of the same recording for the surahs listed under `sha256`, from the address `from` with the surah's number in it, pinned by its sha256.
- `reencode`: the surahs whose file is re-encoded, or `true` for all.

A recording mp3quran doesn't time can come from QUA instead, by `qua`, its slug in QUA's release, in place of `recitation` (see [QUA](#qua)):

```json
{ "id": "raad-kurdi", "qua": "raad_al_kurdi_yt", "name": { "ar": "رعد محمد الكردي", "en": "Raad Al-Kurdi" }, "style": "murattal" }
```

Recordings made in prayer are in, as `murattal`: the catalog carries every pass (`again`), and the players light whatever ayah is being recited. The build's report counts the returns. Idrees Abkar, Salah Bukhatir and Khalid Al-Jalil joined this way on 9 December 2026, and Nasser Al-Qatami later that day ([below](#tried-on-9-december-2026-the-final-round)); Ahmad Al-Ajmi joined then too, and was taken off when his repairs were [re-judged](#re-judged-on-9-december-2026-with-the-fixes); Hatem Fareed Al-Waer fails the pause check (88.9% of starts in a pause, 4.4% off), Saleh Al-Habdan and Sahl Yassin go back twice in a row (below), and Muhammad Al-Muhaisni does both ([below](#built-on-10-december-2026)).

## Commands

- `bun run catalog:survey` checks every reciter on the list without downloading the audio. For each file it reads the size and the first 64 KB, and it checks that mp3quran's release accepted the timings, and their shape. 64 KB can't show what comes after them, so the survey also compares the file's size at the first frames' bitrate with its playing time in mp3quran's release, and says it can't tell about a file where the two differ by more than 100 ms and 0.01% (the first 24 reciters' 2,736 files differ by 263 ms at most, in a two-hour Al-Baqarah): a bitrate change further in, junk, or frames without padding, which the build reads the whole file for. It writes the table to edit the list from, `~/.cache/bisawt/shortlist.md`, with every other timed Hafs recording under it.
- `bun run catalog:build [id …]` builds the reciters named, or all of them. It downloads the files into `~/.cache/bisawt/audio/<recitation>/` (`audio/maher-muaiqly/r3/001.mp3`; once; three at a time), by the recording rather than the reciter, so a reciter given another `recitation` gets that recording's files, runs every check below, and writes `packages/catalog/catalog.json` in the list's order. A reciter not built this time keeps his surahs, with his name and style as the list now has them, if they still pass the catalog's checks. One whose files or timings fail is left out. It writes a report per reciter to `~/.cache/bisawt/reports/<id>.md`.

The build stops, rather than leave a reciter out, when mp3quran's release didn't accept a surah's timings, or when a downloaded file isn't the one it timed (its sha256 differs). Either means the timings can't be trusted for that file: delete the file to download it again, and if it still differs, mp3quran has replaced it since the release.

Everything downloaded stays under `~/.cache/bisawt`: mp3quran's answers in `mp3quran/` (delete it to ask again), the second opinions in `qua/` and `voltaro/`, the audio, and each file's loudness in `levels/`, kept by checksum and by how it was measured, so a rebuild decodes only new files and a change to the measuring decodes them all again. ffmpeg must be installed.

The build keeps every file the catalog names under its key in `~/.cache/bisawt/files/` (`files/muaiqly/001.82cba81f14ee.mp3`): exactly those bytes, as a hard link to mp3quran's download, a better copy or a re-encode, so nothing is stored twice. For a reciter it keeps from an earlier build, it links mp3quran's download once its sha256 is checked. `bun run dev:audio` serves that folder, and it is what goes to our storage. Nothing is uploaded yet. Copying the folder to R2 comes with the storage.

## mp3quran

The timings are mp3quran's v4 release `2026.10.8`, published on 4 December 2026 and pinned in `RELEASE` (`scripts/catalog/mp3quran.ts`). mp3quran made them by its own forced alignment of the Quran's text to each recording. A release never changes: a correction comes as a new one, so moving to it is a reviewed rebuild, and a diff of `catalog.json` shows what moved.

- `https://api.mp3quran.net/v4/recitations?all=true&has=ayah_timings&locale=ar` (and `en`): the recordings with timings, each with its `code`, its numeric `id`, its riwayah, and its audio: a surah's file is `audio.base` followed by `audio.files.original`, `{surah:03d}.mp3`.
- `https://cdn.mp3quran.net/timings/<release>/manifest.json`: whether the release accepted each recording's surahs, or turned them away (a failed alignment, the wrong surah, silence).
- `https://cdn.mp3quran.net/timings/<release>/recitations/<id>.json`: a recording's timings, 2 to 3 MB. For each surah, the sha256 and size of the file it was timed on (`word_timings.audio`), and its ayat as recited (`ayah_timings.ayahs`), each `[ayah, start, end]` in milliseconds.

### Why v4

The catalog took its timings from mp3quran's v3 API until 9 December 2026, when a test compared it with v4, with our own forced alignment (a Quran-trained wav2vec2 model), and with a ground truth: everyayah.com's per-ayah files for Husary and Minshawi, cut from the same recordings and found in mp3quran's files.

- v4 is timed on the very files we build from: each surah's sha256 matched our downloads, all 114 of each of the 21 reciters then built.
- It is as close to the ground truth as our own alignment: the same pause as the cut for 661 of Husary's 662 starts and 924 of Minshawi's 928, against 619 and 561 of 799 for v3. It puts 6,234 of Maher's 6,236 starts in the same pause as our alignment, and where they differ, v4 is right: a held «نٓ», surahs recorded without the basmala, repeats.
- It fixes v3's mistakes. In Maher's recording alone, v3 starts ayah 1 after «ال» of «الم» or «الر» in 11 surahs (13:1 by 9.5 s), and the next ayah inside the held letters of «يس» or «حم» in 11 more.
- Its basmala is within 150 ms of our alignment's in all 112 of Maher's surahs. The builder used to find the basmala in the pauses before ayah 1, which put it 7 s late in Ar-Ra'd and Hud, after a late ayah 1.
- 13 of the 21 reciters passed every check on v4, against 8 on v3: Husary's murattal, Minshawi, Abkar, Bukhatir and Jalil joined (the last three left out as prayer recordings until the catalog carried every pass). Most of those still failing have few pauses at the depth the pause check measures (Sudais, Rifai, Budair, Jaber, Banna), and our alignment, built apart, fails them in the same places.

## QUA

Quranic Universal Audio (`github.com/QUD-Technologies/quranic-universal-audio`) publishes its own forced alignment of 242 recordings, among them some mp3quran lacks, as release zips. The catalog reads release v5.1.0 (`qua.ts`): its index and catalog are pinned by sha256, and each recording's zip by the index's. It is the second opinion on mp3quran's timings ([below](#a-second-opinion)), and the source of a reciter listed by `qua`:

- **The audio** is fetched from the addresses in QUA's catalog as QUA's `download_audio.py` does (`quaSource.ts`): a file as it is, a YouTube video's best audio by yt-dlp (`YT_DLP` names it, if `yt-dlp` isn't on the path). QUA's script asks YouTube as its Android app does, which YouTube now answers with pictures only; yt-dlp's own default works. It is kept under `~/.cache/bisawt/audio/qua/<slug>/`.
- **The timings** are QUA's rows, from where the surah starts in that audio (`chapter_offsets_ms`), and its basmala from `specials.json`. QUA lists every recited span as a row: besides each ayah's canonical one, its first complete take, a repeat, a false start and a partial take are rows too (`canonical: false`). Every row goes through the same rules as mp3quran's entries ([below](#the-timings)), so the light follows a QUA reciter's repeats as it does an mp3quran one's, and a false start of an ayah runs on into its full take as one pass. Each row carries its words (QUA's word tier), for the [lost-place check](#where-an-aligner-lost-its-place).
- **The file** the catalog names is our constant-bitrate MP3 of that audio, at the rate QUA aligned (192 kbps, 44.1 kHz, its channels), made as a [re-encode](#files-in-place-of-mp3qurans) is, and found on the audio's timeline the same way; the timings move by it. Like any catalog file, it is pinned by its sha256 in `catalog.json`, and its size and playing time are there.
- **The survey** lists such a reciter without checking him: there is nothing to read ahead of the build.
- **What can't be checked.** QUA publishes no checksum or playing time of the audio it aligned. Its release cut checked that each file was still the one it aligned, to 2 s, but its figures aren't in the release. So the pause check, run on our file, is the gate, and the timings must end within the file, as always.

Tried on 9 December 2026:

- Raad Al-Kurdi's 2026 studio set (`raad_al_kurdi_yt`, verified, no repeats): 95.2% of his starts in a pause and 2.8% off, but Az-Zalzalah fit better with every start 3 s later. QUA was right there: the surah's first voice, the basmala, begins where QUA puts it, ayah 1 starts in the pause after it, and four more starts sit in pauses; QUA joins ayat 2, 3 and 5 to the ones before, and the pauses of this short surah come every 3 s or so, which a 3 s shift lands on by chance, as in Fares Abbad's An-Nas. [Our own alignment](#our-own-alignment) now settles it.
- Hassan Saleh (`hassan_mohammed_saleh_way2quran`, verified). mp3quran's timings for him stop at ayah 26 of Ash-Shura, and way2quran's recording, which QUA times, is another one; 95 of its files lack frame padding and were re-encoded at their 112 kbps. 99.6% of his starts are in a pause and 0.2% off, but Al-Ikhlas fit better with every start 2.6 s earlier, the same way: its basmala begins at the file's first voice, ayat 1 to 3 start in pauses, and only ayah 4, joined to 3, doesn't. Our own alignment settles it too, and he joined on 10 December 2026 ([below](#built-on-10-december-2026)).
- Yasser Al-Dosari's Tarteel set (`yasser_al_dosari_tarteel`, mp3quran's recording trimmed) fails: its Al-'Ankabut is 16 kHz, under the floor, and every file is trimmed to the ayat, so no surah has its basmala.
- Muhammad Jibreel on quranicaudio (`mohammed_jibreel_qdc`): QUA has no row for 3:38, and marks 9.6 s of silence after 3:37 where he recites it, so Ali 'Imran can't be timed. mp3quran's copy of the same surah (which v4 times) is other bytes, and six of mp3quran's files of him are another recording, so neither source times all 114. He is out.
- YouTube turned about one request in five away as a bot's, asking to sign in; asked again minutes later, it answered (Al-Fatihah took several tries). The builder tries each three times, and a rerun fetches only what is missing.

## Checks

### The files

A file is turned away if:

- **Its bitrate varies.** Players find a time in a constant-bitrate MP3 by arithmetic, so a tap on an ayah lands on it exactly. In a variable-bitrate file they guess from a 100-point table, which in a two-hour surah lands a tap seconds away from its ayah. LAME's `Xing` tag marks a variable bitrate even when the first frames agree.
- **It is under 64 kbps or 22.05 kHz.** Below these, MP3 drops the treble that tells sīn from shīn and gives ṣād its hiss. At 48 kbps an encoder keeps little above 10 kHz, and a 16 kHz file nothing above 8 kHz. Recitation is a single voice, so 64 kbps keeps it clear. mp3quran's 32 kbps recordings, such as Abdul Basit's murattal, are below the line. A variable bitrate is held to it on average. No re-encode lifts a file over it: one at 64 kbps of a 48 kbps file has no more treble than its source, so a source below the line is refused, never re-encoded, whether mp3quran's or QUA's.
- **It has junk between frames** worth more than 100 ms. Seeking by arithmetic counts junk as audio. Adel Al-Kalbani's Al-Baqarah has 1.5 s of it, spread through the file.
- **Its frames aren't padded.** At 44.1 or 22.05 kHz an MP3 frame holds a fraction of a byte more than a whole number, and an encoder adds a byte to some frames to make up for it. One that never does gives a file that plays 0.1 to 0.5% longer than its bytes say at its bitrate, so a tap lands late, and later the further into the file: Kalbani's Al-Insan, 6 minutes at 64 kbps, by 1.7 s at its end. A file is turned away when that comes to more than 100 ms. In the 2,736 files of the first 24 reciters it is never more than 1 ms.
- **ffmpeg reports damage while decoding it.**

The build reads every frame of every file, so a bitrate change, junk or a missing padding byte anywhere in it is found.

### Files in place of mp3quran's

A timed file that fails these checks can still be in the catalog, by one of two ways. Both start from the file mp3quran timed (its sha256 checked as always), and both must prove that mp3quran's timings carry over to the file that takes its place: `sameRecording.ts` decodes the two whole, to one 8 kHz channel, never by seeking (which is what goes wrong in such files), and finds the new one in mp3quran's by normalised cross-correlation near the start, near the end, and every ten minutes between. The offsets must lie on one line, none more than 15 ms off it, with a correlation of at least 0.5 where the voice is loudest at each place: the same recording matches at 0.86 to 1.0 from mp3quran's 32 kbps 11 kHz files, at 0.7 and up in the hiss of Abdul Basit's mujawwad, and another recording under 0.12. The line may lean by up to 20 parts per million, as the clocks of a file resampled once do; mp3quran's timings move by it. Neither file may hold voice beyond the stretch the two share on that line: a copy that ends before the last ayah does lacks some of it, and one with an outro or a dua after the last ayah would keep that ayah lit all through, which comparing the shared stretch alone can't see. Where either reaches more than 50 ms past the other (the two MP3 frames an encoder's delay and padding take), its loudest 50 ms there must stay 20 dB below its speech (its 95th percentile). Over the 583 files the catalog then served in place of mp3quran's or QUA's (added 9 December 2026), it was 31 dB below or more at every end. Then the new file goes through every check here, and the pause check runs on its own audio. The report lists each file put in place and how the timings moved.

- **A better copy** (`replace.ts`), for a file below the floor: the same recording, found elsewhere at a better quality. Abdul Basit's murattal is 32 kbps at 11 kHz on mp3quran; archive.org's `halalweb-hwqaarabm_202001` has it at 192 kbps on the same timeline, beginning 100 ms into mp3quran's file and running 9 ppm faster (84 ms more by the end of Al-Baqarah). Its twin item there, `Abdulbasit_Abdulsamad_Mojawwad_MP3_Quran_144`, is another edit: its Al-Baqarah lacks 4.2 s that mp3quran's has, after the 80th minute, which no line carries timings across. Others found none: Yasser Al-Dosari's An-Nisa (16 kHz, variable bitrate on mp3quran) lacks 0.3 s in three places that quranicaudio's and Tarteel's copies both have; mp3quran's six 32 kbps files of Muhammad Jibreel (8 and 22 to 26) are another recording from the rest of his, which quranicaudio has; and Abdullah Al-Matrood's 35 files at 16 kHz are another recording from quranicaudio's.
- **A re-encode** (`reencode.ts`), for a file whose only fault is its encoding: a variable bitrate, junk between frames, frames without padding. LAME makes a constant-bitrate MP3 at the source's sample rate and channels, and at its bitrate, or the next standard one up from a variable bitrate's average. A source below the floor is never re-encoded ([above](#the-files)). It is written without a LAME header: with one, players that read it (ffmpeg, so browsers, and ExoPlayer) skip the encoder's 1,105 samples of delay, and others may not, 25 ms apart. Without it every player decodes the same samples, and the delay is part of the offset the timings move by. Without tags or encoder names either, so the same source, settings and encoder give the same bytes; each re-encode is kept under `~/.cache/bisawt/reencoded/`, by the source's sha256 and a hash of the settings and the ffmpeg version.

Built this way on 9 December 2026:

- Abdul Basit's murattal: all 114 files from the archive.org copy, each 100 ms earlier and 9 ppm faster than mp3quran's; 6,234 of 6,236 starts in a pause. 47 of the copies end 0.5 to 0.9 s before mp3quran's files do (on that line), but mp3quran's is silence there, 36 dB or more below his speech, so they lack none of his voice.
- Abdul Basit's mujawwad: Al-An'am and Al-A'raf re-encoded. Each has 14 or 15 runs of 558 bytes of junk, one every 9 MB of the file (every 561 and 584 s), that ffmpeg skips as "Header missing", about 35 ms each. The re-encodes sit 25 ms later, on one line.
- Abdullah Al-Juhany: all 114 files, variable bitrate at 48 kHz, re-encoded at 128 kbps (160 kbps for the 14 whose average is over 128), 23 ms later.
- Adel Al-Kalbani: 15 files re-encoded: 2 to 12, 18 and 29 have 1 to 19 runs of 1,707 bytes of junk each (107 ms), and Al-Insan and Al-Mursalat (64 kbps) no frame padding.
- Yasser Al-Qurashi: Ya-Sin and As-Saffat, without frame padding, re-encoded, 25 ms later.

### The timings

`surahTimings` (`scripts/catalog/timings.ts`) puts mp3quran's in the catalog's shape:

- **Each start sits 200 ms ahead of its voice.** mp3quran's starts are at the voice (40 ms before it, the median for Maher), so a tap there could clip the first consonant. Where the pause after the ayah before is shorter than 400 ms, the start goes halfway into it, so it never takes that ayah's end; where there is no pause, it stays at the voice.
- **Ayah 0 is the basmala.** Al-Fatihah's basmala is its ayah 1, and At-Tawbah has none. Elsewhere a surah without an ayah 0 is one the reciter recorded without the basmala, and its `basmala` is `null`. The isti'adha isn't timed: it falls before the basmala, where `ayahAt` gives `null`.
- **Every pass is kept.** mp3quran lists an ayah recited again as often as it is recited, in order, and QUA's rows do the same. Its first recitation goes in `ayat`, and each time the reciter goes back to it in `again`, placed ahead of its voice by the same rule.
- **An ayah said twice in a row is one pass.** The light is the same either way, and mp3quran's second entry for it often starts mid-ayah, at a phrase the reciter repeats (in Abkar's, Al-Jalil's and Bukhatir's recordings, 38 to 44% of these entries start after the ayah's second word), where a step back shouldn't land. So reciters who only ever do this, like Alafasy and Ghamdi, come out as before.
- **A return timed inside an ayah's entry goes back to that ayah where it ends.** mp3quran gives the two sayings of the ayah gone back from as one entry around the return: Abkar recites 15:49, begins 15:50, goes back to 15:49, then recites 15:50 again, and 15:50's entry runs from its first word to its last, over the return. Where an entry ends before one before it does, the builder adds a pass of that ayah where the return ends, if the next entry starts 2 s or more later (`RESUME_MS`). mp3quran's own word timings show that ayah's voice coming back in all 21 such returns of the 24 reciters and the 6 prayer recordings built with repeats where the next entry starts 2.5 s to 86 s later, or none follows: within 0.4 s in 17, and 3 to 13 s later in Shatri's and Husary's mujawwad, with their long pauses. In the 17 where the next entry starts within 1.1 s, all in one stretch of Sahl Yassin's An-Nisa, no word of it comes back.
- **A file that repeats a stretch of itself is noted, not refused.** A later pass that is the very audio of an earlier one is the file repeating a stretch of itself, not the reciter going back: an imam's second recitation of an ayah is a new performance. The listener hears that stretch again, and the light follows it as it follows any later pass, so it is on the right ayah all through. The owner doesn't mind an ayah heard again (10 December 2026), so the report lists each such stretch under "Where the file repeats itself", and it keeps no reciter out. `sameRecording.ts` looks for the loudest 3 s of each later pass in each earlier pass of its ayah (from a second before it to a second after), by normalised cross-correlation at 8 kHz, and holds it to the mark that tells a copy of a recording from another, 0.5. On 9 December 2026, over the 456 later passes in 121 surahs of the 25 reciters then listed who go back, a return matched its ayah's earlier pass at 0.28 at most, and a copy at 0.93 to 1.00: all 81 later passes of Ibrahim Al-Dosari's Ibrahim as QUA times it (ayat 1 to 27 four times over, 0.95 to 1.00), and 8 in four more files, each the same audio second by second: Islam Sobhi's Al-Kawthar (the whole surah twice over), Bandar Baleela's Ash-Shura 24 and 25 (33 s, from 6 s into 24), Nabil Al-Rifai's Ash-Shu'ara 46 to 48 (14 s) and Abdulwadood Haneef's Ali 'Imran 131 (5 s). From 9 to 10 December 2026 the build refused such a file, and with it those five reciters ([below](#re-judged-on-9-december-2026-with-the-fixes)).

Anything else is a problem: a missing or unknown ayah, an ayah first recited no later than the one before it, the basmala recited again, going back twice in a row, or timings that end more than a second after the file does.

- **Going back twice in a row** is mp3quran's alignment lost in a stretch it can't follow. An imam goes back, then recites on from there. On 9 December 2026 it happened only in three stretches of the 30 recordings: Saleh Al-Habdan's 37:51–53, where mp3quran's words read backwards (the last word of 53, then 52 from its third word, then 51); his Ar-Rahman 41–44, around its refrain; and Sahl Yassin's An-Nisa 53–64, where mp3quran stretches ayah 64 over 404 s and times 63, 60, 59, 58 (for 120 ms), 57, 56 and 54 backwards inside it.

### Where an aligner lost its place

mp3quran's alignment sometimes loses its place, and the starts can't show it, because the ones it lacks simply aren't there. Khalid Al-Jalil recites An-Naml 64 to 93, goes back to 64 and recites on to 93 again; v4 has one entry for 64, 368.6 s long, over the whole first 65 to 93, and times only the second pass, so 64 would be lit for six minutes. Two checks find this, and either is a problem:

- **An entry with none of its ayah's words** (`lostPlace.ts`). v4 times each word, each time it hears it (QUA's rows carry theirs), and where the alignment is lost, it finds the ayah's words at the two ends of its entry and none between. An entry that holds none of them for over 60 s (`LOST_MS`) is lost. On 9 December 2026, over the 116,107 entries 15 s or longer of the 49 reciters then listed, the longest such stretch was under 6.6 s at the 99th percentile and 11.4 s at the 99.9th, and 41.2 s at most, in a long ayah of Husary's mujawwad (then Kalbani's 35.2 s and Budair's 32.1 s); Al-Jalil's An-Naml 64 holds none for 104.7 s, and Ibrahim Al-Dosari's Ibrahim 22 for 124.3 s. The basmala, which v4 doesn't time by word, isn't checked.
- **The light against an opinion that follows every pass** (`light.ts`). Where QUA times our very bytes ([below](#a-second-opinion)), its rows say what is recited all through a surah, repeats too. The builder lights each surah as the app does (`ayahAt`) and as QUA's rows do, and a stretch of over 10 s (`LIGHT_MS`) where the two light different ayat is a problem. QUA lights a row's ayah until the next row starts, or 2.5 s after the row ends where none follows sooner (`HEARD_MS`): it leaves an ayah out now and then (Husary's 11:7, Thubaiti's 16:114–116, Luhaidan's 3:199), and its row before ends where that ayah begins, so it says nothing there. On the 49 reciters then listed, where v4 is right, or no one can tell, the light differs for 7.8 s at most: Al-Jalil's 82:17 and 82:18 have the same words but for «ثُمَّ», and Abkar's 55:69 and 55:71 are the same refrain, so which one he went back to can't be heard. Where v4 lost its place it differs for 19.4 s (Abdullah Al-Khalaf's 55:26–28: he goes back from 28 to 26 and recites on, and v4 times 29 and 30 there), 29.2 s (Muftah Al-Saltani's 5:118–120: he goes back from 120 to 118, which v4 misses), 346 s (Al-Jalil's An-Naml) and 421 s at a stretch (Ibrahim Al-Dosari's Ibrahim). voltarostudio times each ayah once, so it can't do this.

Neither says which aligner lost its place, and QUA can be the one: the same words come round again in Ar-Rahman's refrain. So where either finds a surah lost, the builder takes that surah's timings whole from QUA only where the evidence says v4 is the one that lost it, and QUA's timeline holds up there ([Repairs](#repairs)); otherwise the reciter is out.

### The pause check

Every pass's start should fall in a pause in the recording: each ayah's first, and each later one.

The builder measures each file's loudness every 10 ms with ffmpeg: one 8 kHz channel, above a 100 Hz cut, averaged over 50 ms. Each level is measured against the voice around it: the loudest level within a second on either side, but never less than the file's speech (its 95th percentile) minus 10 dB. That floor covers pauses longer than two seconds, where no voice is that near. A reciter's voice rises and falls by 10 dB or more within a surah, so measured against the whole file, a soft passage would pass for a pause.

A pause is at least 200 ms that stay a set depth below that voice. Each reciter gets his own depth: the middle of the depths of his files over 3 minutes. A file's depth is where Otsu's method best splits its levels, measured against the voice, into two groups. One reciter's recordings share their echo and noise, while a short surah, opening on digital silence, would set its bar far below its pauses. Mishary Alafasy's pauses sit 11 dB below his voice, in his echo; Maher Al-Muaiqly's fall 37 dB.

Each start is then:

- **in a pause**, or within 250 ms of one;
- **joined**, with no pause within 2.5 s, where the reciter carried one ayah into the next, as in «الم ۝ اللَّهُ»;
- **off**, with a pause 250 ms to 2.5 s away. These are the failures to look at.

The report also gives a control: the share still in a pause when every start moves 3.7 s, which ought to break them all. On the first three reciters, 2% to 17% stay in a pause when moved, against 92% to 99% unmoved. A recording with many short breaths, like Sudais's, passes more by chance, so its check proves less. Loudness can't tell a joined ayah from a start that is wrong by more than 2.5 s inside continuous recitation, so the report lists every joined start, to check by ear. The report also lists surahs whose starts fit at least a quarter better when all of them move by the same amount, up to 3 s. That is the sign of timings measured on another cut of the file. Only shifts that keep the surah's timeline in the file count, from its first pass (the basmala too) to its end: timings late by some amount still have every voice they time at or after the file's start, so a real shift never needs one before it, while a short surah whose pauses come every few seconds can fit one by chance. Nasser Al-Qatami's Quraysh opens on ayah 1 at the file's first moment, and fit 2.5 s earlier, though QUA and voltarostudio agree with three of its four starts and hear ayah 1 begin 0.4 s in (added 9 December 2026).

A reciter passes when at least 90% of his starts are in a pause, at most 3% are off one, and no surah fits better with every start moved more than 1.5 s. Below 90% the check proves too little: Hani Al-Rifai's echo fills his pauses, so 93% of his starts read as joined and his timings can't be told right or wrong. Most reciters' short surahs fit better half a second earlier, which a listener hardly sees; Salah Bukhatir's Ash-Sharh fits 2.6 s later, which they would. A reciter who fails is left out of the catalog, with the reasons among his report's problems. The marks were set on 9 December 2026 from the first 21 reciters, where every one who passed had 93% or more in a pause and 2.5% or fewer off. This is the check for a recording with no second opinion.

### A second opinion

Some reciters barely pause, and some fill their pauses with echo. Sudais joins ayat in under 200 ms; only 6% of Hani Al-Rifai's starts read as in a pause. Loudness can't confirm their timings, though they may well be right. Another aligner can: two built apart that hear an ayah begin at the same moment of the same bytes confirm it. `secondOpinion.ts` takes every second opinion there is on a recording's files:

- **QUA** (Quranic Universal Audio, `qua.ts`), release v5.1.0: its catalog and index are pinned by their sha256, and each recording's zip by the index's. It counts where QUA times mp3quran's files at the address ours come from (mp3quran's v4 addresses redirect there). QUA publishes no checksum of the files it aligned, so for each surah the builder asks mp3quran's CDN, and uses the surah only if the file there has our size and MD5 (the CDN's ETag) and was last changed before QUA's release was cut, on 29 November 2026, when QUA checked that each file was still the one it had aligned. All its rows: every pass it hears, a repeat or a false start too.
- **voltarostudio**'s `quran-word-timings-mp3quran` on Hugging Face, revision `0d8f5e7` (v3.7): its own CTC alignment of 139 mp3quran recordings, made without mp3quran's timings, for the files whose sha256 in its `audio-sha256.csv` is ours. It times each ayah once (one row per ayah, every one of its 866,007), so it can't follow a repeat.
- **Our own alignment** of single surahs, in `catalog/aligned.json`, by recording (`recitation`, or `qua/<slug>`) and surah, with the sha256 of the file it heard and where it hears each ayah's voice begin in it: made where nothing else times a recording and the pause check can't settle a surah ([below](#our-own-alignment)).

Each is compared with where the recording's aligner (v4, or QUA for a reciter it times) hears each pass begin, not with our starts, which sit 200 ms ahead. Each aligner places a start in its own way, the same all through a recording: QUA 40 to 135 ms before v4 (290 ms in Husary's murattal), voltarostudio from 10 ms before to 70 ms after. So an opinion **agrees** on a pass when, less its difference from v4's first passes, one of its starts of that ayah is within 250 ms of the pass's voice, the margin that puts a start in a pause. That difference is measured without the surah judged: the middle of the opinion's median differences in the other surahs it times, at least three of them, or the opinion has no say in that surah. Measured with it, an opinion that times that surah alone takes the surah's error for its own way, and agrees with any shift: eight starts all 3 s early, against our alignment of that surah alone, all "agreed" until 9 December 2026. Three others keep any one of them from setting it either. QUA has a start for every pass; voltarostudio, with one per ayah, confirms one of its passes, usually the first. On the reciters already in the catalog, QUA agrees on 99.3% of the starts of the 13 it times, and voltarostudio on 97.8% of the 21 it times: it is half a second to a second off on a few percent of some reciters' starts, and its Ibrahim for Ibrahim Al-Dosari is 20 minutes off.

It catches what is wrong. mp3quran's earlier timings (v3) put 22 of Maher's starts and 408 of Minshawi's a second or more from where the voice begins; neither opinion agrees with one of them. And it finds v4's own mistakes: in Alafasy's 8:64 and 64:14 and Ghamdi's 40:42, v4's start is off a pause, and both opinions hear the ayah begin 1.2 to 1.5 s earlier, where v3 has it.

With a second opinion, a start is **confirmed** in a pause, or where an opinion agrees on it, and one off a pause that no opinion agrees on is an **error**: each ayah's first recitation and each later pass alike. Until 9 December 2026 a later pass got no opinion, so a prayer recording that pauses little couldn't pass by agreement; now QUA's rows confirm one where they time the same pass. In the 21 listed reciters who go back, 142 of their 191 later passes were in a pause, and QUA confirms 27 more. A reciter passes when at least 98% of his starts are confirmed, at most 0.37% are errors, and every surah that fits better with all its starts moved over 1.5 s has the opinions agreeing on at least 98% of its starts as they are. The marks were set on 9 December 2026 from the 24 reciters then in the catalog: the least confirmed had 99.4%, and the most errors were Abdullah Basfar's 23 of 6,236 (0.37%). Fares Abbad's An-Nas fits 1.6 s later, but both opinions agree with all six of its starts: he joins ayat 1 and 2, and 4 and 5, so the shifted starts land on his breaths within the ayat.

| Reciter | In a pause | Second opinions (agreeing) | Confirmed | Errors | Verdict |
|---|---|---|---|---|---|
| The 24 in the catalog | 92.0–100% | | 99.4–100% | 0–23 (0.37%) | pass |
| Abdulrahman Al-Sudais | 92.9% | voltarostudio (94.5%) | 99.4% | 21 | pass |
| Fares Abbad | 96.5% | QUA (99.0%), voltarostudio (96.2%) | 99.9% | 7 | pass |
| Ali Jaber | 88.7% | QUA (99.1%), voltarostudio (98.1%) | 99.9% | 1 | pass |
| Hani Al-Rifai | 6.3% | QUA (98.3%), voltarostudio (95.7%) | 99.3% | 1 | pass |
| Salah Al-Budair | 77.7% | QUA (97.7%), voltarostudio (95.1%) | 99.8% | 2 | pass |
| Tawfeeq Al-Sayegh | 96.0% | QUA (99.0%), voltarostudio (95.4%) | 99.8% | 11 | pass |
| Abdullah Khayyat | 88.3% | QUA (98.7%), voltarostudio (97.5%) | 99.5% | 25 (0.40%) | out |
| Zaki Daghistani | 82.4% | QUA (95.8%), voltarostudio (97.6%) | 98.9% | 26 (0.42%) | out |

Khayyat's and Daghistani's errors looked like the kind a listener sees: at 14 and 15 of them, QUA's canonical row and voltarostudio hear the ayah begin, in a pause, 1 to 3 s after v4's start. Counting all of QUA's rows (later that day) shows what happens there: the reciter begins the ayah, stops after a few words and begins it again after the pause, and QUA's row for the first take agrees with v4 word for word, so v4's light is right. Khayyat then has 9 errors and joined ([below](#tried-on-9-december-2026-the-final-round)), and Daghistani 10, who joined on 10 December 2026 ([below](#built-on-10-december-2026)).

No surah has an opinion that disagrees with v4 all through it: per surah, the opinions' median difference stays within a quarter of a second of the recording's, but for voltarostudio's broken Ibrahim. So the builder takes a surah's timings from an opinion only where v4 lost its place ([Repairs](#repairs)).

The second opinions' check holds a recording they time at least half of. One they time in a few surahs, as our own alignment does, is held to the pause check, where an opinion that agrees on at least 98% of a shifted surah's starts answers its shift.

### Our own alignment

A recording that only QUA times has no second opinion, so a surah whose starts fit better shifted can't be settled by agreement. Raad Al-Kurdi's Az-Zalzalah fit 3 s later and Hassan Saleh's Al-Ikhlas 2.6 s earlier, and both were out. For such a recording, our own aligner (`scripts/align/align.py` on the `wip/align` branch, at `3ca5990`: the Quran-trained wav2vec2 model `rabah2026/wav2vec2-large-xlsr-53-arabic-quran-v_final` and a banded Viterbi, see the alignment test) can be a second opinion on single surahs: `catalog/aligned.json` keeps, by recording and surah, the sha256 of the file it heard and where it hears each ayah's voice begin. It needs no GPU for short surahs (half a minute of CPU for each minute of audio): `python3 -I scripts/align/align.py <name> 93 … 114 --device cpu --files <folder of the recording's files, named 093.mp3 …>`, whose `onsets` are the `ayat` kept. On 9 December 2026 it aligned Juz 'Amma (93 to 114) of both:

- It agrees with QUA on every one of the 157 starts of each, within 250 ms of QUA's, less QUA's steady 120 ms (Raad) and 140 ms (Hassan) before it, measured on the other 21 surahs and the same in each; on Az-Zalzalah and Al-Ikhlas within 140 ms. So both were false alarms: Raad's Az-Zalzalah basmala begins at the file's first voice and four of its starts sit in pauses, and Hassan's Al-Ikhlas starts in pauses but for ayah 4, joined to 3; their pauses come every 3 s or so, which a 3 s shift lands on by chance.
- It tells a real misfit from a right one: on Salah Bukhatir's Ash-Sharh, where mp3quran's earlier timings (v3) fit 2.6 s later, it agrees with v3 on only three of the eight starts (v3 drifts to 0.76 s off by ayah 8), and with v4 on all of ayat 2 to 8, within 60 ms (it can't time ayah 1 of a surah recorded without the basmala, which it needs).

### Repairs

Where other aligners agree on what v4 got wrong, the builder takes their word (`repairs.ts`, `build.ts`), and each reciter's report lists every repair, by start or by surah:

- **A start off a pause, which every opinion hears elsewhere, in a pause.** Where v4's start is off a pause and no opinion agrees with it, and every opinion, at least two, hears the ayah begin within 250 ms of the others (each less its own difference from v4), the builder takes their mean as the ayah's voice, if the start it gives, 200 ms ahead by the same rule, is in a pause. Only an ayah's first recitation: QUA alone times the later passes, and one opinion can't outvote the aligner. On 9 December 2026 this mended 47 starts in 15 of the 54 reciters then listed (40 in 13 of the 48 left after [the re-judging](#re-judged-on-9-december-2026-with-the-fixes)) (Alafasy's 8:64 and 64:14 and Ghamdi's 40:42 among them, moved 1.2 to 1.5 s earlier; 9:38 in five reciters, where v4 starts late), each listed in the reciter's report.
- **A surah where v4 lost its place, taken whole from QUA.** Where [either lost-place check](#where-an-aligner-lost-its-place) finds a surah lost, or v4's timings of it can't be had at all (going back twice in a row, among others), and QUA times it on the same bytes, the builder takes every pass of QUA's timings of it, but only where the evidence says v4 is the one that lost its place:
  - v4's own words say so (an entry with none of its ayah's words for over 60 s), or its timings of the surah can't be had at all; or
  - another opinion, voltarostudio or our alignment, sides with QUA against v4 there: in a stretch where the two part (where the light differs, or v4's entry holds none of its words), it hears an ayah begin at one of QUA's passes of it and at none of v4's; and none sides with v4 the other way round, which leaves it split.

  Where nothing but another opinion siding with v4 speaks, v4 isn't shown right either: an opinion that times each ayah once can't follow a return, and puts the ayah after it where the return begins, as v4 does when it misses the return (Al-Ajmi goes back from 69:24 to 19, and both v4 and voltarostudio have 25 begin there). So the surah isn't taken, and the light check's difference stays a problem. QUA's timeline must then hold its shape, not lose its own place, and be confirmed on at least 98% of its starts in that surah, the share the second opinions' check holds a whole recording to: in a pause, or agreed by voltarostudio, our alignment, or v4's own timings, which lose their place in a stretch, not all through (in Al-Jalil's An-Naml v4 times the second pass of 65 to 93 as QUA does, and voltarostudio the first). It goes on v4's reference first: each pass moves by QUA's own difference from v4, measured on the reciter's other surahs, since QUA hears an ayah begin 40 to 290 ms before v4 does, and its starts would otherwise sit that much earlier than the reciter's others. Its starts then face the pause check with the reciter's others, confirmed by the same opinions. Its light is then QUA's, so the light check has nothing left to compare there. Where the evidence is split or missing, or QUA's timeline doesn't hold up, the reciter is out, the reason in his report. Re-judged this way on 9 December 2026, 4 of the 8 surahs taken whole before still are: Al-Jalil's An-Naml and Al-Khalaf's Ar-Rahman, in the catalog, and Al-Ajmi's Sad and Az-Zumar, though he is out for three others ([below](#re-judged-on-9-december-2026-with-the-fixes)).

## Tried on 9 December 2026, the final round

With the checks and repairs above, every reciter on the list was built again (all 48 kept pass), and these were tried, in the order listeners ask for them. Each one's report (`~/.cache/bisawt/reports/<id>.md`) lists its repairs and the light against QUA.

Joined:

- **Ahmad Al-Ajmi** (`ajmi`, mp3quran's `ahmad-ajmi/r1`), a prayer recording that goes back 124 times: 94.2% of his 6,403 starts in a pause, 99.8% confirmed, 6 errors; QUA confirms 54 of his 167 later passes. Five surahs are QUA's, where v4 lost its place around a return (Sad, Az-Zumar, Al-Mulk, Al-Haqqah, Al-Ma'arij: in Sad he goes back from 61 to 55, which v4 times as 61, 60, 59), and five starts the opinions'. Ash-Shura, of variable bitrate, is re-encoded. Taken off later that day ([below](#re-judged-on-9-december-2026-with-the-fixes)).
- **Nasser Al-Qatami** (`qatami`, `nasser-qatami/r1`), a prayer recording: 99.2% in a pause, 100.0% confirmed, 3 errors; four starts the opinions'. His Quraysh, which fit 2.5 s earlier, can't move before the file's start.
- **Islam Sobhi** (`islam-sobhi`, QUA's `islam_sobhi_way2quran`, with known issues): 95.7% of his starts in a pause, 1.4% off, no surah shifted; 107 of his files fail the file checks and are re-encoded at their own rate (none is below the floor: the lowest averages 97 kbps). Taken off later that day: his Al-Kawthar is the surah twice over ([below](#re-judged-on-9-december-2026-with-the-fixes)).
- **Yasser Al-Dosari** (`yasser-dosari`, QUA's `yasser_al_dosari_yt`, his 2026 studio set, one YouTube video a surah, verified): 99.9% of his starts in a pause, 3 off, his basmala in every surah; re-encoded at the 192 kbps QUA aligned. Tarteel's copy of mp3quran's recording fails ([above](#qua)), and so would mp3quran's own: its An-Nisa is 16 kHz, of variable bitrate, and lacks 0.3 s in three places. YouTube turned away about one request in four as a bot's that evening (30 of 113); fetched one video at a time, waiting 30 s to 10 minutes after each refusal, the 83 still missing came in within 50 minutes.
- **Raad Al-Kurdi** (`raad-kurdi`, QUA's `raad_al_kurdi_yt`): 95.2% of his starts in a pause, 2.8% off; [our own alignment](#our-own-alignment) of Juz 'Amma agrees with all 157 of its starts, which settles Az-Zalzalah's shifted fit.
- **Abdullah Khayyat** (`khayyat`, `abdullah-khayyat/r1`): 88.3% in a pause, 99.8% confirmed, 9 errors (0.14%; 25 before). Where his errors were said to light the next ayah while he finished the one before, he begins that ayah, stops after a few words and begins it again after a pause (18:5, 36:27): QUA's rows for those first takes, now counted, agree with v4 word for word.

Out:

- **Muhammad Siddiq Al-Minshawi's mujawwad** (`muhammad-minshawi/r2`), the most asked for: no other aligner times it, only 78.1% of its starts are in a pause (21.3% joined; Al-'Asr has none of its 3, An-Nas one of 6), and v4 loses its place in Al-An'am (ayah 51's entry holds none of its words for 220 s), goes back twice in a row in Al-An'am, Al-Anbya and Ad-Dukhan, and has the basmala twice in Al-Ikhlas. No source can time those surahs. His audio was deleted.
- **Maher Al-Muaiqly's murattal** (`maher-muaiqly/r1`): the pause depth his files give (38.8 dB) leaves 99.6% of his starts joined, so only QUA can confirm them, and it agrees on 97.8%, under 98%. There are no errors, and the light differs from QUA's for 12.5 s in all, so his timings are likely right, but the check can't show it. His audio was deleted.
- **Muhammad Jibreel** and **Yasser Al-Dosari's Tarteel set**: [above](#qua).
- **Ibrahim Al-Dosari** (`ibrahim-dosari`), taken off the list. His Ibrahim, as v4 times it, lights ayah 22 for 40 minutes. QUA's timeline of the same file passes every check, but it shows the file is ayat 1 to 27 four times over, then 28 to 52: each ayah the same length to the second in every pass, so one performance repeated, not a recitation going back. No other copy of the recording was found. His audio was kept until the build could refuse such a file itself, and then deleted ([below](#re-judged-on-9-december-2026-with-the-fixes)). He is back since 10 December 2026 ([below](#built-on-10-december-2026)).

Not built, for disk (15 GB had to stay free): Hassan Saleh, whose only problem, Al-Ikhlas's shifted fit, [our own alignment](#our-own-alignment) now settles (his audio was deleted when he failed, and he needs 2.6 GB); Muhammad Al-Muhaisni (96 files to re-encode); Mahmoud Ali Al-Banna's mujawwad; Zaki Daghistani (on the cached levels, with every QUA row and the repairs, 10 errors, 0.16%, would pass). All four were built on 10 December 2026 ([below](#built-on-10-december-2026)).

## Re-judged on 9 December 2026, with the fixes

A review of the builder found eight defects that evening, each fixed above with a test: an opinion's way of placing a start measured with the surah it judges, a surah taken from QUA without asking which aligner lost its place, QUA's MP3s re-encoded past the 64 kbps floor, a copy's ends unchecked, a surah taken from QUA left on QUA's reference, a file that repeats a stretch of itself let through, the readers disagreeing on two broken entries, and the stepping described wrong here. Every reciter on the list was built again from the cached audio, nothing downloaded, and 48 of the 54 pass. Six are off the list:

- **Muftah Al-Saltani** (`saltani`): only the light check finds his Al-Ma'idah lost. He goes back from 120 to 118 at 41:54, which v4 misses: it times nothing from 41:47.7 until 119 at 42:23.6, so 120 stays lit through 118 and 119 again. QUA follows him, and is very likely right, but v4's words can't show a gap between its entries, and no other aligner times him, so nothing says which one lost its place.
- **Ahmad Al-Ajmi** (`ajmi`): of his five surahs from QUA, Sad (v4 goes back twice in a row; QUA's timeline confirmed on all 100 starts) and Az-Zumar (voltarostudio sides with QUA at ayah 16; 81 of 81) still pass; three don't. Al-Mulk is split: v4's 12 holds none of its words for 63.9 s, but voltarostudio has 12 begin with v4, at 2:28.4, where QUA hears him go back from 11 to 6 (and voltarostudio puts 13 to 15 inside that repeat). In Al-Haqqah, v4 and voltarostudio have 25 begin at 3:40.7, where QUA hears him go back from 24 to 19, and nothing else says v4 lost its place. In Al-Ma'arij voltarostudio sides with QUA at 22 and 23, but QUA's timeline is confirmed on only 61 of its 65 starts (93.8%): ayah 7 at 0:37.9 and the later passes of 9, 16 and 21, where v4's own starts go unconfirmed too. In Al-Mulk and Al-Haqqah the timings themselves suggest QUA is right, but no aligner built apart shows it.
- **Islam Sobhi** (`islam-sobhi`), **Bandar Baleela** (`baleela`), **Nabil Al-Rifai** (`nabil-rifai`) and **Abdulwadood Haneef** (`haneef`): one file of each [repeats a stretch of itself](#the-timings): Al-Kawthar, Ash-Shura, Ash-Shu'ara and Ali 'Imran. The light followed the audio, so it was on the right ayah, but the listener hears the same audio twice. Another copy of the surah would have brought each back; since 10 December 2026 the build notes such a file instead, and all four are back ([below](#built-on-10-december-2026)).

Of the 48 left, the light check's evidence took 2 surahs from QUA, Al-Jalil's An-Naml (v4's 64 holds none of its words for 104.7 s, voltarostudio sides with QUA at 27 of 65 to 93, timing them in the first pass, and QUA's timeline is confirmed on 122 of 123 starts) and Al-Khalaf's Ar-Rahman (voltarostudio sides with QUA at 28 to 30, and all 81 of QUA's starts are confirmed), each now on v4's reference, 130 ms later. Measured without the surah judged, the opinions agree a little less in a few places: Fares Abbad, Idrees Abkar and Khalid Al-Jalil have one error more each (6, 5 and 3), and Hani Al-Rifai 99.4% confirmed (99.5% before), all well within the marks. All 583 files in place of mp3quran's or QUA's hold all of the original's voice and add none. Raad Al-Kurdi's evidence holds ([our own alignment](#our-own-alignment)), and so does Hassan Saleh's, though he isn't built: his audio, 2.6 GB, would have to be downloaded again. Ibrahim Al-Dosari's audio was deleted once the build refused his Ibrahim itself (all 81 later passes the very audio of earlier ones).

## Built on 10 December 2026

The owner doesn't mind an ayah heard again, so a file that [repeats a stretch of itself](#the-timings) is a note in the reciter's report now, not a problem. Built again with every other check, the five it alone kept out pass, and are back. In each, the light follows the repeated stretch as it follows any later pass, and tapping an ayah plays its first recitation:

- **Islam Sobhi** (`islam-sobhi`): 95.7% of his 6,239 starts in a pause, 1.4% off, no surah shifted. He recites Al-Kawthar twice, and the second time ayat 2 and 3 (10.6 s from 0:24.0) are the very audio of the first (correlation 1.00).
- **Bandar Baleela** (`baleela`): 98.4% in a pause, 99.8% confirmed (voltarostudio), 9 errors (0.14%). Ash-Shura 24 and 25 come again at 9:09.9, 33.2 s the very audio of 8:31.2 on (0.96).
- **Nabil Al-Rifai** (`nabil-rifai`): 95.2% in a pause, 99.9% confirmed, 3 errors, 2 starts the opinions'; the light never differs from QUA's for over a second. Ash-Shu'ara 46 to 48 come again at 5:58.4, 14.0 s (0.93 to 0.97).
- **Abdulwadood Haneef** (`haneef`): 91.2% in a pause, 99.9% confirmed, 1 error; the light differs from QUA's for 1.7 s in all. Ali 'Imran 131 comes again at 32:33.3, 4.7 s (0.97).
- **Ibrahim Al-Dosari** (`ibrahim-dosari`), downloaded again (2.1 GB): all 6,317 starts confirmed, 6,316 in a pause, no errors, one start the opinions' (40:31). His Ibrahim is taken whole from QUA, as v4's ayah 22 holds none of its words for 124.3 s: on v4's reference (100 ms later), all 133 of its starts confirmed. A listener hears the surah's first 27 ayat four times over, each time the same performance (correlation 0.95 to 1.00), from 0:07.8, 14:12.4, 28:20.5 and 42:28.6, then ayat 28 to 52 from 56:27.7 to the file's end at 1:05:43; the light follows each pass.

The four held back for disk on 9 December 2026 were built too:

- **Hassan Saleh** (`hassan-saleh`, QUA's `hassan_mohammed_saleh_way2quran`), downloaded again (1.4 GB from way2quran; 95 files re-encoded at their 112 kbps): 99.6% of his 6,236 starts in a pause, 0.2% off, no surah shifted, and [our own alignment](#our-own-alignment) agrees on all 157 starts of Juz 'Amma, as on these same bytes before. Al-Ikhlas no longer counts as shifted: moved 2.6 s earlier, its basmala, 70 ms in, would begin before the file does.
- **Zaki Daghistani** (`daghistani`, `zaki-daghistani/r1`): 82.4% of his 6,246 starts in a pause, 99.3% confirmed by QUA and voltarostudio, 10 errors (0.16%), 3 starts the opinions'; the light differs from QUA's for 32.5 s in all, 3.9 s at most (Ali 'Imran 37).
- **Mahmoud Ali Al-Banna's mujawwad** (`mahmoud-banna/r2`) is out: only voltarostudio times it, and 97.5% of its 6,291 starts are confirmed, under 98%, with 34 errors (0.54%), over 0.37%. They are spread over 24 surahs, 0.4 to 2.5 s from a pause (four of them later passes), with no pattern to mend: four in Al-Waqi'ah, at most. 88.1% are in a pause, and mp3quran times none of his basmalas. His audio was deleted.
- **Muhammad Al-Muhaisni** (`muhammad-muhaisni/r1`), a prayer recording that goes back 96 times, is out. No other aligner times him, so the pause check is the gate, and he fails it: 84.2% of his 6,072 starts in a pause (under 90%), 6.5% off (over 3%), and Al-'Asr fits 2.9 s later. v4 goes back twice in a row in Al-'Ankabut and Al-Haqqah, with no opinion that times every pass to take them from, and Al-An'am's file is damaged ("Header missing") with timings past its end. His 96 variable-bitrate files re-encode cleanly (all on one line with mp3quran's), and one later pass repeats the very audio of an earlier one. His audio and re-encodes were deleted.
