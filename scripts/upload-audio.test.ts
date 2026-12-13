import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { keptMd5s, uploadCatalog, type Bucket } from "./upload-audio.ts";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const md5 = (bytes: Uint8Array) => createHash("md5").update(bytes).digest("hex");

const local: Record<string, Uint8Array> = {
  "a/001.000000000001.mp3": bytesOf("first"),
  "a/002.000000000002.mp3": bytesOf("second"),
  "b/001.000000000003.mp3": bytesOf("third"),
};
const named = (file: string) => ({ file, bytes: local[file]!.length, sha256: sha256(local[file]!) });
const catalog = {
  reciters: [
    { id: "a", surahs: [named("a/001.000000000001.mp3"), named("a/002.000000000002.mp3")] },
    { id: "b", surahs: [named("b/001.000000000003.mp3")] },
  ],
};
const catalogBytes = bytesOf(JSON.stringify(catalog));
const read = async (key: string) => local[key]!;

/** A bucket in memory that can be told to keep a damaged copy of what it is sent. `reads` lists the objects read back. */
function memoryBucket(objects: Record<string, Uint8Array> = {}, damage = false) {
  const puts: string[] = [];
  const reads: string[] = [];
  const bucket: Bucket = {
    async stat(key) {
      const object = objects[key];
      return object ? { size: object.length, md5: md5(object) } : null;
    },
    async digests(key) {
      reads.push(key);
      return { sha256: sha256(objects[key]!), md5: md5(objects[key]!) };
    },
    async put(key, bytes) {
      puts.push(key);
      objects[key] = damage ? bytes.slice(1) : bytes;
    },
  };
  return { bucket, objects, puts, reads };
}

