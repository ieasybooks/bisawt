# The alignment test

Today the catalog's ayah timings come from mp3quran, and only 8 of the 21 reciters built pass the checks in [catalog.md](catalog.md). This test, run on 9 December 2026, asked whether we can make the timings ourselves, as Shawared does for its poems. The builder and `catalog.json` are unchanged. The scripts are in `scripts/align/`; their downloads, models and results stay under `~/.cache/bisawt/align/`.

## The sources compared

1. **mp3quran v3**: today's timings, on mp3quran's files.
2. **Per-ayah recordings, joined**: a recitation published as one file per ayah, put end to end into one file per surah (`everyayah_join.py`). Each ayah starts where its file does.
3. **Per-ayah recordings, found in mp3quran's files**: where the per-ayah files were cut from the same recording as mp3quran's, each one is found inside the surah's file by cross-correlation (`locate.py`). This is the ground truth the others are measured against.
4. **Our forced alignment**: the text laid over the recording by a speech model (`align.py`).
5. **Quranic Universal Audio (QUA)**: another project's published forced alignment of many recordings, mp3quran's among them (`qua_timings.py`).
6. **mp3quran v4**: mp3quran's own new forced alignment, release 2026.10.8, published on 4 December 2026 (`mp3quran_v4.py`).

`check.ts` runs the builder's own pause check on any of them and compares two of them ayah by ayah. Two sources can put a start in the same pause, one where the pause begins and one just before the voice, and both are right. So besides the raw difference it compares **where the voice begins**: the end of the pause each start is in or near (within 250 ms). Two starts in the same pause agree on it to the millisecond; a start in another pause, or inside the voice, differs by a second or more. Where two sources put an ayah in different pauses, `check.ts --list` names it, and the transcript the model makes of the 1.5 s after each start says which is right. (`check.ts` called the builder's code as it stood on 9 December and was left out when the builder was untangled the next day; the numbers below are its.)

## In short

- **mp3quran v4 is as good as our own alignment, better where recordings are messy, and costs nothing to run.** It is timed on the very files we build from (each surah's sha256 matches, all 114 for all 21 reciters). With it, 13 of the 21 would pass every check (today 8): Husary murattal, Minshawi, Abkar, Bukhatir and Jalil join. It matches the ground truth as closely as ours (Husary: both 661 of 662 starts in the same pause; Minshawi: 924 and 925 of 928), and where the two differ it is v4 that is right: a held «نٓ», surahs recorded without a basmala, and ayat said twice in prayer recordings.
- **Our own alignment works** (a Quran-trained wav2vec2 model and a banded Viterbi; 1.4 min of GPU per hour of audio) and fixes the same reciters, but this prototype needs a basmala in every surah and can pick the second time an ayah is said. It is worth keeping as a second opinion, not as the source.
- **Per-ayah recordings** (everyayah.com) are exact but uneven: Husary's and Minshawi's are cut from mp3quran's own recordings and make a ground truth; Sudais's are trimmed to the voice, so joined they run together with no pause.
- **What stays unrescued** under v4 is mostly what the pause check can't see: reciters whose echo or pace leaves few pauses (Rifai, Budair, Banna, Jaber, Sudais's short surahs), plus Abbad, Qatami's Quraysh and Abdul Basit's two damaged files.

## Per-ayah recordings

### Who has them

