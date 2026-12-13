import type { Connection } from "../player/api";

/**
 * How a tap starts a reciter's download, on `connection`: mobile data is spent only when the listener chooses it.
 * On mobile data the row asks, now or on Wi-Fi. Anywhere else the download is for Wi-Fi only: begun on Wi-Fi, or
 * with no connection, it waits for Wi-Fi rather than go on over mobile data (a reciter can be well over a gigabyte).
 */
export const startOn = (connection: Connection): "ask" | "wifi" => (connection === "cellular" ? "ask" : "wifi");