describe("uploadCatalog", () => {
  it("uploads every file, then the catalog, and leaves matching copies alone", async () => {
    const { bucket, objects, puts } = memoryBucket({ "a/001.000000000001.mp3": local["a/001.000000000001.mp3"]! });
    const totals = await uploadCatalog(catalog, catalogBytes, bucket, read, { jobs: 2 });
    expect(totals).toEqual({ uploaded: 2, present: 1 });
    expect(puts.at(-1)).toBe("catalog.json");
    expect(puts).not.toContain("a/001.000000000001.mp3");
    expect(objects["catalog.json"]).toEqual(catalogBytes);
  });

  it("replaces a copy in the bucket that differs from the file", async () => {
    const { bucket, puts } = memoryBucket({ "b/001.000000000003.mp3": bytesOf("thirx") });
    await uploadCatalog(catalog, catalogBytes, bucket, read, { only: ["b"] });
    expect(puts).toEqual(["b/001.000000000003.mp3"]);
  });

  it("leaves the catalog alone when only some reciters are uploaded", async () => {
    const { bucket, puts } = memoryBucket();
    await uploadCatalog(catalog, catalogBytes, bucket, read, { only: ["a"] });
    expect(puts.sort()).toEqual(["a/001.000000000001.mp3", "a/002.000000000002.mp3"]);
  });

  it("refuses a local file that isn't the one the catalog names", async () => {
    const { bucket, puts } = memoryBucket();
    const wrong = async (key: string) => (key.startsWith("b/") ? bytesOf("other") : local[key]!);
    await expect(uploadCatalog(catalog, catalogBytes, bucket, wrong)).rejects.toThrow("isn't the one the catalog names");
    expect(puts).not.toContain("catalog.json");
  });

  it("takes a file deleted here as there while the bucket has it, and stops the catalog when it hasn't", async () => {
    const gone = async (key: string) => (key.startsWith("b/") ? null : local[key]!);
    const kept = memoryBucket({ "b/001.000000000003.mp3": local["b/001.000000000003.mp3"]! });
    expect(await uploadCatalog(catalog, catalogBytes, kept.bucket, gone)).toEqual({ uploaded: 2, present: 1 });
    expect(kept.puts.at(-1)).toBe("catalog.json");
    const lost = memoryBucket();
    await expect(uploadCatalog(catalog, catalogBytes, lost.bucket, gone)).rejects.toThrow("neither here nor in the bucket");
    expect(lost.puts).not.toContain("catalog.json");
  });

  it("stops the catalog where the bucket holds other bytes, of the same size, under the key of a file deleted here", async () => {
    const gone = async (key: string) => (key.startsWith("b/") ? null : local[key]!);
    const { bucket, puts } = memoryBucket({ "b/001.000000000003.mp3": bytesOf("thirx") });
    await expect(uploadCatalog(catalog, catalogBytes, bucket, gone)).rejects.toThrow("the bucket's copy isn't the file the catalog names");
    expect(puts).not.toContain("catalog.json");
  });

  it("reads back a copy of a file deleted here until it has seen the file's MD5, and then trusts the bucket's", async () => {
    const known = new Map<string, string>();
    // Uploaded from here: its MD5 is kept as it goes.
    const first = memoryBucket();
    await uploadCatalog(catalog, catalogBytes, first.bucket, read, { known });
    expect(known.get(sha256(local["b/001.000000000003.mp3"]!))).toBe(md5(local["b/001.000000000003.mp3"]!));
    // Deleted here since, and still in the bucket: its MD5 there vouches for it.
    const gone = async (key: string) => (key.startsWith("b/") ? null : local[key]!);
    await uploadCatalog(catalog, catalogBytes, first.bucket, gone, { known });
    expect(first.reads).toEqual([]);
    // In a bucket this never saw it go to, it is read back once, then known.
    const other = memoryBucket({ "b/001.000000000003.mp3": local["b/001.000000000003.mp3"]! });
    const fresh = new Map<string, string>();
    await uploadCatalog(catalog, catalogBytes, other.bucket, gone, { known: fresh });
    await uploadCatalog(catalog, catalogBytes, other.bucket, gone, { known: fresh });
    expect(other.reads).toEqual(["b/001.000000000003.mp3"]);
  });

  it("refuses a catalog with no reciters, which would leave the apps nothing to play", async () => {
    const { bucket, puts } = memoryBucket();
    const empty = { reciters: [] };
    await expect(uploadCatalog(empty, bytesOf(JSON.stringify(empty)), bucket, read)).rejects.toThrow("the catalog has no reciters");
    expect(puts).toEqual([]);
  });

  it("fails when the bucket's copy doesn't match after uploading", async () => {
    const { bucket } = memoryBucket({}, true);
    await expect(uploadCatalog(catalog, catalogBytes, bucket, read, { only: ["a"] })).rejects.toThrow("doesn't match");
  });

  it("refuses a reciter the catalog doesn't have", async () => {
    await expect(uploadCatalog(catalog, catalogBytes, memoryBucket().bucket, read, { only: ["c"] })).rejects.toThrow(
      "not in the catalog: c",
    );
  });
});

describe("keptMd5s", () => {
  const home = mkdtempSync(join(tmpdir(), "md5s-"));
  afterAll(() => rmSync(home, { recursive: true }));

  it("keeps the MD5s it is given where no folder was, as on a machine that never built the catalog, and reads them back", async () => {
    // A file deleted here, whose copy in the bucket is read back once.
    const kept = join(home, ".cache", "bisawt", "md5s.txt");
    const gone = async (key: string) => (key.startsWith("b/") ? null : local[key]!);
    const { bucket } = memoryBucket({ "b/001.000000000003.mp3": local["b/001.000000000003.mp3"]! });
    expect(await uploadCatalog(catalog, catalogBytes, bucket, gone, { known: keptMd5s(kept) })).toEqual({ uploaded: 2, present: 1 });
    expect(readFileSync(kept, "utf8").split("\n")).toContain(
      `${sha256(local["b/001.000000000003.mp3"]!)} ${md5(local["b/001.000000000003.mp3"]!)}`,
    );
    expect(keptMd5s(kept).get(sha256(local["a/001.000000000001.mp3"]!))).toBe(md5(local["a/001.000000000001.mp3"]!));
  });
});