[everyayah.com](https://everyayah.com/data/) is the source the others copy. alquran.cloud's 20 verse-by-verse editions (`cdn.islamic.network/quran/audio/<kbps>/<edition>/<n>.mp3`) are its recordings re-encoded (Husary's 1:1 correlates 1.000 with everyayah's), quran.com's (`verses.quran.com`) its files byte for byte (Minshawi's 1:1), and Tarteel's CDN (`audio-cdn.tarteel.ai`, behind QUL's ayah-by-ayah recitations) has some of the same reciters; not checked further. `everyayah_survey.py` read each everyayah folder's listing (one request each):

- 42 of 44 Hafs folders have all 6,236 ayat. Ibrahim Al-Akhdar's 64 kbps folder is empty and Mustafa Ismail's has 2,016.
- The reciters we lack or fail are all there: Husary murattal and mujawwad, Minshawi murattal and mujawwad, Sudais, Abdul Basit murattal and mujawwad, Yasser Al-Dosari, Ahmad Al-Ajmi, and Maher (a different recording from read 133).
- Most are 128 kbps 44.1 kHz stereo CBR; Sudais and Abdul Basit murattal 192 kbps. A folder's name doesn't promise its bitrate: Husary mujawwad mixes 128 kbps with 40 kbps 24 kHz files, Minshawi mujawwad 128 with 192. Joining re-encodes anyway.
- Each surah's basmala is its own file, `SSS000.mp3` (`001000.mp3` is the isti'adha), or one `bismillah.mp3` for every surah (Husary). There is no takbir and no closing «صدق الله العظيم»: the cuts keep the ayat only.

### How they are cut

`everyayah_join.py` joined Al-Fatihah, Al-Mulk and 103 to 114 (110 files, 96 joins) for four reciters and measured each join (silence either side, a file ending in voice, a step between the last and first samples):

| Folder | Silence at the joins | Joins that end in voice | Clicks | Pause check on the joined files |
|---|---|---|---|---|
| Husary_128kbps | 0.34–4.2 s | 0 | 0 | 96 of 97 in a pause (1:1 starts the file) |
| Minshawy_Murattal_128kbps | 0.05–1.6 s | 22 (a reverb tail cut at −38 to −45 dB) | 0 | 100% |
| Abdul_Basit_Murattal_192kbps | 0.04–2.6 s | 3 | 0 | 100% |
| Abdurrahmaan_As-Sudais_192kbps | 0.02–0.04 s | 96 (every one) | 0 | 82.5%: fails |

- Husary's and Minshawi's files were cut from the same recordings as mp3quran's reads 118 and 112 (normalised cross-correlation 0.93–0.98), with the cut inside the pause. Joined, they give back the recording: each ayah lasts what it does in mp3quran's file to within 1 ms (Husary 112–114).
- Sudais's files are trimmed to the voice and his reverb tail cut off: joined, the ayat run into each other 30 ms apart, each cut off mid-echo. It would sound hurried and clipped; it would need silence and a fade added at every join, which is editing the recitation.
- No join clicks: the files start and end near zero.
- The joined MP3s pass the catalog's file checks: CBR 128 kbps, a LAME `Info` tag, no junk. LAME adds 1,105 samples (25 ms) of delay at the start, which players that read the tag skip.

The cut points also show **where mp3quran's timings come from**: for Husary they are everyayah's cuts, to 18 ms (median), and for Minshawi the cuts plus a constant 0.34 s. mp3quran's failures for them are files that are another recording or edit than the one cut:

- Husary's Al-Anbya: 59 of its 112 ayat match no cut (correlation under 0.6), and the timings end 24 s after the file.
- Husary's Luqman: ayah 31 in the file isn't the take that was cut (correlation 0.03); mp3quran's starts are 7 s late for ayat 2–10 and 13 s early from ayah 32.
- Minshawi's An-Najm is another recording altogether: no ayah found, correlation under 0.33.
- Minshawi's Al-Qamar to Al-Hadid (54–57) are another cut: every start 0.75–1.15 s early.

## Forced alignment

### Method

`align.py` (Python, in its own venv; `scripts/align/requirements.txt`):

