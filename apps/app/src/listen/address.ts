// A surah's address, /<lang>/<reciter>/<surah>/<ayah>, both ways: a link opens
// the surah in that voice at that ayah, paused, and while the ayat are open the
// address follows the surah and the reciter being recited. The address is read
// from the path: the router's params can still hold a surah the address has
// moved on from, as when About opens over the ayat.
import type { Reciter } from "@bisawt/catalog";
import type { Event, State } from "@bisawt/player";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import type { Lang } from "../i18n";
import { paths, surahOfSlug, surahPathOf, surahSlug } from "../paths";
import { useHydrated } from "../ui/viewport";

/** A surah address's own parts, to tell whether it is still the one last handled. */
const keyOf = (reciter: string, slug: string, ayah = "") => `${reciter}/${slug}/${ayah}`;

export function useAddress({
  lang,
  state,
  reciters,
  send,
}: {
  lang: Lang;
  state: State;
  reciters: readonly Reciter[];
  send(event: Event): void;
}) {
  const router = useRouter();
  const address = surahPathOf(usePathname());
  /** The surah address last opened or written here, which needs nothing more done. */
  const settled = useRef<string | null>(null);
  /** A link's reciter the catalog doesn't list yet: the refreshed catalog may. */
  const waiting = useRef<string | null>(null);
  /** Where a link sent the player, until its state gets there. */
  const opening = useRef<{ reciter: string; surah: number } | null>(null);
  // In the browser the player's own state arrives only after the page hydrates.
  const live = useHydrated();

  useEffect(() => {
    if (!live || !address) return;
    const key = keyOf(address.reciter, address.slug, address.ayah);
    if (settled.current === key) return;
    settled.current = key;
    const surah = surahOfSlug(address.slug);
    if (!surah) return router.replace(paths.listen(lang));
    const reciter = reciters.find((r) => r.id === address.reciter);
    waiting.current = reciter ? null : address.reciter;
    const target = { reciter: reciter?.id ?? state.reciter, surah };
    if (target.reciter !== state.reciter || target.surah !== state.surah) opening.current = target;
    if (reciter && reciter.id !== state.reciter) send({ type: "switchReciter", reciter: reciter.id });
    // The rules open a link paused, on the phones as in a browser, which won't play a page nobody has touched.
    const ayah = Number(address.ayah);
    send({ type: "open", surah, ayah: Number.isInteger(ayah) ? ayah : null });
    // The state this reads is the one before these events; the address is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, address?.reciter, address?.slug, address?.ayah]);

  useEffect(() => {
    const id = waiting.current;
    if (id && reciters.some((r) => r.id === id)) {
      waiting.current = null;
      send({ type: "switchReciter", reciter: id });
    }
  }, [reciters, send]);

  // The next surah began, or another voice took over: the open page's address says so, also when the
  // page comes back from another (About) that had no surah in its address. A link's own change waits
  // until the player has made it, so the address isn't taken back.
  useEffect(() => {
    const target = opening.current;
    if (target) {
      if (target.surah === state.surah && target.reciter === state.reciter) opening.current = null;
      return;
    }
    const shown = address && surahOfSlug(address.slug);
    if (!shown) return;
    // A link's reciter the catalog may yet list holds the address only while its surah plays.
    if (waiting.current) {
      if (shown === state.surah) return;
      waiting.current = null;
    }
    if (shown === state.surah && address.reciter === state.reciter) return;
    settled.current = keyOf(state.reciter, surahSlug(state.surah));
    router.replace(paths.surah(lang, state.reciter, state.surah));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.surah, state.reciter, address?.reciter, address?.slug]);
}
