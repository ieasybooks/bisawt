// A surah's address, /<lang>/<reciter>/<surah>/<ayah>, both ways: a link opens
// the surah in that voice at that ayah, paused, and while the ayat are open the
// address follows the surah and the reciter being recited.
import type { Reciter } from "@bisawt/catalog";
import type { Event, State } from "@bisawt/player";
import { useGlobalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import type { Lang } from "../i18n";
import { paths, surahOfSlug, surahSlug } from "../paths";
import { useHydrated } from "../ui/viewport";

type Params = { reciter?: string; surah?: string; ayah?: string };

/** A surah address's own parts, to tell whether it is still the one last handled. */
const keyOf = (reciter: string | undefined, slug: string, ayah = "") => `${reciter}/${slug}/${ayah}`;

export function useAddress({
  lang,
  state,
  reciters,
  send,
  reading,
}: {
  lang: Lang;
  state: State;
  reciters: readonly Reciter[];
  send(event: Event): void;
  /** Whether the address is a surah's. */
  reading: boolean;
}) {
  const router = useRouter();
  const params = useGlobalSearchParams<Params>();
  /** The surah address last opened or written here, which needs nothing more done. */
  const settled = useRef<string | null>(null);
  /** A link's reciter the catalog doesn't list yet: the refreshed catalog may. */
  const waiting = useRef<string | null>(null);
  /** Where a link sent the player, until its state gets there. */
  const opening = useRef<{ reciter: string; surah: number } | null>(null);
  // In the browser the player's own state arrives only after the page hydrates.
  const live = useHydrated();

  useEffect(() => {
    if (!live || !params.surah) return;
    const address = keyOf(params.reciter, params.surah, params.ayah);
    if (settled.current === address) return;
    settled.current = address;
    const surah = surahOfSlug(params.surah);
    if (!surah) return router.replace(paths.listen(lang));
    const reciter = reciters.find((r) => r.id === params.reciter);
    waiting.current = reciter ? null : (params.reciter ?? null);
    const target = { reciter: reciter?.id ?? state.reciter, surah };
    if (target.reciter !== state.reciter || target.surah !== state.surah) opening.current = target;
    if (reciter && reciter.id !== state.reciter) send({ type: "switchReciter", reciter: reciter.id });
    // The rules open a link paused, on the phones as in a browser, which won't play a page nobody has touched.
    const ayah = Number(params.ayah);
    send({ type: "open", surah, ayah: Number.isInteger(ayah) ? ayah : null });
    // The state this reads is the one before these events; the address is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, params.reciter, params.surah, params.ayah]);

  useEffect(() => {
    const id = waiting.current;
    if (id && reciters.some((r) => r.id === id)) {
      waiting.current = null;
      send({ type: "switchReciter", reciter: id });
    }
  }, [reciters, send]);

  // The next surah began, or another voice took over: the open page's address says so. A link's
  // own change waits until the player has made it, so the address isn't taken back.
  useEffect(() => {
    const target = opening.current;
    if (target) {
      if (target.surah === state.surah && target.reciter === state.reciter) opening.current = null;
      return;
    }
    const shown = params.surah && surahOfSlug(params.surah);
    if (!reading || !shown || waiting.current) return;
    if (shown === state.surah && params.reciter === state.reciter) return;
    settled.current = keyOf(state.reciter, surahSlug(state.surah));
    router.replace(paths.surah(lang, state.reciter, state.surah));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.surah, state.reciter]);
}