1. **Emissions.** A wav2vec2 CTC model hears the surah at 16 kHz in 30 s windows, each with 2 s of context either side, and gives each 20 ms frame a log-probability for every letter and for "blank". Kept by the file's checksum (float16, 20 MB per hour of audio).
2. **Text.** The model `rabah2026/wav2vec2-large-xlsr-53-arabic-quran-v_final` (XLSR-53, 315 M parameters, fine-tuned on recited ayat) writes the Quran in the simple script with its marks: «بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ», its vocabulary letters, marks and `|` between words. So it is given the text in that form, its own `quran_text.txt` (6,236 ayat, the same ayah division as `packages/quran`), not DigitalKhatt's Uthmani, whose U+034F joiners, small letters and stop marks it has no tokens for. The MMS model Shawared uses was also tried, on DigitalKhatt's text cleaned for uroman (joiners and stop marks out, letters marked silent dropped, open tanwin and small letters as plain ones).
3. **Viterbi.** The surah's states, `[blank, star, blank, basmala letters…, ayah 1 letters…, blank, star, blank, ayah 2…, star, blank]`, laid over the frames. A two-hour surah has 400,000 frames and 100,000 states, far too many for the full table, so the path keeps a band of 3,000 states (about two minutes of recitation) that follows the best-scoring state, a quarter behind it and three quarters ahead. With this model the true path stayed within 54 states behind and 172 ahead of the best one in Al-Kahf and Al-Baqarah.
4. **Starts.** An ayah starts 200 ms before the first frame of its first letter, or halfway into the gap if the pause is shorter. The basmala the same way.

### What isn't in the text

