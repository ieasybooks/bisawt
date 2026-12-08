import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Saves `url` to `file` unless it's already there, whole. A download that
 *  breaks off is tried again, twice, and never left behind under `file`. */
export async function download(url: string, file: string): Promise<void> {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  const part = `${file}.part`;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const expected = Number(response.headers.get("content-length"));
      await Bun.write(part, response);
      const got = statSync(part).size;
      if (expected && got !== expected) throw new Error(`got ${got} of ${expected} bytes`);
      renameSync(part, file);
      return;
    } catch (error) {
      rmSync(part, { force: true });
      if (attempt === 3) throw new Error(`${url}: ${(error as Error).message}`);
      await wait(5000 * attempt);
    }
  }
}

/** Runs `work` on every item, `n` at a time. */
export async function inParallel<T>(items: T[], n: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await work(items[next++]!);
    }),
  );
}
