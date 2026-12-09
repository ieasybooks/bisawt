# The Quran's text

The ayat page and the surah names are set in DigitalKhatt's New Madina font, so the text is DigitalKhatt's own, written for that font: the same letters as the printed Madina mushaf, with the marks in the order the font's shaping expects.

- `packages/quran` (`@bisawt/quran`): `ayat(surah)`, `BASMALA` and `title(surah)`, read from `packages/quran/text.json`, which the app ships.
- `scripts/quran/extract.ts`: writes `text.json`. Never edit it by hand.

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

## Command

- `bun run quran:extract` downloads the file once into `~/.cache/bisawt/quran/` (kept by its checksum) and writes `packages/quran/text.json`. Run on the pinned file, it writes it byte for byte as committed.