- **Isti'adha** (Maher's Al-Fatihah, Minshawi's and Husary's openings) and **«صدق الله العظيم»** (Minshawi ends 18 surahs with it) go to the stars at either end, which cost 0.3 a frame. At 1, the blanks between the basmala's letters took the isti'adha more cheaply, and the basmala started with it, 4–5 s early, in Minshawi's surahs.
- **The basmala** is required. Made optional, it was skipped where Maher said it (Al-Kahf): the blank's frames cost less than some drawn-out letters. Our basmala lands within 250 ms of the builder's for 110 of Maher's 112, and within 150 ms of v4's for all 112. The two others are 11 and 13, where the builder's is 7 s late, after «الر» and «المر», because mp3quran's ayah 1 is.
- **A repeated phrase or ayah** goes to the star between ayat, which costs 1 a frame: at 0.3 it took the first seconds of three long ayat in Maher's recording. In the three whole reciters only one star between ayat took anything: Minshawi's 6:69, where he goes back to «عَلَى الَّذِينَ» after the ayah, and the next start agrees with v4 and QUA. Husary's mujawwad (read 119, 15 surahs) has no repeat there; its 207 starts all agree with v4. But prayer recordings repeat a lot (v4 lists 244 repeated ayat for Abkar, 207 for Banna, 161 for Jalil, 122 for Qatami, 104 for Bukhatir), and there the alignment can take the wrong time: Qatami recites Az-Zalzalah 1–5, starts again from ayah 1, and ours put ayat 1–5 on the second pass, 26–30 s late.
- **A surah recorded without the basmala** breaks the required basmala: its letters are squeezed into ayah 1, which then starts a second or more late (Bukhatir's Ash-Sharh: ours hears «…حْ لَكَ صَدْرَكَ»). v4 finds no basmala in 18 of Bukhatir's surahs, 36 of Qatami's, 14 of Abkar's and most of Banna's; the builder's basmala finder agrees (found in 94 of Bukhatir's 112, 78 of Qatami's 111).
- **Takbir**: Abkar ends An-Nas with «اللَّهُ أَكْبَرُ» (a prayer recording, going down to bow), and the star at the end took it. No other of the 21 has one in the short surahs.
- What each star took is transcribed in the output (`stars`), so an unexpected one is visible.
- **The muqatta'at** are the hard case. A held «نٓ» or «حمٓ» gets no letter from the model until it ends, so in Al-Qalam our 68:1 starts at «وَالْقَلَمِ», 3 s late, in all three reciters, and Minshawi's 44:1 and 46:1 (حم) 0.6 s late. v4 and QUA have them right.

### Results

Every start of all 114 surahs, on mp3quran's files. "Same pause" counts the starts whose voice begins within 250 ms of the other source's.

| Reciter (read) | Source | In a pause | Joined | Off | Builder's verdict | Same pause as the ground truth | Same pause as v4 |
|---|---|---|---|---|---|---|---|
| Maher (133) | mp3quran v3 | 99.3% | 2 | 41 | passes | — | 6,194 of 6,236 |
| | mp3quran v4 | 100.0% | 2 | 0 | passes | — | — |
| | ours | 99.9% | 2 | 2 | passes | — | 6,234 |
| Husary murattal (118) | mp3quran v3 | 98.7% | 25 | 57 | fails: Al-Anbya runs past the file | 619 of 662 | |
| | mp3quran v4 | 100.0% | 1 | 1 | passes | 661 | — |
| | QUA | 100.0% | 1 | 0 | passes (no 11:7) | 661 | 6,233 of 6,235 |
| | ours | 100.0% | 1 | 1 | passes | 661 | 6,234 |
| Minshawi (112) | mp3quran v3 | 94.7% | 58 | 270 | fails: 3.9% off, three surahs past the file | 561 of 799 | |
| | mp3quran v4 | 99.4% | 35 | 4 | passes | 924 of 928 | — |
| | QUA | 99.4% | 36 | 1 | passes | 925 | 6,231 |
| | ours | 99.4% | 36 | 4 | passes | 925 | 6,227 |

The ground truth is the everyayah cuts found in mp3quran's files: 662 starts in 19 surahs for Husary (1, 2, 18, 21, 31, 36, 67, 103–114, less the 60 not found), 928 in 23 for Minshawi (1, 2, 9, 18, 52–57, 67, 103–114, less An-Najm). Where v4, QUA and ours differ from it, they differ together: Husary's 2:119 and Minshawi's 2:160, 2:193 and 2:217 start the same first word 0.3–1 s after the cut, past a breath; Minshawi's 9:93 cut begins with the last words of 9:92 («…جِدُوا مَا يُنْفِقُونَ»), so there the cut is wrong.

**Against Maher's mp3quran timings**, the reference: our starts are 720 ms later (median; 95th percentile 1,000 ms; worst 9.7 s, 13:1), because mp3quran puts a start where the pause begins and we put it 200 ms before the voice. Where the voice begins, 6,193 of 6,236 agree (median 0 ms, 95th percentile 0 ms). The model's transcript of the 1.5 s after each start sorts the other 43:

- 28 are mp3quran's mistakes: ayah 1 starting after «ال» of «الم», «الر», «المر», «المص» in 11 surahs (13:1 by 9.5 s); the next ayah starting inside the held letters of «يس», «حم», «طسم», «كهيعص», «حم ۝ عسق» in 11 surahs (36:2 by 3.1 s); and six starts in the last word of the ayah before or after the first word (14:25, 22:19, 38:58, 51:16, 108:1, 112:1).
- 13 are both before the ayah's first word, 0.3–1.7 s apart, with a breath or a short pause between them.
- 2 are ours: 68:1 «نٓ», 3.4 s late (above), and 9:80, where ours is 1.4 s before v4's and neither transcript is clear.

v4 has the same 28 right. Our starts sit 110–150 ms before v4's (median), its starts being at the voice (40 ms before it, median) and ours 200 ms before the first letter.

**The aligner alone**, on per-ayah files joined (so the starts are exact): on Sudais's, whose ayat follow each other 30 ms apart with no pause to help, our starts are 43 ms from the joins (median; 95th percentile 218 ms; worst 664 ms, 67:10). On Abdul Basit's, every start is in the silence before the right ayah.

**Shawared's MMS model** (DigitalKhatt's text through uroman) did worse on Maher's 16 surahs tried (1, 18, 36, 67, 103–114): 16 of 290 starts in another pause than v4's, 5.5% off a pause, failing the check, against none for the Quran model. It also loses the path with the band: its letters are less sure, so the best state lags minutes behind the recitation, and it needed the whole table (feasible up to Al-Kahf, not Al-Baqarah).

### Cost

