// The catalog's files, each under its key (`muaiqly/001.82cba81f14ee.mp3`) in
// ~/.cache/bisawt/files: exactly the bytes catalog.json names, which
// scripts/dev-audio.ts serves and which go to our storage. Each is a hard link
// to the file the build measured (mp3quran's download, a better copy, a
// re-encode), so nothing is stored twice.
import { createHash } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, statSync } from "node:fs";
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

/** Puts `from` under `key` if it holds the bytes the key names, for a reciter kept from an earlier build. Says whether the key has its file. */
export function keepChecked(key: string, from: string, file: { bytes: number; sha256: string }): boolean {
  if (existsSync(join(FILES, key))) return true;
  if (!existsSync(from) || statSync(from).size !== file.bytes) return false;
  if (createHash("sha256").update(readFileSync(from)).digest("hex") !== file.sha256) return false;
  keep(key, from);
  return true;
}
