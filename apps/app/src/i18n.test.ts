import { expect, test } from "vitest";
import { t } from "./i18n";

const SHATRI = { ar: "أبو بكر الشاطري", en: "Abu Bakr Al-Shatri" };

test("a name that starts with «أبو» takes the case the word before it puts it in", () => {
  expect(t("ar", "byReciter", { reciter: SHATRI.ar })).toBe("بصوت أبي بكر الشاطري");
  expect(t("ar", "removeDownload", { reciter: SHATRI.ar })).toBe("احذف تنزيل أبي بكر الشاطري");
  expect(t("ar", "shareSurah", { surah: "الكهف", reciter: SHATRI.ar })).toBe("الكهف · بصوت أبي بكر الشاطري");
  expect(t("ar", "download", { reciter: SHATRI.ar })).toBe("نزّل أبا بكر الشاطري");
});

test("other names, and English, stay as they are", () => {
  expect(t("ar", "byReciter", { reciter: "ماهر المعيقلي" })).toBe("بصوت ماهر المعيقلي");
  expect(t("ar", "download", { reciter: "صلاح بو خاطر" })).toBe("نزّل صلاح بو خاطر");
  expect(t("en", "download", { reciter: SHATRI.en })).toBe("Download Abu Bakr Al-Shatri");
});