| | GPU (GTX 1660 SUPER, 6 GB) | CPU (i5-8500, 6 cores) |
|---|---|---|
| Model (emissions) | 1.4 min per hour of audio; 5.1 GB of GPU memory, 3.3 GB of RAM at most (Al-Baqarah) | 25–30 min per hour of audio (with other work running); 5.3 GB of RAM |
| Alignment (Viterbi, CPU) | 4 s per hour of audio; the band takes 540 MB per hour of audio (1.2 GB for Al-Baqarah) | the same |
| A 25-hour reciter | about 35 min | about 10 hours |

CUDA works with PyTorch 2.8 (cu128). In float16 the model's activations overflow to NaN, so it runs in float32. Every heavy job ran under `systemd-run -p MemoryMax=16G`.

## mp3quran v4

mp3quran's v4 API (`api.mp3quran.net/v4`) publishes one timing release, 2026.10.8, made by its own forced alignment against the text at `text.quran.ws` and published on 4 December 2026. It times ayat, words, letters and phonemes, for 266 recordings: 25,634 surah files accepted, 34 turned away by its own gate (failed alignment 28, wrong surah 5, silent 1), none of them ours.

- **The same files.** v4's ids aren't v3's read ids, but its recording codes are v3's folders (`maher-muaiqly/r3` is read 133). Each surah in the release carries its audio's sha256 and size: for all 21 reciters built, all 114 match the files the builder downloaded. So v4's timings fit our files exactly, wherever the audio is served from.
- **The shape.** Each surah is a list of `[ayah, start, end]`, ayah 0 being the basmala; an ayah said twice is listed twice (the first is kept here). A start is at the voice: 40 ms before it (median) for Maher, where v3 sits at the start of the pause. Each ayah has its own end, so the pause between ayat is explicit.
- **The basmala** (ayah 0) lands within 150 ms of ours in all 112 of Maher's surahs, and gets 11 and 13 right where the builder's is 7 s late.

The builder's pause check on v4, all 114 surahs, against today's v3 (the verdict on the timings; the file checks are unchanged):

| Reciter (read) | v3 | v4 |
|---|---|---|
| Maher (133), Alafasy (123), Husary mujawwad (119), Ghamdi (30), Shatri (4), Ayyub (109), Tablawi (106), Baleela (217) | pass | pass |
| Husary murattal (118) | fails: Al-Anbya runs past the file | **passes**: 100.0% in a pause, 1 off |
| Minshawi (112) | fails: 3.9% off; At-Tawbah, At-Tur, An-Najm past the file | **passes**: 99.4%, 4 off |
| Abkar (12) | fails: 89.0% in a pause, 4.6% off | **passes**: 92.0%, 1.7% off |
| Bukhatir (46) | fails: Ash-Sharh 2.6 s off | **passes**: 97.8%, 1.1% off |
| Jalil (20) | fails: 3.1% off, Ali 'Imran past the file | **passes**: 98.3%, 0.9% off |
| Abdul Basit (51) | fails: 77.0%, 15.7% off, shifts | timings **pass** (98.6%, 1.4% off); 6 and 7 still fail the file checks (junk between frames, damaged headers) |
| Sudais (54) | fails: 5.9% off, Al-Kafirun 2.1 s | fails: 4.8% off |
| Abbad (81) | fails: 3.7% off | fails: 3.3% off, Az-Zalzalah 1.9 s |
| Qatami (86) | fails: 3.4% off, At-Takathur 2.9 s | fails: Quraysh 2.5 s (4 ayat) |
| Banna (122) | fails: 84.9% in a pause | fails: 88.4%, Al-'Asr 2.3 s |
| Jaber (76) | fails: 88.3% | fails: 88.7%, 3.9% off |
| Budair (43) | fails: 76.7% | fails: 77.7%, 4.7% off |
| Rifai (89) | fails: 4.2% in a pause (his echo fills the pauses) | fails: 5.5% |

