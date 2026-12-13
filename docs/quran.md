# The Quran's text and search

The ayat page and the surah names are set in DigitalKhatt's New Madina font, so the text is DigitalKhatt's own, written for that font: the same letters as the printed Madina mushaf, with the marks in the order the font's shaping expects.

- `packages/quran` (`@bisawt/quran`): `BASMALA` and `BASMALA_WIDTHS`, `loadSurahText(surah)` and `surahText(surah)`, read from `packages/quran/text/`, a file per surah; and `search`, below.
- `scripts/quran/extract.ts`: writes `text/`, after checking its letters against the QPC Hafs text, with each ayah's words measured in the font. Never edit it by hand.

## The source

[DigitalKhatt/digitalkhatt-js](https://github.com/DigitalKhatt/digitalkhatt-js) at `be4e771fe0fd664042c11cc48c0b846e0e548a9b`, the commit the font is pinned to: `apps/site-angular/src/app/services/quran_text_madina.ts`, pinned by its address at that commit and its sha256. It is a TypeScript array of the mushaf's 604 pages, each a list of lines:

- a surah's heading, «سُورَةُ البَقَرَةِ», as its own line;
- the basmala, as its own line under every heading but Al-Fatihah's and At-Tawbah's;
- the ayat, run from line to line, each ending in the ayah mark and its number in Arabic-Indic digits: «۝٢٥٥».

The script reads the file as data, never running it: it accepts only nested arrays of single-quoted lines, and anything else is an error.

## text/

```json
basmala.json  { "text": "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", "widths": [[1345, 976, 2209, 2419], [0, 100, 100]] }
001.json      { "title": "سُورَةُ الفَاتِحَةِ", "ayat": ["بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", …], "widths": [[[…], […]], …] }
…
114.json      { "title": "سُورَةُ النَّاسِ", "ayat": [ … ], "widths": [ … ] }
```

- A file for each of the 114 surahs, by its number, with its heading as `title` and its ayat without their marks, `ayat[0]` being ayah 1.
- The lines are joined with a space and split at the ayah marks.
- The basmala lines under the headings are taken out, and `basmala.json` is Al-Fatihah's ayah 1, which they all repeat. The ayat page draws it above every surah that has one (`hasBasmala`).
- `widths[i]` is ayah `i + 1`'s words measured in New Madina as the ayat page sets the ayah, its end mark and number after a space as its last word: each word's width, then the gap after each but the last (a space and the font's kerning between the two words, never below 0). They are in the font's units, 1000 to the em, measured with HarfBuzz, which shapes as Skia does (`widthsInUnits` in `@bisawt/justify/harfbuzz`; `wordsAt` scales them to a text size). `basmala.json`'s are the basmala's as it stands above a surah, without a mark.

The ayat page scales the widths to its text size and breaks the lines from them (`apps/app/src/ayat/layout.ts`), so it measures no word to set a surah, and the web's plain text, shown while Skia loads, has the drawing's lines. Skia measures only the words of a line it justifies, and takes a word's width from its own measure before stretching it: Skia rounds each glyph's advance at a size, so its widths come within 0.005 px of the kept ones, not to the bit. The font scales with its size, so the widths are the same at every size; `scripts/quran/extract.test.ts` measures four surahs' again and checks them against the files, and checks three of Al-Kahf's ayat against CanvasKit's own measure. The widths also set the page's largest text size: the widest piece a line can't break, «ٱلْمُسْتَكْبِرِينَ ۝٢٣» (An-Nahl 23, a word with the end mark kept to it), is 5.102 em, so the text grows with the phone's setting only until that piece fills the column (`WIDEST` and `largestSize` in `layout.ts`; `layout.test.ts` finds it again in all 114 files).

The phones ship all of it (`text.native.ts`: Metro bundles every file), so `surahText(surah)` always has a surah's text there. The web loads a surah's text only when its ayat are shown, or ahead for the playing surah (`text.web.ts`): Metro makes each file a script of its own, named by its contents so the browser keeps it, and the listen page doesn't download the Quran's 2.1 MB, and the ayat page downloads only its surah (Al-Baqarah, the longest, is 41 KB with gzip and 32 KB with Brotli, a third of it the widths). `loadSurahText(surah)` loads it once, and `surahText(surah)` gives it once it's there. Node and Bun, for the tests and scripts, import each file when asked (`text.ts`).

The script stops, writing nothing, if an ayah's number isn't the next one, a surah's heading has no basmala line under it where it should, a surah ends inside an ayah, or there aren't 114 surahs. `packages/quran`'s tests check each surah's ayah count against `SURAHS`.

## The check against QPC Hafs

QPC Hafs is the King Fahd Complex's Uthmani text in the Hafs reading. Before writing anything, the script compares every ayah's letters with it, and stops if any ayah differs or either text has an ayah the other lacks.

- The source: version 18 of the Complex's data files (2021-10-25), `hafs/data/hafsData_v18.json` in [thetruetruth/quran-data-kfgqpc](https://github.com/thetruetruth/quran-data-kfgqpc) at `e35e7b590ba68ff451f32aba92a8f078fd11966f`, pinned by that address and its sha256. One entry per ayah: `sora`, `aya_no` and `aya_text`, which ends in the ayah's number.
- What is compared: the letters alone (`letters` in `scripts/quran/qpc.ts`). Each text is decomposed (NFD), then the marks, spaces, numbers and signs, tatweel and hamza are taken out. These are where the two texts write the same ayah differently: QPC writes «أ» as one character, DigitalKhatt as an alef, a combining hamza and grapheme joiners; DigitalKhatt sets some hamzas on a tatweel («بِٱلْـٔ͏َاخِرَةِ»); 2:72 has a hamza mark in one and a hamza letter in the other; and 15:7, 27:20 and 36:22 join two words in QPC («لَّوۡمَا», «مَالِيَ») that DigitalKhatt writes apart.
- What still has to match: every other letter, in order, including alef wasla «ٱ», alef maqsura «ى», ta marbuta «ة» and the small waw and ya «ۥ ۦ». All 6,236 ayat do.

## Command

- `bun run quran:extract` downloads both files once into `~/.cache/bisawt/quran/` (kept by their checksums), checks the text against QPC Hafs, and writes `packages/quran/text/`. Run on the pinned files, it writes it byte for byte as committed.

## Search spellings

Search finds each surah by its names in `SURAHS` and each reciter by the names in the catalog, folded so that most other spellings meet them. The spellings that folding doesn't reach are data, so that adding one needs no code:

- `packages/quran/src/surah-spellings.json`, by surah number: the other Arabic names («براءة», «بني إسرائيل», «المؤمن», «حم السجدة», «الدهر», «تبت», «تبارك», «عم», …), letters spelled out («ياسين», «طاها», «صاد», «قاف», «نون»), and English spellings: tanzil.net's transliterations (`quran-data.js`) and mp3quran's English names where folding doesn't reach them (Ad-Dhuhaa, Az-Zariyat, Al-Mumtahinah), and everyday ones (Kahaf, Rehman, Kausar, Zilzal, Inshirah, Tabarak, Amma, …).
- `packages/quran/src/reciter-spellings.json`: under `reciters`, by id, fuller Arabic names («مشاري بن راشد العفاسي») and English spellings folding doesn't reach (Maaiqly, Abdel Basset, Dawsari, Ajamy, Huthaify, …); under `styles`, the words for murattal and mujawwad.

Spellings that folding already reaches are left out. The tests check that every spelling finds its surah, or a reciter of that name, first.

## Search

`search(query, reciters)` finds surahs and reciters, never passages, and gives its matches best first: a surah, a reciter, or a pair of both. Return plays the first.

- **By number:** «٣٦», «۳۶» or 36 is surah 36.
- **By name:** the query and every name are folded before they're compared:
  - Arabic: no marks or tatweel; no hamza, so أ إ آ ٱ ؤ ئ read as ا و ي; ة as ه; ى and Persian ی as ي; ک as ك.
  - Latin: lower case; no accents or apostrophes; hyphens break words like spaces; e as i, o as u, y as i, w as u, q as k; a final h after a vowel dropped; doubled letters, and doubled sh, th, dh, kh and gh, as one. So Yaseen and Yasin, Hood and Hud, Quraysh and Quraish, Baqarah and Baqara, Muddaththir and Muddathir meet.
  - Articles (al, el, an, ash, at, … and «ال»), written apart or onto the word, may be there or not: Al Kahf, Al-Kahf, Alkahf, El Kahf and Kahf; العفاسي and عفاسي.
  - «سورة», surah, by, «بصوت», «الشيخ», sheikh and the like are left out: «سورة الكهف بصوت العفاسي».
- **How well it matches,** best first: the whole name (Al-Kahf); some of its words (Alafasy, for Mishary Alafasy); the start of the name; the start of a later word. A start counts while typing, and the last word may be half typed: Kah finds Al-Kahf.
- **A surah and a reciter:** the query is split in two, in every place and either order. When one side names a surah or a reciter in whole words, and the other matches the other kind, even by its start, the pair is a match. The order is: what the whole query names in full, the pairs, the rest of what the whole query matches, and then what each side matches on its own, so «الكهف السديس» gives Al-Kahf by Sudais, then Al-Kahf, then Sudais.
- **Style:** murattal, mujawwad, «مرتل» or «مجود» keeps that style's reciters: «الحصري مجود» is Husary's mujawwad recording.
- Equally good matches keep the surahs' order and the reciters' list order, surahs first.

The phones' players carry the same search, ported step for step to Swift and Kotlin (`Core/Search.swift` and `core/Search.kt` in `apps/app/modules/bisawt-player`), for Siri and the car, which run with no JavaScript. `packages/quran/src/search.json` holds the cases all three run.

## Spoken requests

What Siri or the car's assistant passes on («شغّل سورة الكهف بصوت مشاري العفاسي», "Play Surah Al-Kahf by Mishary Alafasy on Bisawt") is read by `asked`, on the phones only, from the search's own words and keys. It names a surah, a reciter, both or neither:

- Only whole words count, as speech has no half-said word; a surah counts only by its whole name, in any spelling, or its number, as the words of its other names («أم القرآن», «هل أتى») are everyday words in a request. A reciter counts by any run of his name's words: Alafasy.
- Words that name nothing are left out: «شغّل», "Play", and the request's words about the app («على بصوت», «في تطبيق بصوت», "on Bisawt"), dropped before the letters are folded, so «على» never reads as «علي» and "Nuh on" never joins into Nun.
- The word said right after «سورة» or "surah" belongs to the surah's name, so «سورة إبراهيم بصوت الدوسري» is Ibrahim by Al-Dosari, while «إبراهيم الدوسري» alone is the reciter. A word starting «لل» reads as «ال», as in «للدوسري».
- Of the ways to read a request (a surah, a reciter, or one of each on words apart), the one that accounts for most of its words wins; then the one with the longest name, so «علي جابر» is the reciter, not Ali 'Imran, and "Ibrahim Al-Dosari" the reciter, while "Surah Ibrahim by Yasser Al-Dosari" is Ibrahim by Yasser Al-Dosari.
- A style word keeps that style's recording, as in the search.

It plays what it names, the surah or the reciter in hand standing in for the one it leaves out: a surah alone plays in the voice in hand, and a reciter alone carries the surah in hand on. A request with nothing said ("Play Bisawt") plays the one in hand, and one whose words name nothing plays nothing. `apps/app/modules/bisawt-player/voice.json` holds its cases.
