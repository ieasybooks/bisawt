import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";

/** Runs `work` up to three times, waiting longer after each failure: mp3quran's
 *  servers drop a request now and then. */
export async function retry<T>(url: string, work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${(error as Error).message}`);
      await new Promise((done) => setTimeout(done, 5000 * attempt));
    }
  }
}

/** Saves `url` to `file` unless it's already there, whole. A download that
 *  breaks off is retried, and never left behind under `file`. */
export async function download(url: string, file: string): Promise<void> {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  const part = `${file}.part`;
  try {
    await retry(url, async () => {
      const response = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const expected = Number(response.headers.get("content-length"));
      await Bun.write(part, response);
      const got = statSync(part).size;
      if (expected && got !== expected) throw new Error(`got ${got} of ${expected} bytes`);
      renameSync(part, file);
    });
  } finally {
    rmSync(part, { force: true });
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
