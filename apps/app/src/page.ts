// Android may close the app in the background, and make its activity again when
// the listener comes back: the page open then opens again, which BisawtPage keeps
// for it (bisawt-player's plugin, withPageBack). iOS and the web have no such module.
import { requireOptionalNativeModule } from "expo";
import { useEffect } from "react";

const page = requireOptionalNativeModule<{ keep(path: string): void }>("BisawtPage");

/** Keeps `path` as the page open. */
export function useKeptPage(path: string) {
  useEffect(() => page?.keep(path), [path]);
}