v4 rescues 5 reciters outright (13 would pass) and Abdul Basit's timings.

**v4 against our alignment and the ground truth** is in the results table above: the same pause for 6,234 of Maher's 6,236 starts, 6,234 of Husary's, 6,227 of Minshawi's; and as close to the ground truth as ours and QUA. QUA and v4 agree as closely (6,233 and 6,231), so three aligners built apart land on the same pauses.

**Where v4 and ours differ, v4 is right**, by the transcript: 68:1 «نٓ» (ours 3 s late in all three), Minshawi's 44:1 and 46:1 «حمٓ», the surahs without a basmala and the repeated passages (above). On Abdul Basit's six worst surahs under v3 (18, 37, 40, 45, 68, 85: 33.6% in a pause, four of them a whole 2.5–3 s late), v4 has 99.8% in a pause and ours 99.6%, the same pause for 486 of 488 starts. In the 18 other reciters' short surahs (1 and 78–114, 571 starts each), ours and v4 put 495–571 starts in the same pause; the reciters with the fewest (Banna 495, Qatami 498, Ghamdi 541, Abbad 541, Bukhatir 543) are the ones with repeats or no basmala.

### The reciters v4 doesn't rescue

Our alignment, done independently, gives nearly the same pause check as v4 on each of them (short surahs, 571 starts each, in a pause / off):

| Reciter (read) | v3 | v4 | ours | ours and v4 in the same pause |
|---|---|---|---|---|
| Sudais (54) | 62.3% / 157 | 65.1% / 141 | 65.5% / 139 | 548 |
| Abbad (81) | 81.8% / 100 | 82.8% / 95 | 81.6% / 101 | 541 |
| Qatami (86) | 90.9% / 44 | 95.4% / 19 | 90.4% / 48 | 498 |
| Banna (122) | 55.0% / 64 | 56.2% / 49 | 55.0% / 54 | 495 |
| Jaber (76) | 63.7% / 90 | 65.7% / 82 | 65.7% / 81 | 551 |
| Budair (43) | 73.6% / 70 | 75.7% / 58 | 76.0% / 54 | 562 |
| Rifai (89) | 6.7% / 25 | 9.8% / 8 | 9.8% / 6 | 560 |
| Ghamdi (30), who passes overall | 61.5% / 83 | 63.7% / 70 | 63.2% / 72 | 541 |

Sudais in full (all 114 surahs, 21 hours) says the same: ours and v4 put 6,171 of 6,236 starts in the same pause and get the very same pause check, 92.9% in a pause, 145 joined, 298 off (4.8%). Of v4's first eight "off" starts (1:4, 3:33, 4:118, 6:163, 7:122, 8:63, 10:21, 11:119), the transcript after every one, ours and v4's, begins with the ayah's first word: Sudais carries one ayah into the next with less than the 200 ms the check calls a pause.

When two aligners that share nothing agree on 96–99% of a reciter's starts and both still "fail", the check is what fails: these reciters' short surahs have no pause of 200 ms at the depth the check measures (fast, joined ayat, or echo), so it can neither confirm nor refute. Their verdict needs another rule (two sources agreeing) or listening, not other timings. Qatami is the exception: there v4 does better than ours, because of his repeats.

## Recommendation

**Take the timings from mp3quran v4**, checked by the builder as today, and keep our alignment as a second opinion.

- v4 is exact to the file (sha256 per surah), so the catalog's rule that timings fit the exact file holds without measuring anything.
- On every comparison here it is at least as good as our own alignment and fixes the cases ours gets wrong; QUA, built apart, agrees with it on 99.9% of starts.
- It costs one 2–3 MB download per reciter, against 35 GPU minutes (or 10 CPU hours) and a 1.2 GB model for ours, and gives the basmala, each ayah's end, and the word timings a later version might want.
- Per-ayah recordings are not worth hosting as new files: their cuts vary by reciter, and the ones that are good (Husary, Minshawi) are mp3quran's own recordings, which v4 already times.
- Our aligner stays useful where nothing else is: recordings v4 lacks, and a second opinion where the pause check proves little. Agreement within 250 ms between v4 and ours (or QUA) could become a second way to pass the check, for the reciters with few pauses; that is a rule change for the owner to decide.

