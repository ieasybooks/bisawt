import type { Reciter } from "@bisawt/catalog";
import { useMemo } from "react";
import type { Lang } from "../i18n";

/** The reciters A to Z by their names in `lang`, as the picker and Downloads list them. */
export const useByName = (reciters: readonly Reciter[], lang: Lang) =>
  useMemo(() => [...reciters].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang)), [reciters, lang]);
