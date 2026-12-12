// A surah's text on the web, loaded when it is shown rather than with the app: Metro makes each surah's file a
// script of its own, named by its contents, so the browser keeps it.
import { loader } from "./loader.ts";

const files = require.context("../text", false, /^\.\/\d{3}\.json$/, "lazy");

export const { surahText, loadSurahText } = loader((file) => files(file));
