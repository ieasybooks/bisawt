// The catalog's files, each under its key (`muaiqly/001.82cba81f14ee.mp3`) in
// ~/.cache/bisawt/files: exactly the bytes catalog.json names, which
// scripts/upload-audio.ts sends to the bucket and scripts/dev-audio.ts serves.
// Each is a hard link to the file the build measured (mp3quran's download, a
// better copy, a re-encode), so nothing is stored twice.
import { existsSync, linkSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { CACHE } from "./paths.ts";

export const FILES = join(CACHE, "files");

/** Puts `from` under `key`, unless it is there. */
export function keep(key: string, from: string): void {
  const to = join(FILES, key);
  if (existsSync(to)) return;
  mkdirSync(dirname(to), { recursive: true });
  linkSync(from, to);
}
