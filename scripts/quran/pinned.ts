import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { retry } from "../catalog/download.ts";
import { CACHE } from "../catalog/paths.ts";

/** A file fixed by its address and its checksum, so every run reads the same bytes. */
export type Pinned = { url: string; sha256: string };

/** The file's text, downloaded once into ~/.cache/bisawt/quran/ and kept by its
 *  checksum, so pinning another file fetches it. Bytes that aren't the pinned
 *  ones are turned away. */
export async function pinnedText(pin: Pinned): Promise<string> {
  const file = join(CACHE, "quran", `${pin.sha256.slice(0, 12)}.${basename(pin.url)}`);
  const kept = existsSync(file);
  const bytes = kept
    ? readFileSync(file)
    : await retry(pin.url, async () => {
        const response = await fetch(pin.url, { signal: AbortSignal.timeout(5 * 60_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return Buffer.from(await response.arrayBuffer());
      });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== pin.sha256) throw new Error(`${kept ? file : pin.url}: sha256 ${sha256}, pinned ${pin.sha256}`);
  if (!kept) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  return bytes.toString("utf8");
}
