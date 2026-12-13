// A surah's text on the phones, which ship all of it: Metro bundles every surah's file.
import { fileOf, type SurahText } from "./loader.ts";
import type { loadSurahText as LoadSurahText, surahText as SurahTextOf } from "./text.ts";

const files = require.context("../text", false, /^\.\/\d{3}\.json$/);

export const surahText: typeof SurahTextOf = (surah) => files<SurahText>(fileOf(surah));

export const loadSurahText: typeof LoadSurahText = async (surah) => surahText(surah)!;
