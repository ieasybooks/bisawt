// The phones' player: our own Swift and Kotlin behind the BisawtPlayer native
// module, which owns playback, places, sleep, the cache, downloads, favourites,
// the language and the catalog, so the lock screen and the car work with no
// JavaScript running. It launches itself from what it kept when it starts, from
// the app, the car or the media service. Events carry nothing: the screens read
// again.
import { SURAHS, parseCatalog, type Reciter } from "@bisawt/catalog";
import { launch, step, type Event, type State } from "@bisawt/player";
import { requireOptionalNativeModule, type EventSubscription } from "expo";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Lang } from "../i18n";
import type { Connection, Download, Player, Position } from "./api";

type Change = "onState" | "onCatalog" | "onFavourites" | "onConnection" | "onOnPhone" | "onDownloads" | "onLang";

/** The module as Swift and Kotlin define it. Objects cross as JSON. */
type NativePlayer = {
  /** A JSON Event. */
  send(event: string): void;
  /** A JSON State. */
  getState(): string;
  getPosition(): Position;
  /** The JSON catalog it plays from: the copy the app ships, or the one refreshed from our storage. */
  getCatalog(): string;
  getFavourites(): string[];
  toggleFavourite(reciter: string): void;
  getConnection(): Connection;
  getOnPhone(reciter: string): number[];
  /** JSON Record<reciter, Download>. */
  getDownloads(): string;
  startDownload(reciter: string, when: "now" | "wifi"): void;
  removeDownload(reciter: string): void;
  getLang(): Lang;
  setLang(lang: Lang): void;
  addListener(change: Change, listener: () => void): EventSubscription;
};

const native = requireOptionalNativeModule<NativePlayer>("BisawtPlayer") ?? silent();

/** A value read from the module again after each `change`, kept between changes so React sees the same object. */
function store<T>(change: Change, read: () => T) {
  let value = read();
  const listeners = new Set<() => void>();
  native.addListener(change, () => {
    value = read();
    listeners.forEach((listener) => listener());
  });
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return () => useSyncExternalStore(subscribe, () => value);
}

const usePlayerState = store("onState", (): State => JSON.parse(native.getState()));
const useCatalog = store("onCatalog", (): readonly Reciter[] => parseCatalog(JSON.parse(native.getCatalog())).reciters);
const useFavouriteList = store("onFavourites", (): readonly string[] => native.getFavourites());
const useConnectionValue = store("onConnection", () => native.getConnection());
const useDownloadStatus = store("onDownloads", (): Readonly<Record<string, Download>> => JSON.parse(native.getDownloads()));
const useLangValue = store("onLang", () => native.getLang());

const send = (event: Event) => native.send(JSON.stringify(event));

export const usePlayer: Player["usePlayer"] = () => ({ state: usePlayerState(), send });

export const usePosition: Player["usePosition"] = () => {
  const state = usePlayerState();
  const [position, setPosition] = useState(native.getPosition);
  // Read again with every state, as a surah changes from the lock screen or the car while paused too.
  useEffect(() => {
    setPosition(native.getPosition());
    if (!state.playing) return;
    const timer = setInterval(() => setPosition(native.getPosition()), 250);
    return () => clearInterval(timer);
  }, [state]);
  return position;
};

export const useReciters: Player["useReciters"] = useCatalog;

export const useFavourites: Player["useFavourites"] = () => ({ favourites: useFavouriteList(), toggle: native.toggleFavourite });

export const useConnection: Player["useConnection"] = useConnectionValue;

// Which of each reciter's surahs are on the phone, asked once and again only after something came onto the
// phone or left it, or the catalog changed: every row of the reciter picker asks as it opens.
const onPhone = new Map<string, ReadonlySet<number>>();
const onPhoneListeners = new Set<() => void>();
for (const change of ["onOnPhone", "onCatalog"] as const)
  native.addListener(change, () => {
    onPhone.clear();
    onPhoneListeners.forEach((listener) => listener());
  });
const subscribeOnPhone = (listener: () => void) => {
  onPhoneListeners.add(listener);
  return () => void onPhoneListeners.delete(listener);
};
function onPhoneOf(reciter: string): ReadonlySet<number> {
  let surahs = onPhone.get(reciter);
  if (!surahs) onPhone.set(reciter, (surahs = new Set(native.getOnPhone(reciter))));
  return surahs;
}

export const useOnPhone: Player["useOnPhone"] = (reciter) => useSyncExternalStore(subscribeOnPhone, () => onPhoneOf(reciter));

export const useDownloads: Player["useDownloads"] = () => ({
  status: useDownloadStatus(),
  start: native.startDownload,
  remove: native.removeDownload,
});

export const useLangChoice: Player["useLangChoice"] = () => ({ lang: useLangValue(), set: native.setLang });

/**
 * In Expo Go, which can't carry our native module: the rules with no sound,
 * so the screens can be worked on there.
 */
function silent(): NativePlayer {
  // Read here rather than imported: a phone's player hands over its own catalog, so the app needn't build this 3 MB
  // object as it opens.
  const bundled: unknown = require("@bisawt/catalog/catalog.json");
  const reciters = parseCatalog(bundled).reciters;
  const audio = (id: string, surah: number) => reciters.find((r) => r.id === id)!.surahs[surah - 1]!;
  const recordings = { reciters: reciters.map((r) => r.id), timing: audio, playable: () => true };
  let state: State = launch(null, recordings).state;
  let favourites: string[] = [];
  let lang: Lang = "ar";
  const listeners = new Map<Change, Set<() => void>>();
  const emit = (change: Change) => listeners.get(change)?.forEach((listener) => listener());
  console.warn("BisawtPlayer isn't built into this app: playing silently");
  return {
    send(event) {
      state = step(state, JSON.parse(event), recordings).state;
      emit("onState");
    },
    getState: () => JSON.stringify(state),
    getPosition: () => ({ ms: 0, duration: audio(state.reciter, state.surah).duration }),
    getCatalog: () => JSON.stringify(bundled),
    getFavourites: () => favourites,
    toggleFavourite(id) {
      favourites = favourites.includes(id) ? favourites.filter((f) => f !== id) : [...favourites, id];
      emit("onFavourites");
    },
    getConnection: () => "wifi",
    getOnPhone: () => SURAHS.map((_, i) => i + 1),
    getDownloads: () => "{}",
    startDownload: () => {},
    removeDownload: () => {},
    getLang: () => lang,
    setLang(next) {
      lang = next;
      emit("onLang");
    },
    addListener(change, listener) {
      const set = listeners.get(change) ?? new Set();
      listeners.set(change, set.add(listener));
      return { remove: () => void set.delete(listener) };
    },
  };
}
