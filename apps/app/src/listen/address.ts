// A surah's address, /<lang>/<reciter>/<surah>/<ayah>, both ways: a link opens
// the surah in that voice at that ayah, paused, and while the ayat are open the
// address follows the surah and the reciter being recited. A link's ayah leaves
// the address once applied, so reloading resumes where the listener got to. The address is read
// from the path: the router's params can still hold a surah the address has
// moved on from, as when About opens over the ayat, and while About is open the
// listen screen has no address of its own.
import type { Reciter } from "@bisawt/catalog";
import type { Event, State } from "@bisawt/player";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import type { Lang } from "../i18n";
import { takeRestoredPage } from "../page";
import { paths, playedAt, surahOfSlug, surahPathOf, surahSlug } from "../paths";
import { useHydrated } from "../ui/viewport";

/** A surah address's own parts, to tell whether it is still the one last handled. */
const keyOf = (reciter: string, slug: string, ayah = "") => `${reciter}/${slug}/${ayah}`;

export function useAddress({
  lang,
  path,
  state,
  reciters,
  send,
}: {
  lang: Lang;
  /** The address in view, or null while another page covers the listen screen. */
  path: string | null;
  state: State;
  reciters: readonly Reciter[];
  send(event: Event): void;
}) {
  const router = useRouter();
  const address = path === null ? null : surahPathOf(path);
  /** The surah address last opened or written here, which needs nothing more done. */
  const settled = useRef<string | null>(null);
  /** A link's reciter the catalog doesn't list yet, which the refreshed catalog may, the link's surah, and the reciter
   *  playing it for him meanwhile. */
  const waiting = useRef<{ reciter: string; surah: number; instead: string } | null>(null);
  /** Where a link sent the player, until its state gets there. */
  const opening = useRef<{ reciter: string; surah: number } | null>(null);
  // In the browser the player's own state arrives only after the page hydrates.
  const live = useHydrated();
  /** Whether a link's reciter still waits for the catalog: his surah in hand, in the voice playing it for him, and the
   *  link's address in view, or a page over it, as About is. Another surah, or the listen page, leaves the link. */
  const holds = (link: { surah: number; instead: string }) =>
    state.surah === link.surah &&
    state.reciter === link.instead &&
    (path === null || (address !== null && surahOfSlug(address.slug) === link.surah));

  useEffect(() => {
    if (!live || path === null) return;
    // A page Android brings back isn't a link: the player may have played on, or still be playing, since it was
    // open, so it shows where the player is, and the address follows it below.
    const restored = takeRestoredPage() === path;
    // Back on the listen page, a link to the surah last opened opens it again, and a link's reciter waiting for the
    // catalog is forgotten, whether or not the player has got to the link's surah yet.
    if (!address) {
      settled.current = null;
      waiting.current = null;
      return;
    }
    const key = keyOf(address.reciter, address.slug, address.ayah);
    if (settled.current === key) return;
    settled.current = key;
    if (restored) return;
    const target = playedAt(path, reciters, state.reciter);
    if (!target) return router.replace(paths.listen(lang));
    const { reciter, surah, ayah } = target;
    waiting.current = reciter === address.reciter ? null : { reciter: address.reciter, surah, instead: state.reciter };
    if (reciter !== state.reciter || surah !== state.surah) opening.current = target;
    // The rules open a link's surah in its voice in one go, paused, on the phones as in a browser, which won't play a
    // page nobody has touched.
    send({ type: "open", surah, ayah, reciter });
    if (address.ayah !== undefined) {
      settled.current = keyOf(address.reciter, surahSlug(surah));
      router.replace(paths.surah(lang, address.reciter, surah));
    }
    // The state this reads is the one before these events; the address is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, path]);

  // A link's reciter the catalog lists once it is refreshed takes over the link's surah, while the link holds; leaving
  // it forgets him, so a catalog that lists him later doesn't take over whatever plays then. Nothing is left while
  // the player is still on its way to the link.
  useEffect(() => {
    const link = waiting.current;
    const target = opening.current;
    if (!link || (target && (target.surah !== state.surah || target.reciter !== state.reciter))) return;
    if (!holds(link)) return void (waiting.current = null);
    if (reciters.some((r) => r.id === link.reciter)) {
      waiting.current = null;
      send({ type: "switchReciter", reciter: link.reciter });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reciters, send, state.surah, state.reciter, path]);

  // The next surah began, or another voice took over: the open page's address says so, also when the
  // page comes back from another (About) that had no surah in its address. A link's own change waits
  // until the player has made it, so the address isn't taken back, and so does a page rendered ahead of
  // time, whose player is the one it was rendered with until it hydrates.
  useEffect(() => {
    if (!live) return;
    const target = opening.current;
    if (target) {
      if (target.surah === state.surah && target.reciter === state.reciter) opening.current = null;
      return;
    }
    const shown = address && surahOfSlug(address.slug);
    if (!shown) return;
    // A link's reciter the catalog may yet list keeps the address while he waits.
    if (waiting.current && holds(waiting.current)) return;
    if (shown === state.surah && address.reciter === state.reciter) return;
    settled.current = keyOf(state.reciter, surahSlug(state.surah));
    router.replace(paths.surah(lang, state.reciter, state.surah));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, state.surah, state.reciter, path]);
}
