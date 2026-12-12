// The web player: the rules in @bisawt/player on an <audio> element, with the
// place and favourites kept in this browser. Pages are rendered ahead of time
// with no browser, so nothing here starts until a page runs in one.
import { SURAHS, parseCatalog, type Reciter } from "@bisawt/catalog";
import bundled from "@bisawt/catalog/catalog.json";
import { launch, type Event, type Kept } from "@bisawt/player";
import { createWebPlayer, recordingsOf, type Source, type WebPlayer } from "@bisawt/player/web";
import Constants from "expo-constants";
import { useSyncExternalStore } from "react";
import type { Player, Position } from "./api";
import { OPEN_APP_EVENT } from "../stores/stores";
import { AUDIO_BASE } from "./config";

const SAVED = "bisawt.player";
const FAVOURITES = "bisawt.favourites";

const shipped: readonly Reciter[] = parseCatalog(bundled).reciters;
let reciters = shipped;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** What this browser keeps under `key`, or null: a browser can refuse a page its storage, which then throws. */
function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** Keeps `value` in this browser, if it lets the page. */
function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/** What the player kept in this browser, if it has the shape; launching checks the rest. */
function kept(): Kept | null {
  const { reciter, surah, places } = (stored(SAVED) ?? {}) as Partial<Kept>;
  return typeof reciter === "string" && typeof surah === "number" ? { reciter, surah, places: places ?? {} } : null;
}

// The rules keep the player's reciter in the catalog.
const reciter = (id: string) => reciters.find((r) => r.id === id)!;
const english = () => document.documentElement.lang.startsWith("en");
const source: Source = {
  get reciters() {
    return reciters.map((r) => r.id);
  },
  recording: (id, surah) => {
    const audio = reciter(id).surahs[surah - 1]!;
    return { ...audio, url: `${AUDIO_BASE}/${audio.file}` };
  },
  track: (state) => {
    const lang = english() ? "en" : "ar";
    return { title: SURAHS[state.surah - 1]![lang], artist: reciter(state.reciter).name[lang] };
  },
};

const browser = typeof window !== "undefined";
let position: Position = { ms: 0, duration: 0 };

/** Made as this module runs in a browser, not while React reads it, since making it calls back. */
const player: WebPlayer | null = browser
  ? createWebPlayer(
      source,
      kept(),
      // Paused at the surah it opens on, a page would otherwise buffer megabytes of a recording nobody may play
      // (6.5 MB of Al-Baqarah in its first 15 seconds); it reads the file's header until a tap plays it.
      Object.assign(new Audio(), { preload: "metadata" }),
      (state) => {
        store(SAVED, { reciter: state.reciter, surah: state.surah, places: state.places });
        changed();
      },
      (at) => {
        position = at;
        changed();
      },
    )
  : null;
if (player) {
  void refresh();
  // Leaving for the app from the site's app bar (app/+html.tsx) pauses the page, so the two don't play at once.
  window.addEventListener(OPEN_APP_EVENT, () => player.state.playing && player.send({ type: "toggle", now: Date.now() }));
}

/** The MD5 of the catalog this build ships (app.config.ts). */
const SHIPPED_MD5: unknown = Constants.expoConfig?.extra?.catalogMd5;

/**
 * The catalog from our storage, so new reciters and timing fixes need no release. It is usually the one this
 * build ships, whose 1.5 MB compressed would be downloaded for nothing: our storage's ETag for it, its bytes'
 * MD5 (weak once compressed), says so first.
 */
async function refresh() {
  const url = `${AUDIO_BASE}/catalog.json`;
  let fresh: readonly Reciter[];
  try {
    const head = await fetch(url, { method: "HEAD" });
    const etag = head.headers.get("etag")?.replace(/^W\//, "").replaceAll('"', "");
    if (typeof SHIPPED_MD5 === "string" && etag === SHIPPED_MD5) return;
    const response = await fetch(url);
    fresh = parseCatalog(await response.json()).reciters;
  } catch {
    // The copy the app ships keeps working.
    return;
  }
  // As the phones do, only a catalog that changed is taken, since taking one loads the surah again.
  if (JSON.stringify(fresh) === JSON.stringify(reciters)) return;
  reciters = fresh;
  player!.send({ type: "refreshed" });
  changed();
}

const storedFavourites = browser ? stored(FAVOURITES) : null;
let favourites: readonly string[] = Array.isArray(storedFavourites) ? storedFavourites : [];

const firstState = launch(null, recordingsOf(source)).state;
const send = (event: Event) => player?.send(event);

export const usePlayer: Player["usePlayer"] = () => {
  const state = useSyncExternalStore(
    subscribe,
    () => player?.state ?? firstState,
    () => firstState,
  );
  return { state, send };
};

const serverPosition: Position = { ms: 0, duration: 0 };
export const usePosition: Player["usePosition"] = () =>
  useSyncExternalStore(
    subscribe,
    () => position,
    () => serverPosition,
  );

// The server snapshots are what pages are rendered with ahead of time, whatever this browser has since.
export const useReciters: Player["useReciters"] = () =>
  useSyncExternalStore(
    subscribe,
    () => reciters,
    () => shipped,
  );

const noFavourites: readonly string[] = [];
export const useFavourites: Player["useFavourites"] = () => {
  const list = useSyncExternalStore(
    subscribe,
    () => favourites,
    () => noFavourites,
  );
  return {
    favourites: list,
    toggle(id) {
      favourites = favourites.includes(id) ? favourites.filter((f) => f !== id) : [...favourites, id];
      store(FAVOURITES, favourites);
      changed();
    },
  };
};

export const useConnection: Player["useConnection"] = () => "wifi";

const none: ReadonlySet<number> = new Set();
export const useOnPhone: Player["useOnPhone"] = () => none;

export const useDownloads: Player["useDownloads"] = () => null;

export const useLangChoice: Player["useLangChoice"] = () => null;
