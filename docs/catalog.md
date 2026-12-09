# The catalog

For each reciter and surah, the catalog holds the exact audio file, when each ayah starts in it, and the file's checksum. Timings only match the file they were measured on, so the builder downloads those exact files, and they are what goes to our storage.

- `catalog/reciters.json`: the reciters, edited by hand. It is the source of truth.
- `scripts/catalog/`: the builder, which reads mp3quran.net and the audio.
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
        { "file": "muaiqly/001.82cba81f14ee.mp3", "bytes": 758298, "sha256": "82cba81f14ee…", "duration": 62616, "basmala": null, "ayat": [7820, 13780, …] },
        …
      ]
    }
  ]
}
```

- `id`: lowercase letters, digits and hyphens. It is also the reciter's part of web addresses (`/en/alafasy/al-kahf/10`).
- `style`: `murattal` or `mujawwad`, shown under the reciter's name.
- `surahs`: all 114, Al-Fatihah first. A reciter without all 114 isn't in the catalog.
- `file`: the key under the audio address, `<id>/<surah, 3 digits>.<first 12 hex digits of sha256>.mp3`. A key never takes other bytes; a replaced file gets a new key.
- `bytes` and `sha256`: the file's size and checksum.
- Times are whole milliseconds from the start of the file. `duration` is the file's playing time.
- `ayat`: when each ayah starts, `ayat[0]` being ayah 1. As many as the surah has ayat, in order. An ayah ends where the next one starts, and the last one where the file does.
- `basmala`: when the basmala starts. It ends where ayah 1 starts. `null` in Al-Fatihah, where the basmala is ayah 1, in At-Tawbah, which has none, and where the builder finds no voice before ayah 1.

`ayahAt(timing, ms)` says what is being recited: an ayah's number, 0 for the basmala, or `null` before it, where a reciter may say the isti'adha. A `Timing` is a surah's `basmala` and `ayat`. The players (`packages/player`) run on it too, and `packages/player/src/cases.json` gives its timings in this shape, so the ayah a player reports is the one the ayat page lights.

## catalog/reciters.json

```json
{ "id": "muaiqly", "read": 133, "name": { "ar": "ماهر المعيقلي", "en": "Maher Al-Muaiqly" }, "style": "mujawwad" }
```

The list's order is the app's order. `read` is the mp3quran recording that the audio and timings come from: one of the recordings listed at `https://www.mp3quran.net/api/v3/ayat_timing/reads`. `style` is ours to choose, whatever mp3quran's label says.

## Commands

- `bun run catalog:survey` checks every reciter on the list without downloading the audio. For each file it reads the size and the first 64 KB, and it checks the timings' shape. It writes the table to edit the list from, `~/.cache/bisawt/shortlist.md`, with every other timed Hafs recording under it.
- `bun run catalog:build [id …]` builds the reciters named, or all of them. It downloads the files into `~/.cache/bisawt/audio/<read>/` (once; three at a time), by the recording rather than the reciter, so a reciter given another `read` gets that recording's files, runs every check below, and writes `packages/catalog/catalog.json` in the list's order. A reciter not built this time keeps his surahs, with his name and style as the list now has them, if they still pass the catalog's checks. One whose files or timings fail is left out. It writes a report per reciter to `~/.cache/bisawt/reports/<id>.md`.

Everything downloaded stays under `~/.cache/bisawt`: mp3quran's answers in `mp3quran/` (delete it to ask again), the audio, and each file's loudness in `levels/`, kept by checksum and by how it was measured, so a rebuild decodes only new files and a change to the measuring decodes them all again. ffmpeg must be installed.

Nothing is uploaded yet. Copying the files to R2, under their `file` keys, comes with the storage.

## mp3quran

- `/api/v3/ayat_timing/reads`: the recordings with timings, each with its `folder_url`. A surah's file is `<folder_url><surah, 3 digits>.mp3`.
- `/api/v3/ayat_timing?surah=<n>&read=<id>`: a surah's timings, each entry an `ayah` with `start_time` and `end_time` in milliseconds. Some answers start with PHP warnings in HTML; the builder reads from the first `[` or `{`.
- `/api/v3/reciters?language=ar` (and `en`): names and moshaf labels, joined to a recording by its folder URL. «مرتل» is murattal, «المصحف المجود» mujawwad, «المعلم» teaching.

Use `www.mp3quran.net`: the bare domain redirects.

## Checks

### The files

A file is turned away if:

