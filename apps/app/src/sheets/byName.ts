import type { Reciter } from "@bisawt/catalog";
import { useMemo } from "react";
import type { Lang } from "../i18n";

/** The reciters A to Z by their names in `lang`, as the picker and Downloads list them, and the car (car.json). */
export const byName = <T extends Pick<Reciter, "name">>(reciters: readonly T[], lang: Lang) =>
  [...reciters].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang));

export const useByName = (reciters: readonly Reciter[], lang: Lang) => useMemo(() => byName(reciters, lang), [reciters, lang]);
