// What the screens get from the player, the same on every platform. The web
// runs the rules in @bisawt/player on an <audio> element (index.web.ts); the
// phones run them in our own Swift and Kotlin, behind the BisawtPlayer native
// module (index.ts), which also serves the lock screen and the car with no
// JavaScript running.
import type { Reciter } from "@bisawt/catalog";
import type { Event, State } from "@bisawt/player";
import type { Lang } from "../i18n";

/** Where the player is in the surah's file, for the ring. */
export type Position = { ms: number; duration: number };

export type Connection = "offline" | "wifi" | "cellular";

/** A reciter's download, which is kept outside the 2 GB of recently played surahs. */
export type Download =
  | { kind: "none" }
  /** Asked on mobile data to wait for Wi-Fi. */
  | { kind: "waiting" }
  | { kind: "downloading"; bytes: number }
  /** Every surah is on the phone. */
  | { kind: "kept" };

export type Downloads = {
  /** By reciter; a reciter missing here has none. */
  status: Readonly<Record<string, Download>>;
  start(reciter: string, when: "now" | "wifi"): void;
  /** Stops a download, or removes a kept one. */
  remove(reciter: string): void;
};

export type Player = {
  usePlayer(): { state: State; send(event: Event): void };
  /** Updates a few times a second while playing. */
  usePosition(): Position;
  /** The catalog's reciters in the app's order: the copy the app ships, then the one refreshed from our storage. */
  useReciters(): readonly Reciter[];
  useFavourites(): { favourites: readonly string[]; toggle(reciter: string): void };
  /** Always "wifi" on the web, which streams only. */
  useConnection(): Connection;
  /** The surahs of `reciter` that play with no connection: kept as they streamed, downloaded, or the one the player
   *  holds, ready to play, whole or in part. Empty on the web. */
  useOnPhone(reciter: string): ReadonlySet<number>;
  /** Null on the web. */
  useDownloads(): Downloads | null;
  /** The interface's language as the listener chose it, Arabic until they do, kept by the phones' player, as the lock
   *  screen and the car show it too. Null on the web, whose addresses name their language (lang.ts). */
  useLangChoice(): { lang: Lang; set(lang: Lang): void } | null;
};

// Metro takes index.web.ts on the web and index.ts on the phones, but TypeScript reads only index.ts, so this has it
// check that both give every hook.
type Gives<T extends Player> = T;
export type Platforms = [Gives<typeof import("./index")>, Gives<typeof import("./index.web")>];
