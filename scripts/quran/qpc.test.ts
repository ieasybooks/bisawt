import { expect, test } from "vitest";
import { letters, mismatches, type QpcAyah } from "./qpc.ts";

// The same ayat as each text writes them.
const DIGITALKHATT = {
  "2:4": "وَٱلَّذِينَ يُو͏ٔ͏ْمِنُونَ بِمَا͏ٓ ا͏ٔ͏ُنزِلَ إ͏ِلَيْكَ وَمَا͏ٓ ا͏ٔ͏ُنزِلَ مِن قَبْلِكَ وَبِٱلْـٔ͏َاخِرَةِ هُمْ يُوقِنُونَ",
  "2:72": "وَإ͏ِذْ قَتَلْتُمْ نَفْسࣰا فَٱدَّٰرَٰ͏ْٔتُمْ فِيهَاۖ وَٱللَّهُ مُخْرِجࣱ مَّا كُنتُمْ تَكْتُمُونَ",
  "15:7": "لَّوْ مَا تَا͏ٔ͏ْتِينَا بِٱلْمَلَٰٓي͏ٔ͏ِكَةِ إ͏ِن كُنتَ مِنَ ٱلصَّٰدِقِينَ",
};
const QPC = {
  "2:4": "وَٱلَّذِينَ يُؤۡمِنُونَ بِمَآ أُنزِلَ إِلَيۡكَ وَمَآ أُنزِلَ مِن قَبۡلِكَ وَبِٱلۡأٓخِرَةِ هُمۡ يُوقِنُونَ ٤",
  "2:72": "وَإِذۡ قَتَلۡتُمۡ نَفۡسٗا فَٱدَّٰرَٰءۡتُمۡ فِيهَاۖ وَٱللَّهُ مُخۡرِجٞ مَّا كُنتُمۡ تَكۡتُمُونَ ٧٢",
  "15:7": "لَّوۡمَا تَأۡتِينَا بِٱلۡمَلَٰٓئِكَةِ إِن كُنتَ مِنَ ٱلصَّٰدِقِينَ ٧",
};

test("the two texts' ways of writing the same ayah have the same letters", () => {
  for (const key of ["2:4", "2:72", "15:7"] as const) expect(letters(DIGITALKHATT[key])).toBe(letters(QPC[key]));
});

test("a letter more, less or changed is a mismatch", () => {
  const ayah = DIGITALKHATT["2:4"];
  for (const changed of [ayah.replace("قَبْلِكَ", "قَبْلِهِ"), ayah.replace("هُمْ ", ""), `${ayah} ق`])
    expect(letters(changed)).not.toBe(letters(QPC["2:4"]));
});

test("lists the ayat that differ or that only one text has", () => {
  const qpc = (sora: number, aya_no: number, aya_text: string): QpcAyah => ({ sora, aya_no, aya_text });
  const surahs = [{ ayat: [DIGITALKHATT["2:4"], DIGITALKHATT["2:72"]] }, { ayat: [DIGITALKHATT["15:7"]] }];
  expect(mismatches(surahs, [qpc(1, 1, QPC["2:4"]), qpc(1, 2, QPC["2:72"]), qpc(2, 1, QPC["15:7"])])).toEqual([]);
  expect(mismatches(surahs, [qpc(1, 1, QPC["2:72"]), qpc(1, 2, QPC["2:72"]), qpc(2, 1, QPC["15:7"]), qpc(2, 2, QPC["15:7"])])).toEqual([
    "1:1",
    "2:2",
  ]);
  expect(mismatches(surahs, [qpc(1, 1, QPC["2:4"]), qpc(1, 2, QPC["2:72"])])).toEqual(["2:1"]);
});
