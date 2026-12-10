// A surah's text on the phones, which ship all of it: Metro bundles every surah's file.
import { fileOf } from "./loader.ts";
import type { ayat as Ayat, loadAyat as LoadAyat } from "./text.ts";

const files = require.context("../text", false, /^\.\/\d{3}\.json$/);

export const ayat: typeof Ayat = (surah) => files<{ ayat: string[] }>(fileOf(surah)).ayat;

export const loadAyat: typeof LoadAyat = async (surah) => ayat(surah)!;
