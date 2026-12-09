# The Quran's text

The ayat page and the surah names are set in DigitalKhatt's New Madina font, so the text is DigitalKhatt's own, written for that font: the same letters as the printed Madina mushaf, with the marks in the order the font's shaping expects.

- `packages/quran` (`@bisawt/quran`): `ayat(surah)`, `BASMALA` and `title(surah)`, read from `packages/quran/text.json`, which the app ships.
- `scripts/quran/extract.ts`: writes `text.json`, after checking its letters against the QPC Hafs text. Never edit it by hand.

## The source

[DigitalKhatt/digitalkhatt-js](https://github.com/DigitalKhatt/digitalkhatt-js) at `be4e771fe0fd664042c11cc48c0b846e0e548a9b`, the commit the font is pinned to: `apps/site-angular/src/app/services/quran_text_madina.ts`, pinned by its address at that commit and its sha256. It is a TypeScript array of the mushaf's 604 pages, each a list of lines:

- a surah's heading, «سُورَةُ البَقَرَةِ», as its own line;
- the basmala, as its own line under every heading but Al-Fatihah's and At-Tawbah's;
- the ayat, run from line to line, each ending in the ayah mark and its number in Arabic-Indic digits: «۝٢٥٥».

The script reads the file as data, never running it: it accepts only nested arrays of single-quoted lines, and anything else is an error.

## text.json

```json
{ "basmala": "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", "surahs": [{ "title": "سُورَةُ الفَاتِحَةِ", "ayat": ["بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", …] }, …] }
```

- `surahs`: all 114 in order, each with its heading as `title` and its ayat without their marks, `ayat[0]` being ayah 1.
- The lines are joined with a space and split at the ayah marks.
- The basmala lines under the headings are taken out, and `basmala` is Al-Fatihah's ayah 1, which they all repeat. The ayat page draws it above every surah that has one (`hasBasmala`).

The script stops, writing nothing, if an ayah's number isn't the next one, a surah's heading has no basmala line under it where it should, a surah ends inside an ayah, or there aren't 114 surahs. `packages/quran`'s tests check each surah's ayah count against `SURAHS`.

## The check against QPC Hafs

QPC Hafs is the King Fahd Complex's Uthmani text in the Hafs reading. Before writing anything, the script compares every ayah's letters with it, and stops if any ayah differs or either text has an ayah the other lacks.

- The source: version 18 of the Complex's data files (2021-10-25), `hafs/data/hafsData_v18.json` in [thetruetruth/quran-data-kfgqpc](https://github.com/thetruetruth/quran-data-kfgqpc) at `e35e7b590ba68ff451f32aba92a8f078fd11966f`, pinned by that address and its sha256. One entry per ayah: `sora`, `aya_no` and `aya_text`, which ends in the ayah's number.
- What is compared: the letters alone (`letters` in `scripts/quran/qpc.ts`). Each text is decomposed (NFD), then the marks, spaces, numbers and signs, tatweel and hamza are taken out. These are where the two texts write the same ayah differently: QPC writes «أ» as one character, DigitalKhatt as an alef, a combining hamza and grapheme joiners; DigitalKhatt sets some hamzas on a tatweel («بِٱلْـٔ͏َاخِرَةِ»); 2:72 has a hamza mark in one and a hamza letter in the other; and 15:7, 27:20 and 36:22 join two words in QPC («لَّوۡمَا», «مَالِيَ») that DigitalKhatt writes apart.
- What still has to match: every other letter, in order, including alef wasla «ٱ», alef maqsura «ى», ta marbuta «ة» and the small waw and ya «ۥ ۦ». All 6,236 ayat do.

## Command

- `bun run quran:extract` downloads both files once into `~/.cache/bisawt/quran/` (kept by their checksums), checks the text against QPC Hafs, and writes `packages/quran/text.json`. Run on the pinned files, it writes it byte for byte as committed.

## Search spellings

Search finds each surah by its names in `SURAHS` and each reciter by the names in the catalog, folded so that most other spellings meet them (see Search). The spellings that folding doesn't reach are data, so that adding one needs no code:

- `packages/quran/src/surah-spellings.json`, by surah number: the other Arabic names («براءة», «بني إسرائيل», «المؤمن», «حم السجدة», «الدهر», «تبت», «تبارك», «عم», …), letters spelled out («ياسين», «طاها», «صاد», «قاف», «نون»), and English spellings: tanzil.net's transliterations (`quran-data.js`) and mp3quran's English names where folding doesn't reach them (Ad-Dhuhaa, Az-Zariyat, Al-Mumtahinah), and everyday ones (Kahaf, Rehman, Kausar, Zilzal, Inshirah, Tabarak, Amma, …).
- `packages/quran/src/reciter-spellings.json`: under `reciters`, by id, fuller Arabic names («مشاري بن راشد العفاسي») and English spellings folding doesn't reach (Maaiqly, Abdel Basset, Dawsari, Ajamy, Huthaify, …); under `styles`, the words for murattal and mujawwad.

Spellings that folding already reaches are left out. The tests check that every spelling finds its surah, or a reciter of that name, first.
