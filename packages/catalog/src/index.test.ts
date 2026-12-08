import { describe, expect, it } from "vitest";
import { ayahAt, hasBasmala, parseCatalog, SURAHS, type SurahAudio } from "./index.ts";

const audio = (ayat: number[], basmala: number | null, duration = 100_000): SurahAudio => ({
  file: "reciter/001.0123456789ab.mp3",
  bytes: 1000,
  sha256: "0".repeat(64),
  duration,
  basmala,
  ayat,
});

function reciter(id: string, change?: (surahs: SurahAudio[]) => void) {
  const surahs = SURAHS.map((s, index) =>
    audio(
      Array.from({ length: s.ayat }, (_, i) => 5000 + i * 1000),
      hasBasmala(index + 1) ? 2000 : null,
      5000 + s.ayat * 1000,
    ),
  );
  change?.(surahs);
  return { id, name: { ar: "قارئ", en: "Reciter" }, style: "murattal", surahs };
}

describe("ayahAt", () => {
  const ikhlas = audio([6000, 9000, 12000, 15000], 1500, 20_000);

  it("is null before the basmala, where an isti'adha may be, and 0 while it's recited", () => {
    expect(ayahAt(ikhlas, 0)).toBeNull();
    expect(ayahAt(ikhlas, 1499)).toBeNull();
    expect(ayahAt(ikhlas, 1500)).toBe(0);
    expect(ayahAt(ikhlas, 5999)).toBe(0);
  });

  it("gives an ayah from its first millisecond to the next one's", () => {
    expect(ayahAt(ikhlas, 6000)).toBe(1);
    expect(ayahAt(ikhlas, 8999)).toBe(1);
    expect(ayahAt(ikhlas, 9000)).toBe(2);
    expect(ayahAt(ikhlas, 15000)).toBe(4);
    expect(ayahAt(ikhlas, 19_999)).toBe(4);
  });

  it("has no basmala to light where there is none, as in At-Tawbah", () => {
    const tawbah = audio([700, 4000], null);
    expect(ayahAt(tawbah, 300)).toBeNull();
    expect(ayahAt(tawbah, 700)).toBe(1);
  });
});

describe("parseCatalog", () => {
  it("reads a catalog whose timings fit the surahs", () => {
    const { reciters } = parseCatalog({ reciters: [reciter("alafasy")] });
    expect(reciters.map((r) => r.id)).toEqual(["alafasy"]);
    expect(reciters[0]!.surahs[1]!.ayat).toHaveLength(286);
  });

  it("leaves out a broken reciter and keeps the rest", () => {
    const missingAyah = reciter("short", (s) => s[1]!.ayat.pop());
    const outOfOrder = reciter("backwards", (s) => s[0]!.ayat.reverse());
    const lateBasmala = reciter("late", (s) => (s[1]!.basmala = 6000));
    const pastTheEnd = reciter("past", (s) => (s[2]!.duration = 1000));
    const tawbahBasmala = reciter("tawbah", (s) => (s[8]!.basmala = 500));
    const { reciters } = parseCatalog({ reciters: [missingAyah, reciter("good"), outOfOrder, lateBasmala, pastTheEnd, tawbahBasmala] });
    expect(reciters.map((r) => r.id)).toEqual(["good"]);
  });

  it("refuses what isn't a catalog", () => {
    expect(() => parseCatalog({ reciter: [] })).toThrow();
    expect(() => parseCatalog("<html>")).toThrow();
  });
});
