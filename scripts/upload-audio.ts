// Uploads the catalog to bisawt-audio.ieasybooks.com, the bisawt-audio bucket
// (ieasybooks/infrastructure, README.md, Bisawt hosting): each file it names,
// under its key, from ~/.cache/bisawt/files (scripts/catalog/files.ts), then
// catalog.json itself, which the apps fetch, once every file it names is there.
// Each file is checked against the catalog's sha256 before it goes, and the
// bucket's copy against the file's MD5 after, so the bucket holds exactly the
// bytes the catalog names. A copy already there that matches is left alone.
// A file deleted here must still be there as the catalog names it: the bucket's
// MD5 of it vouches for it once this has checked those bytes and kept their MD5
// (~/.cache/bisawt/md5s.txt); until then the copy is read back and hashed. The
// catalog is read first as the apps read it (@bisawt/catalog's parseCatalog):
// one they would refuse, or would leave a reciter out of, sends nothing.
//
// Run it with the bucket's upload keys from the vault, from an
// ieasybooks/infrastructure checkout next to this one:
//
//   mise run vault:run BISAWT_AUDIO_ACCESS_KEY_ID BISAWT_AUDIO_SECRET_ACCESS_KEY -- \
//     bun run --cwd ../bisawt audio:upload [reciter…]
//
// Naming reciters uploads only their files and leaves the bucket's catalog as it is.
import { parseCatalog, Reciter, type Catalog } from "@bisawt/catalog";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { retry } from "./catalog/download.ts";
import { FILES } from "./catalog/files.ts";
import { CACHE, CATALOG_FILE } from "./catalog/paths.ts";

export type Bucket = {
  /** The size and MD5 of the object under `key`, or null if there is none. */
  stat(key: string): Promise<{ size: number; md5: string } | null>;
  /** The sha256 and MD5 of the object under `key`, read whole. */
  digests(key: string): Promise<{ sha256: string; md5: string }>;
  put(key: string, bytes: Uint8Array, headers: { contentType: string; cacheControl: string }): Promise<void>;
};

/** The MD5 of each file this has checked, by its sha256: a copy in the bucket with that MD5 is the file. */
export type Known = { get(sha256: string): string | undefined; set(sha256: string, md5: string): void };

// A key names its bytes, so a file never changes under it.
const FILE_HEADERS = { contentType: "audio/mpeg", cacheControl: "public, max-age=31536000, immutable" };
// The apps fetch the catalog as they open and keep what they got.
const CATALOG_HEADERS = { contentType: "application/json", cacheControl: "public, max-age=300" };

const digest = (algorithm: string, bytes: Uint8Array) => createHash(algorithm).update(bytes).digest("hex");

async function putChecked(
  bucket: Bucket,
  key: string,
  bytes: Uint8Array,
  headers: typeof FILE_HEADERS,
  md5 = digest("md5", bytes),
): Promise<"uploaded" | "present"> {
  const matches = (copy: { size: number; md5: string } | null) => copy?.size === bytes.length && copy.md5 === md5;
  if (matches(await bucket.stat(key))) return "present";
  await bucket.put(key, bytes, headers);
  if (!matches(await bucket.stat(key))) throw new Error(`${key}: the bucket's copy doesn't match the file after uploading it`);
  return "uploaded";
}

type Progress = (line: string) => void;

/** The catalog in `catalogBytes` as the apps read it (parseCatalog), the files it names with it; one they would
 *  refuse, or would leave a reciter out of, stops here. */
function appsTake(catalogBytes: Uint8Array): Catalog {
  const json = JSON.parse(new TextDecoder().decode(catalogBytes)) as { reciters: { id?: unknown }[] };
  let catalog: Catalog;
  try {
    catalog = parseCatalog(json);
  } catch (error) {
    throw new Error(`catalog.json: ${(error as Error).message}`);
  }
  if (catalog.reciters.length < json.reciters.length) {
    const left = json.reciters.filter((entry) => !Reciter.safeParse(entry).success).map((entry) => String(entry?.id));
    throw new Error(`catalog.json: the apps would leave out ${left.join(", ")}, whose entries don't pass their checks`);
  }
  return catalog;
}

/** The MD5s kept in `file`, a line per file, "<sha256> <md5>", each added as it is checked, so a run that stops keeps
 *  what it found. On a machine that has never built the catalog, its folder is made with the first. */