## What the switch would take

About **two days**:

1. **Builder (about a day).** In `scripts/catalog/mp3quran.ts`, find the v4 recording by the read's folder code, download `cdn.mp3quran.net/timings/<release>/recitations/<id>.json` once into the cache, and stop on any surah whose sha256 isn't the downloaded file's. Take ayah starts from `ayah_timings` (the first of a repeated ayah) and the basmala from ayah 0, instead of v3's starts and `findBasmala`. Pin the release in the code, as the text is pinned, so a new release is a reviewed rebuild. Tests for the mapping, the checksum stop and repeated ayat.
2. **Where a start sits.** v4 starts at the voice. A tap there can clip the first consonant, and a start is "in a pause" only by the check's 250 ms grace. Moving each start back into the pause, 200 ms or to the previous ayah's end if closer (v4 gives the ends), keeps both right. A one-line choice, but the owner's.
3. **Rebuild and review (half a day to a day).** Rebuild the 21, read the reports, and decide the seven still failing: listen to the off starts of Sudais and Abbad, and decide whether recordings with hundreds of repeated ayat (Abkar, Banna, Jalil, Qatami, Bukhatir) belong in the app at all, since with one start per ayah the light can't follow a repeat.

**Risks.** v4 is five days old, and a new release may move starts; the pin and the checksums catch it, the pause check and a diff of the catalog show what moved. It depends on mp3quran's API staying up for builds (the downloaded release stays in the cache). Prayer recordings keep their repeats whatever the timings. Abdul Basit's two damaged files need replacing whichever timings are used.

## What failed or wasn't done

- The MMS model loses its way in long surahs within the band and does worse than the Quran model in short ones (above).
- Our aligner gets 68:1 «نٓ» wrong in every reciter, can't skip a basmala that isn't there, and can take the second time an ayah is said. Fixable (letter names for the muqatta'at, an optional basmala with a fair cost, an explicit repeat loop), but not done, as v4 already handles them.
- `locate.py` doesn't find ayat whose file isn't the take that was cut (Husary's Al-Anbya and Luqman); those are left out of the ground truth.
- Quran Lab's `mfa-quran-hafs` (Montreal Forced Aligner, per-ayah clips) wasn't run: it refines phone boundaries within an ayah, and ayah starts need nothing finer than the 20 ms frames.
- Not listened to by ear: every judgement above comes from the pause check, the ground truth and the model's transcripts.

## Reproducing

From the worktree, with the venv in `scripts/align/requirements.txt` and the builder's downloads in `~/.cache/bisawt/audio/`. These are the commands of 9 December, which name a recording by its mp3quran read number and read the builder's cache as it was laid out then: the read's files in `audio/<read>/`, and the reads' list in `mp3quran/reads.json`. The builder untangled the next day keeps them by the recording's code (`audio/maher-muaiqly/r3/`, [catalog.md](catalog.md)) and keeps no such list, so `locate.py`, `mp3quran_v4.py` and `qua_timings.py` don't run against today's cache as they are; `align.py` does, given the files with `--files`.

```sh
PY=~/.cache/bisawt/align/venv/bin/python
python3 -I scripts/align/everyayah_survey.py                       # everyayah's folders
$PY -I scripts/align/everyayah_join.py Husary_128kbps 1 67 103     # joined files and timings
$PY -I scripts/align/locate.py Husary_128kbps 118 1 2 21           # ground truth in mp3quran's files
$PY -I scripts/align/align.py 133 $(seq 1 114)                     # our alignment (GPU; --device cpu)
python3 -I scripts/align/mp3quran_v4.py 133 118 112                # v4, checked against our files
python3 -I scripts/align/qua_timings.py <qua zip> 118              # QUA
```
