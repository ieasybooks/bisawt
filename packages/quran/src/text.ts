// A surah's text in Node and Bun, for the tests and scripts: each surah's file, imported when asked for.
import { loader } from "./loader.ts";

export const { ayat, loadAyat } = loader(async (file) => (await import(`../text/${file}`, { with: { type: "json" } })).default);
