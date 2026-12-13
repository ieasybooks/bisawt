import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import bundled from "@bisawt/catalog/catalog.json" with { type: "json" };
import { afterAll, describe, expect, it } from "vitest";
import { keptMd5s, uploadCatalog, type Bucket } from "./upload-audio.ts";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const md5 = (bytes: Uint8Array) => createHash("md5").update(bytes).digest("hex");

/** The files kept here, by key: a few bytes for each of the two reciters' surahs below. */
const local: Record<string, Uint8Array> = {};
/** Reciter `id`, as the apps take him, with the bundled catalog's first reciter's timings and a file kept here for each surah. */
function reciter(id: string) {
  const { surahs, ...who } = bundled.reciters[0]!;
  return {
    ...who,
    id,
    surahs: surahs.map((surah, i) => {
      const file = `${id}/${String(i + 1).padStart(3, "0")}.mp3`;
      local[file] = bytesOf(`${id} ${i + 1}`);
      return { ...surah, file, bytes: local[file].length, sha256: sha256(local[file]) };
    }),
  };
}
const catalog = { reciters: [reciter("a"), reciter("b")] };
const catalogBytes = bytesOf(JSON.stringify(catalog));
const read = async (key: string) => local[key]!;
/** Each of a reciter's files, as the bucket would hold them. */
const filesOf = (id: string) => Object.fromEntries(Object.entries(local).filter(([key]) => key.startsWith(`${id}/`)));
/** The files kept here but a reciter's, deleted since they were uploaded. */
const without = (id: string) => async (key: string) => (key.startsWith(`${id}/`) ? null : local[key]!);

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
    const { bucket, objects, puts } = memoryBucket({ "a/001.mp3": local["a/001.mp3"]! });
    const totals = await uploadCatalog(catalogBytes, bucket, read, { jobs: 2 });
    expect(totals).toEqual({ uploaded: 227, present: 1 });
    expect(puts.at(-1)).toBe("catalog.json");
    expect(puts).not.toContain("a/001.mp3");
    expect(objects["catalog.json"]).toEqual(catalogBytes);
  });

  it("refuses to run with no workers, which would publish the catalog having checked nothing", async () => {
    for (const jobs of [0, -1, 1.5]) {
      const { bucket, puts } = memoryBucket();
      await expect(uploadCatalog(catalogBytes, bucket, read, { jobs })).rejects.toThrow(/jobs must be a whole number from 1/);
      expect(puts).toEqual([]);
    }
  });

  it("checks every file the catalog it publishes names, read from those very bytes", async () => {
    const { bucket, puts } = memoryBucket();
    const looked: string[] = [];
    const stat = bucket.stat;
    bucket.stat = (key) => (looked.push(key), stat(key));
    await uploadCatalog(catalogBytes, bucket, read);
    expect(new Set(looked.filter((key) => key !== "catalog.json"))).toEqual(new Set(Object.keys(local)));
    expect(puts.at(-1)).toBe("catalog.json");
  });

  it("replaces a copy in the bucket that differs from the file", async () => {
    const { bucket, puts } = memoryBucket({ ...filesOf("b"), "b/001.mp3": bytesOf("b 0") });
    await uploadCatalog(catalogBytes, bucket, read, { only: ["b"] });
    expect(puts).toEqual(["b/001.mp3"]);
  });

  it("leaves the catalog alone when only some reciters are uploaded", async () => {
    const { bucket, puts } = memoryBucket();
    await uploadCatalog(catalogBytes, bucket, read, { only: ["a"] });
    expect(puts.sort()).toEqual(Object.keys(filesOf("a")).sort());
  });

  it("refuses a local file that isn't the one the catalog names", async () => {
    const { bucket, puts } = memoryBucket();
    const wrong = async (key: string) => (key === "b/007.mp3" ? bytesOf("other") : local[key]!);
    await expect(uploadCatalog(catalogBytes, bucket, wrong)).rejects.toThrow("isn't the one the catalog names");
    expect(puts).not.toContain("catalog.json");
  });

  it("takes a file deleted here as there while the bucket has it, and stops the catalog when it hasn't", async () => {
    const kept = memoryBucket(filesOf("b"));
    expect(await uploadCatalog(catalogBytes, kept.bucket, without("b"))).toEqual({ uploaded: 114, present: 114 });
    expect(kept.puts.at(-1)).toBe("catalog.json");
    const lost = memoryBucket(filesOf("b"));
    delete lost.objects["b/114.mp3"];
    await expect(uploadCatalog(catalogBytes, lost.bucket, without("b"))).rejects.toThrow("neither here nor in the bucket");
    expect(lost.puts).not.toContain("catalog.json");
  });

  it("stops the catalog where the bucket holds other bytes, of the same size, under the key of a file deleted here", async () => {
    const { bucket, puts } = memoryBucket({ ...filesOf("b"), "b/001.mp3": bytesOf("b 0") });
    await expect(uploadCatalog(catalogBytes, bucket, without("b"))).rejects.toThrow("the bucket's copy isn't the file the catalog names");
    expect(puts).not.toContain("catalog.json");
  });

  it("reads back a copy of a file deleted here until it has seen the file's MD5, and then trusts the bucket's", async () => {
    const known = new Map<string, string>();
    // Uploaded from here: its MD5 is kept as it goes.
    const first = memoryBucket();
    await uploadCatalog(catalogBytes, first.bucket, read, { known });
    expect(known.get(sha256(local["b/001.mp3"]!))).toBe(md5(local["b/001.mp3"]!));
    // Deleted here since, and still in the bucket: its MD5 there vouches for it.
    await uploadCatalog(catalogBytes, first.bucket, without("b"), { known });
    expect(first.reads).toEqual([]);
    // In a bucket this never saw it go to, it is read back once, then known.
    const other = memoryBucket(filesOf("b"));
    const fresh = new Map<string, string>();
    await uploadCatalog(catalogBytes, other.bucket, without("b"), { known: fresh });
    await uploadCatalog(catalogBytes, other.bucket, without("b"), { known: fresh });
    expect(other.reads.sort()).toEqual(Object.keys(filesOf("b")).sort());
  });

  it("refuses a catalog the apps would refuse, with no reciter to play, and sends nothing", async () => {
    for (const refused of [{ reciters: [] }, { reciters: [{ ...reciter("c"), surahs: [] }] }]) {
      const { bucket, puts } = memoryBucket();
      await expect(uploadCatalog(bytesOf(JSON.stringify(refused)), bucket, read)).rejects.toThrow(
        "catalog.json: no reciter in the catalog can play",
      );
      expect(puts).toEqual([]);
    }
  });

  it("refuses a catalog the apps would leave a reciter out of, naming him", async () => {
    const broken = { reciters: [catalog.reciters[0]!, { ...catalog.reciters[1]!, surahs: catalog.reciters[1]!.surahs.slice(1) }] };
    const { bucket, puts } = memoryBucket();
    await expect(uploadCatalog(bytesOf(JSON.stringify(broken)), bucket, read)).rejects.toThrow("catalog.json: the apps would leave out b");
    expect(puts).toEqual([]);
  });

  it("fails when the bucket's copy doesn't match after uploading", async () => {
    const { bucket } = memoryBucket({}, true);
    await expect(uploadCatalog(catalogBytes, bucket, read, { only: ["a"] })).rejects.toThrow("doesn't match");
  });

  it("refuses a reciter the catalog doesn't have", async () => {
    await expect(uploadCatalog(catalogBytes, memoryBucket().bucket, read, { only: ["c"] })).rejects.toThrow("not in the catalog: c");
  });
});

describe("keptMd5s", () => {
  const home = mkdtempSync(join(tmpdir(), "md5s-"));
  afterAll(() => rmSync(home, { recursive: true }));

  it("keeps the MD5s it is given where no folder was, as on a machine that never built the catalog, and reads them back", async () => {
    // A reciter's files deleted here, whose copies in the bucket are read back once.
    const kept = join(home, ".cache", "bisawt", "md5s.txt");
    const { bucket } = memoryBucket(filesOf("b"));
    expect(await uploadCatalog(catalogBytes, bucket, without("b"), { known: keptMd5s(kept) })).toEqual({
      uploaded: 114,
      present: 114,
    });
    expect(readFileSync(kept, "utf8").split("\n")).toContain(`${sha256(local["b/001.mp3"]!)} ${md5(local["b/001.mp3"]!)}`);
    expect(keptMd5s(kept).get(sha256(local["a/001.mp3"]!))).toBe(md5(local["a/001.mp3"]!));
  });
});