- **Its bitrate varies.** Players find a time in a constant-bitrate MP3 by arithmetic, so a tap on an ayah lands on it exactly. In a variable-bitrate file they guess from a 100-point table, which in a two-hour surah lands a tap seconds away from its ayah. LAME's `Xing` tag marks a variable bitrate even when the first frames agree.
- **It is under 64 kbps or 22.05 kHz.** Below these, MP3 drops the treble that tells sīn from shīn and gives ṣād its hiss. At 48 kbps an encoder keeps little above 10 kHz, and a 16 kHz file nothing above 8 kHz. Recitation is a single voice, so 64 kbps keeps it clear. mp3quran's 32 kbps recordings, such as Abdul Basit's murattal, are below the line.
- **It has junk between frames** worth more than 100 ms. Seeking by arithmetic counts junk as audio.
- **ffmpeg reports damage while decoding it.**

### The timings

mp3quran's lists come in three shapes, and `normaliseTimings` gives them one:

- ayat 1 to n, as is;
- an ayah 0, then ayat 1 to n. Ayah 0 covers what comes before ayah 1, and is dropped. Maher's Al-Baqarah has 286 entries; Abdul Basit's has 287.
- ayat 0 to n − 1, in Al-Fatihah and At-Tawbah only. These lists number the first recited part 0, taking it for a basmala, so each number is one short: Al-Fatihah's basmala is its ayah 1, and At-Tawbah has no basmala. Such lists end where the file does.

Anything else is a problem: a missing or extra ayah, ayat out of order, an ayah that starts no later than the one before it, or timings that end more than a second after the file does.

### The pause check

Every ayah start should fall in a pause in the recording.

The builder measures each file's loudness every 10 ms with ffmpeg: one 8 kHz channel, above a 100 Hz cut, averaged over 50 ms. Each level is measured against the voice around it: the loudest level within a second on either side, but never less than the file's speech (its 95th percentile) minus 10 dB. That floor covers pauses longer than two seconds, where no voice is that near. A reciter's voice rises and falls by 10 dB or more within a surah, so measured against the whole file, a soft passage would pass for a pause.

A pause is at least 200 ms that stay a set depth below that voice. Each reciter gets his own depth: the middle of the depths of his files over 3 minutes. A file's depth is where Otsu's method best splits its levels, measured against the voice, into two groups. One reciter's recordings share their echo and noise, while a short surah, opening on digital silence, would set its bar far below its pauses. Mishary Alafasy's pauses sit 11 dB below his voice, in his echo; Maher Al-Muaiqly's fall 37 dB.

Each start is then:

- **in a pause**, or within 250 ms of one;
- **joined**, with no pause within 2.5 s, where the reciter carried one ayah into the next, as in «الم ۝ اللَّهُ»;
- **off**, with a pause 250 ms to 2.5 s away. These are the failures to look at.

The report also gives a control: the share still in a pause when every start moves 3.7 s, which ought to break them all. On the first three reciters, 2% to 17% stay in a pause when moved, against 92% to 99% unmoved. A recording with many short breaths, like Sudais's, passes more by chance, so its check proves less. Loudness can't tell a joined ayah from a start that is wrong by more than 2.5 s inside continuous recitation, so the report lists every joined start, to check by ear. The report also lists surahs whose starts fit at least a quarter better when all of them move by the same amount, up to 3 s. That is the sign of timings measured on another cut of the file.

A reciter passes when at least 90% of his starts are in a pause, at most 3% are off one, and no surah fits better with every start moved more than 1.5 s. Below 90% the check proves too little: Hani Al-Rifai's echo fills his pauses, so 93% of his starts read as joined and his timings can't be told right or wrong. Most reciters' short surahs fit better half a second earlier, which a listener hardly sees; Salah Bukhatir's Ash-Sharh fits 2.6 s later, which they would. A reciter who fails is left out of the catalog, with the reasons among his report's problems. The marks were set on 9 December 2026 from the first 21 reciters, where every one who passed had 93% or more in a pause and 2.5% or fewer off.

### The basmala

The basmala is in the stretch before ayah 1, perhaps after an isti'adha. The builder splits that stretch at its pauses. Each piece of voice could be where the basmala begins, and each gives a length: from there up to ayah 1. The true basmala's length is among them in every surah. An isti'adha's, or half a basmala split by a breath, appears only in some. So a reciter's usual basmala is the length that the most surahs come within a quarter of. In each surah, the basmala starts at the piece whose length is closest to it. The basmala starts 200 ms ahead of its voice, inside the pause, as mp3quran's ayah starts do. The report lists surahs whose basmala is far from the usual length (over 1.4 times it, or under 1/1.4 of it), and surahs with no voice before ayah 1.
