// The interface's words in Arabic and English. The ayat and surah names come
// from @bisawt/quran and @bisawt/catalog; reciters' names from the catalog.
export const LANGS = ["ar", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);

const ar = {
  appName: "بصوت",
  murattal: "مرتّل",
  mujawwad: "مجوّد",
  ayahOf: "الآية {n} من {count}",
  basmala: "البسملة",
  timeOf: "{t} من {d}",
  play: "تشغيل",
  pause: "إيقاف مؤقت",
  search: "بحث",
  more: "المزيد",
  chooseReciter: "اختر القارئ",
  back: "رجوع",
  close: "إغلاق",
  surahAyat: "آيات سورة {surah}",
  surahNumber: "السورة {n}",
  ayahLabel: "الآية {n}: {text}",
  sleep: "مؤقت النوم",
  sleepEnd: "آخر السورة",
  sleep15: "ربع ساعة",
  sleep30: "نصف ساعة",
  sleep60: "ساعة",
  sleepIn: "تتوقف التلاوة بعد {t}",
  sleepAtEnd: "تتوقف التلاوة بانتهاء سورة {surah}",
  sleepAyahEnd: "تتوقف التلاوة بانتهاء هذه الآية",
  cancel: "إلغاء",
  downloads: "التنزيلات",
  share: "مشاركة",
  shareWhat: "{surah} · من الآية {n} · بصوت {reciter}",
  shareSurah: "{surah} · بصوت {reciter}",
  linkCopied: "نُسخ الرابط",
  theme: "المظهر",
  sky: "السماء",
  dark: "داكن",
  light: "فاتح",
  about: "عن بصوت",
  pickerCarryOn: "تستمر سورة {surah} من الآية {n} بصوت من تختاره",
  pickerStart: "تبدأ سورة {surah} بصوت من تختاره",
  favourites: "المفضّلة",
  allReciters: "كل القرّاء",
  favourite: "أضف إلى المفضّلة",
  unfavourite: "أزل من المفضّلة",
  onPhone: "على جهازك",
  otherReciters: "بقية القرّاء",
  gigabytes: "{n} غ.ب",
  downloadedOf: "{p}٪ من {size}",
  waitingWifi: "ينتظر الواي فاي",
  removing: "يُحذف…",
  remove: "حذف",
  download: "نزّل {reciter}",
  stopDownload: "أوقف تنزيل {reciter}",
  removeDownload: "احذف تنزيل {reciter}",
  onCellular: "أنت على بيانات الجوال، وحجم التنزيل {size}",
  downloadNow: "نزّل الآن",
  waitForWifi: "انتظر الواي فاي",
  cacheNote: "يحفظ جهازك ما سمعته حديثًا، إلى ٢ غ.ب، ويحذف الأقدم أولًا. أما التنزيلات فتبقى حتى تحذفها.",
  needsConnection: "تحتاج سورة {surah} إلى اتصال بالإنترنت",
  searchHint: "سورة أو قارئ",
  byReciter: "بصوت {reciter}",
  fromAyah: "من الآية {n}",
  carriesOn: "يكمل سورة {surah} من الآية {n}",
  startsSurah: "يبدأ سورة {surah}",
  noResults: "لا سورة ولا قارئ بهذا الاسم",
  support: "التواصل والدعم",
  privacy: "سياسة الخصوصية",
  terms: "شروط الاستخدام",
  version: "الإصدار {v}",
  updated: "آخر تحديث: {date}",
} as const;

export type StringKey = keyof typeof ar;

const en: Record<StringKey, string> = {
  appName: "Bisawt",
  murattal: "Murattal",
  mujawwad: "Mujawwad",
  ayahOf: "Ayah {n} of {count}",
  basmala: "Basmala",
  timeOf: "{t} of {d}",
  play: "Play",
  pause: "Pause",
  search: "Search",
  more: "More",
  chooseReciter: "Choose the reciter",
  back: "Back",
  close: "Close",
  surahAyat: "The ayat of {surah}",
  surahNumber: "Surah {n}",
  ayahLabel: "Ayah {n}: {text}",
  sleep: "Sleep timer",
  sleepEnd: "End of surah",
  sleep15: "15 min",
  sleep30: "30 min",
  sleep60: "1 hour",
  sleepIn: "Stops in {t}",
  sleepAtEnd: "Stops when {surah} ends",
  sleepAyahEnd: "Stops when this ayah ends",
  cancel: "Cancel",
  downloads: "Downloads",
  share: "Share",
  shareWhat: "{surah} · from ayah {n} · {reciter}",
  shareSurah: "{surah} · {reciter}",
  linkCopied: "Link copied",
  theme: "Theme",
  sky: "Sky",
  dark: "Dark",
  light: "Light",
  about: "About Bisawt",
  pickerCarryOn: "{surah} carries on from ayah {n} in the voice you pick",
  pickerStart: "{surah} starts in the voice you pick",
  favourites: "Favourites",
  allReciters: "All reciters",
  favourite: "Add to favourites",
  unfavourite: "Remove from favourites",
  onPhone: "On this phone",
  otherReciters: "Other reciters",
  gigabytes: "{n} GB",
  downloadedOf: "{p}% of {size}",
  waitingWifi: "Waiting for Wi-Fi",
  removing: "Removing…",
  remove: "Remove",
  download: "Download {reciter}",
  stopDownload: "Stop downloading {reciter}",
  removeDownload: "Remove {reciter}'s download",
  onCellular: "You're on mobile data, and this download is {size}",
  downloadNow: "Download now",
  waitForWifi: "Wait for Wi-Fi",
  cacheNote: "Your phone keeps what you played recently, up to 2 GB, dropping the oldest first. Downloads stay until you remove them.",
  needsConnection: "{surah} needs an internet connection",
  searchHint: "A surah or a reciter",
  byReciter: "{reciter}",
  fromAyah: "from ayah {n}",
  carriesOn: "Carries on {surah} from ayah {n}",
  startsSurah: "Starts {surah}",
  noResults: "No surah or reciter by that name",
  support: "Contact & support",
  privacy: "Privacy policy",
  terms: "Terms of use",
  version: "Version {v}",
  updated: "Last updated: {date}",
};

const STRINGS: Record<Lang, Record<StringKey, string>> = { ar, en };

/** Arabic-Indic digits in Arabic, with its decimal separator. */
export function digits(value: number | string, lang: Lang): string {
  const text = String(value);
  return lang === "ar" ? text.replace(/\./g, "٫").replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))) : text;
}

export function t(lang: Lang, key: StringKey, vars: Record<string, string | number> = {}): string {
  return STRINGS[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = vars[name];
    return value === undefined ? "" : typeof value === "number" ? digits(value, lang) : value;
  });
}

/** A time on the ring: 4:05, or 1:02:09 past an hour. */
export function clock(ms: number, lang: Lang): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return digits(h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`, lang);
}

/** A download's size in gigabytes, to one decimal place. */
export function size(bytes: number, lang: Lang): string {
  return t(lang, "gigabytes", { n: digits((bytes / 1e9).toFixed(1).replace(/\.0$/, ""), lang) });
}
