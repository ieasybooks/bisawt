// Uploads the catalog to bisawt-audio.ieasybooks.com, the bisawt-audio bucket
// (ieasybooks/infrastructure, README.md, Bisawt hosting): each file it names,
// under its key, from ~/.cache/bisawt/files (scripts/catalog/files.ts), then
// catalog.json itself, which the apps fetch, once every file it names is there.
// Each file is checked against the catalog's sha256 before it goes, and the
// bucket's copy against the file's MD5 after, so the bucket holds exactly the
// bytes the catalog names. A copy already there that matches is left alone, and
// a file deleted here once its copy was checked needs only to be there still.
//
// Run it with the bucket's upload keys from the vault, from an
// ieasybooks/infrastructure checkout next to this one:
//
//   mise run vault:run BISAWT_AUDIO_ACCESS_KEY_ID BISAWT_AUDIO_SECRET_ACCESS_KEY -- \
//     bun run --cwd ../bisawt audio:upload [reciter…]
//
// Naming reciters uploads only their files and leaves the bucket's catalog as it is.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FILES } from "./catalog/files.ts";
import { REPO } from "./catalog/paths.ts";

export type Bucket = {
  /** The size and MD5 of the object under `key`, or null if there is none. */
  stat(key: string): Promise<{ size: number; md5: string } | null>;
  put(key: string, bytes: Uint8Array, headers: { contentType: string; cacheControl: string }): Promise<void>;
};

type Named = { file: string; bytes: number; sha256: string };
type Catalog = { reciters: { id: string; surahs: Named[] }[] };

// A key names its bytes, so a file never changes under it.
const FILE_HEADERS = { contentType: "audio/mpeg", cacheControl: "public, max-age=31536000, immutable" };
// The apps fetch the catalog as they open and keep what they got.
const CATALOG_HEADERS = { contentType: "application/json", cacheControl: "public, max-age=300" };

const digest = (algorithm: string, bytes: Uint8Array) => createHash(algorithm).update(bytes).digest("hex");

async function putChecked(bucket: Bucket, key: string, bytes: Uint8Array, headers: typeof FILE_HEADERS): Promise<"uploaded" | "present"> {
  const md5 = digest("md5", bytes);
  const matches = (copy: { size: number; md5: string } | null) => copy?.size === bytes.length && copy.md5 === md5;
  if (matches(await bucket.stat(key))) return "present";
  await bucket.put(key, bytes, headers);
  if (!matches(await bucket.stat(key))) throw new Error(`${key}: the bucket's copy doesn't match the file after uploading it`);
  return "uploaded";
}

export type Progress = (line: string) => void;

/** Uploads the files of `only` (every reciter when empty), `jobs` at a time, then the catalog when every reciter was asked for. */
export async function uploadCatalog(
  catalog: Catalog,
  catalogBytes: Uint8Array,
  bucket: Bucket,
  read: (key: string) => Promise<Uint8Array | null>,
  { only = [] as string[], jobs = 6, log = (() => {}) as Progress } = {},
): Promise<{ uploaded: number; present: number }> {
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
          // Uploaded, checked and deleted here before: its size in the bucket is enough to know it is still there.
          if ((await bucket.stat(file.file))?.size !== file.bytes) throw new Error(`${file.file}: neither here nor in the bucket`);
          counts.present++;
          continue;
        }
        if (bytes.length !== file.bytes || digest("sha256", bytes) !== file.sha256) {
          throw new Error(`${file.file}: the local file isn't the one the catalog names`);
        }
        counts[await putChecked(bucket, file.file, bytes, FILE_HEADERS)]++;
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
    async put(key, bytes, { contentType, cacheControl }) {
      for (let attempt = 1; ; attempt++) {
        const response = await fetch(client.presign(key, { method: "PUT", expiresIn: 3600 }), {
          method: "PUT",
          headers: { "Content-Type": contentType, "Cache-Control": cacheControl },
          body: new Uint8Array(bytes),
        }).catch((error: Error) => ({ ok: false, status: error.message }));
        if (response.ok) return;
        if (attempt === 3) throw new Error(`uploading ${key}: ${response.status}`);
        await Bun.sleep(5000 * attempt);
      }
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
  const catalogBytes = await readFile(join(REPO, "packages/catalog/catalog.json"));
  const catalog: Catalog = JSON.parse(catalogBytes.toString("utf8"));
  const read = async (key: string) => {
    const path = join(FILES, key);
    return existsSync(path) ? new Uint8Array(await readFile(path)) : null;
  };
  const only = process.argv.slice(2);
  const totals = await uploadCatalog(catalog, catalogBytes, r2Bucket(id, secret), read, { only, log: (line) => console.log(line) });
  console.log(`${totals.uploaded} files uploaded, ${totals.present} already there`);
}
