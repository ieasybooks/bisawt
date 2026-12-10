// Android may close the app in the background, or make its activity again after
// a change such as another language, and then opens the page that was open, which
// BisawtPage keeps for it (bisawt-player's plugin, withPageBack). iOS and the web
// have no such module.
import { requireOptionalNativeModule } from "expo";
import { useEffect } from "react";

const page = requireOptionalNativeModule<{ keep(path: string): void; takeRestored(): string | null }>("BisawtPage");

/** Keeps `path` as the page open. */
export function useKeptPage(path: string) {
  useEffect(() => page?.keep(path), [path]);
}

/** The page Android brought back as the link that started the app, once. */
export const takeRestoredPage = (): string | null => page?.takeRestored() ?? null;