export function keptMd5s(file: string): Known {
  const md5s = new Map(
    existsSync(file)
      ? readFileSync(file, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => line.split(" ") as [string, string])
      : [],
  );
  return {
    get: (sha256) => md5s.get(sha256),
    set(sha256, md5) {
      if (md5s.get(sha256) === md5) return;
      md5s.set(sha256, md5);
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${sha256} ${md5}\n`);
    },
  };
}

/** Uploads the files the catalog in `catalogBytes` names, of `only` (every reciter when empty), `jobs` at a time, then
 *  those bytes when every reciter was asked for: the files checked are the ones the published catalog names. `known`
 *  gives the MD5s of files checked before, and takes those of the files checked now. */
export async function uploadCatalog(
  catalogBytes: Uint8Array,
  bucket: Bucket,
  read: (key: string) => Promise<Uint8Array | null>,
  { only = [] as string[], jobs = 6, log = (() => {}) as Progress, known = new Map<string, string>() as Known } = {},
): Promise<{ uploaded: number; present: number }> {
  // No workers would check no file, and the catalog would go up all the same.
  if (!(Number.isInteger(jobs) && jobs >= 1)) throw new Error(`jobs must be a whole number from 1, not ${jobs}`);
  const catalog = appsTake(catalogBytes);
  const unknown = only.filter((id) => !catalog.reciters.some((reciter) => reciter.id === id));
  if (unknown.length) throw new Error(`not in the catalog: ${unknown.join(", ")}`);
  const totals = { uploaded: 0, present: 0 };
  for (const reciter of catalog.reciters.filter((r) => !only.length || only.includes(r.id))) {
    const counts = { uploaded: 0, present: 0 };
    const queue = [...reciter.surahs];
    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const bytes = await read(file.file);
        if (!bytes) {
          // Deleted here: the bucket's copy must be the file. Its size and MD5 say so once this has checked the file's
          // bytes and kept their MD5; until then, only reading it back can.
          const copy = await bucket.stat(file.file);
          if (!copy) throw new Error(`${file.file}: neither here nor in the bucket`);
          if (copy.size !== file.bytes || known.get(file.sha256) !== copy.md5) {
            const back = copy.size === file.bytes ? await bucket.digests(file.file) : null;
            if (back?.sha256 !== file.sha256)
              throw new Error(`${file.file}: the bucket's copy isn't the file the catalog names, and there is none here to upload`);
            known.set(file.sha256, back.md5);
          }
          counts.present++;
          continue;
        }
        if (bytes.length !== file.bytes || digest("sha256", bytes) !== file.sha256) {
          throw new Error(`${file.file}: the local file isn't the one the catalog names`);
        }
        const md5 = digest("md5", bytes);
        counts[await putChecked(bucket, file.file, bytes, FILE_HEADERS, md5)]++;
        known.set(file.sha256, md5);
      }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
    log(`${reciter.id}: ${counts.uploaded} uploaded, ${counts.present} already there`);
    totals.uploaded += counts.uploaded;
    totals.present += counts.present;
  }
  if (!only.length) log(`catalog.json: ${await putChecked(bucket, "catalog.json", catalogBytes, CATALOG_HEADERS)}`);
  return totals;
}

// bisawt-audio through R2's S3 API. Bun's S3 client can't set Cache-Control, so
// each upload is a presigned PUT that sends it, which R2 keeps as the object's
// own header. A single PUT's ETag is the MD5 of its bytes.
function r2Bucket(accessKeyId: string, secretAccessKey: string): Bucket {
  const client = new Bun.S3Client({
    accessKeyId,
    secretAccessKey,
    bucket: "bisawt-audio",
    endpoint: "https://aaed7434338705aa46de5e4e3575e02b.r2.cloudflarestorage.com",
    region: "auto",
  });
  return {
    // Asked for as it is stored: R2 compresses JSON for a client that takes gzip, as Bun's does, and then answers
    // without its length and with a weak ETag.
    async stat(key) {
      const response = await fetch(client.presign(key, { method: "HEAD", expiresIn: 600 }), {
        method: "HEAD",
        headers: { "Accept-Encoding": "identity" },
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`checking ${key}: HTTP ${response.status}`);
      return { size: Number(response.headers.get("content-length")), md5: (response.headers.get("etag") ?? "").replaceAll('"', "") };
    },
    async digests(key) {
      return retry(`reading ${key}`, async () => {
        const response = await fetch(client.presign(key, { method: "GET", expiresIn: 3600 }), {
          headers: { "Accept-Encoding": "identity" },
        });
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        const [sha256, md5] = [createHash("sha256"), createHash("md5")];
        for await (const chunk of response.body) {
          sha256.update(chunk);
          md5.update(chunk);
        }
        return { sha256: sha256.digest("hex"), md5: md5.digest("hex") };
      });
    },
    async put(key, bytes, { contentType, cacheControl }) {
      await retry(`uploading ${key}`, async () => {
        const response = await fetch(client.presign(key, { method: "PUT", expiresIn: 3600 }), {
          method: "PUT",
          headers: { "Content-Type": contentType, "Cache-Control": cacheControl },
          body: new Uint8Array(bytes),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
      });
    },
  };
}

if (import.meta.main) {
  const id = process.env.BISAWT_AUDIO_ACCESS_KEY_ID;
  const secret = process.env.BISAWT_AUDIO_SECRET_ACCESS_KEY;
  if (!id || !secret) {
    console.error(
      "BISAWT_AUDIO_ACCESS_KEY_ID and BISAWT_AUDIO_SECRET_ACCESS_KEY must hold the bucket's upload keys; see the top of this file.",
    );
    process.exit(2);
  }
  const catalogBytes = await readFile(CATALOG_FILE);
  const read = async (key: string) => {
    const path = join(FILES, key);
    return existsSync(path) ? new Uint8Array(await readFile(path)) : null;
  };
  const only = process.argv.slice(2);
  const known = keptMd5s(join(CACHE, "md5s.txt"));
  const totals = await uploadCatalog(catalogBytes, r2Bucket(id, secret), read, { only, known, log: (line) => console.log(line) });
  console.log(`${totals.uploaded} files uploaded, ${totals.present} already there`);
}
