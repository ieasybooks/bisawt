// The interface's words in Arabic and English. The ayat and surah names come
// from @bisawt/quran and @bisawt/catalog; reciters' names from the catalog.
// The words the phones' players show themselves, in the car and on the lock
// screen, are theirs (modules/bisawt-player/words.json), and the screens show
// them too. An Arabic string marks the case the word before a name puts it in:
// {reciter:gen} after «بصوت» or «تنزيل», {reciter:acc} after a verb.
import player from "../modules/bisawt-player/words.json";

export const LANGS = ["ar", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);
/** Which way a language's text runs, for the page's dir. */
export const dirOf = (lang: Lang) => (lang === "ar" ? "rtl" : "ltr");
/** Each language's name in itself, as the ⋯ sheet offers it. */
export const LANG_NAMES: Record<Lang, string> = { ar: "العربية", en: "English" };

const ar = {
  ...player.ar,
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
  shareWhat: "{surah} · من الآية {n} · بصوت {reciter:gen}",
  shareSurah: "{surah} · بصوت {reciter:gen}",
  linkCopied: "نُسخ الرابط",
  theme: "المظهر",
  sky: "السماء",
  dark: "داكن",
  light: "فاتح",
  language: "اللغة",
  pickerCarryOn: "تستمر سورة {surah} من الآية {n} بصوت من تختاره",
  pickerStart: "تبدأ سورة {surah} بصوت من تختاره",
  favourite: "أضف إلى المفضّلة",
  unfavourite: "أزل من المفضّلة",
  onPhone: "على جهازك",
  otherReciters: "بقية القرّاء",
  gigabytes: "{n} غ.ب",
  downloadedOf: "{p}٪ من {size}",
  waitingWifi: "ينتظر الواي فاي",
  removing: "يُحذف…",
  remove: "حذف",
  download: "نزّل {reciter:acc}",
  stopDownload: "أوقف تنزيل {reciter:gen}",
  removeDownload: "احذف تنزيل {reciter:gen}",
  onCellular: "أنت على بيانات الجوال، وحجم التنزيل {size}",
  downloadNow: "نزّل الآن",
  waitForWifi: "انتظر الواي فاي",
  cacheNote: "يحفظ جهازك ما سمعته حديثًا، إلى ٢ غ.ب، ويحذف الأقدم أولًا. أما التنزيلات فتبقى حتى تحذفها.",
  searchHint: "سورة أو قارئ",
  carriesOn: "يكمل سورة {surah} من الآية {n}",
  startsSurah: "يبدأ سورة {surah}",
  noResults: "لا سورة ولا قارئ بهذا الاسم",
  version: "الإصدار {v}",
  updated: "آخر تحديث: {date}",
  tagline: "استمع إلى القرآن الكريم",
  siteDescription: "اختر القارئ والسورة، وتابع الآيات وهي تُتلى، مجانًا بلا إعلانات ولا تسجيل.",
  surahDescription: "استمع إلى سورة {surah} {style} بصوت {reciter:gen}، وتابع آياتها وهي تُتلى.",
  ayahDescription: "استمع إلى سورة {surah} من الآية {n} {style} بصوت {reciter:gen}، وتابع آياتها وهي تُتلى.",
  recitedMurattal: "مرتّلةً",
  recitedMujawwad: "مجوّدةً",
  notFound: "لم نجد هذه الصفحة",
  notFoundNote: "لعلّ في العنوان خطأً.",
  toListen: "عد إلى الاستماع",
  reciting: "تُتلى الآن",
  paused: "متوقّفة مؤقتًا",
  playsSurah: "تشغيل هذه السورة",
  opensAyat: "فتح آيات هذه السورة",
  favourited: "أُضيف إلى المفضّلة",
  unfavourited: "أُزيل من المفضّلة",
  confirmRemove: "اضغط مرة أخرى لحذف تنزيل {reciter:gen}",
  appBar: "استمع في تطبيق بصوت",
  openApp: "فتح",
  appTitle: "تطبيق بصوت",
  appLead: "تستمر التلاوة في تطبيق بصوت والشاشة مقفلة، وتسمع فيه ما نزّلته دون اتصال.",
  appStoreBadge: "تنزيل تطبيق بصوت من App Store",
  googlePlayBadge: "تنزيل تطبيق بصوت من Google Play",
  appGalleryBadge: "تنزيل تطبيق بصوت من HUAWEI AppGallery",
  appScan: "على حاسوبك؟ امسح الرمز بكاميرا جوالك، فيأخذك إلى متجر تطبيقاته.",
  appQr: "رمز الاستجابة السريعة (QR) لصفحة تطبيق بصوت",
} as const;

type StringKey = keyof typeof ar;

const en: Record<StringKey, string> = {
  ...player.en,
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
  language: "Language",
  pickerCarryOn: "{surah} carries on from ayah {n} in the voice you pick",
  pickerStart: "{surah} starts in the voice you pick",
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
  searchHint: "A surah or a reciter",
  carriesOn: "Carries on {surah} from ayah {n}",
  startsSurah: "Starts {surah}",
  noResults: "No surah or reciter by that name",
  version: "Version {v}",
  updated: "Last updated: {date}",
  tagline: "Listen to the Quran",
  siteDescription: "Pick a reciter and a surah, and follow the ayat as they're recited. Free, with no ads and no sign-up.",
  surahDescription: "Listen to Surah {surah} in {reciter}'s {style} recitation, and follow its ayat as they're recited.",
  ayahDescription: "Listen to Surah {surah} from ayah {n} in {reciter}'s {style} recitation, and follow its ayat as they're recited.",
  recitedMurattal: "murattal",
  recitedMujawwad: "mujawwad",
  notFound: "Page not found",
  notFoundNote: "The address may have a typo in it.",
  toListen: "Back to listening",
  reciting: "playing",
  paused: "paused",
  playsSurah: "Plays this surah",
  opensAyat: "Opens this surah's ayat",
  favourited: "Added to favourites",
  unfavourited: "Removed from favourites",
  confirmRemove: "Tap again to remove {reciter}'s download",
  appBar: "Listen in the Bisawt app",
  openApp: "Open",
  appTitle: "The Bisawt app",
  appLead: "The Bisawt app plays on with the screen locked, and plays what you downloaded without a connection.",
  appStoreBadge: "Download Bisawt on the App Store",
  googlePlayBadge: "Get Bisawt on Google Play",
  appGalleryBadge: "Get Bisawt from HUAWEI AppGallery",
  appScan: "On a computer? Scan the code with your phone's camera to go to its app store.",
  appQr: "QR code for the Bisawt app page",
};

const STRINGS: Record<Lang, Record<StringKey, string>> = { ar, en };

/** Arabic-Indic digits in Arabic, with its decimal separator. */
export function digits(value: number | string, lang: Lang): string {
  const text = String(value);
  return lang === "ar" ? text.replace(/\./g, "٫").replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))) : text;
}

export function t(lang: Lang, key: StringKey, vars: Record<string, string | number> = {}): string {
  return STRINGS[lang][key].replace(/\{(\w+)(?::(acc|gen))?\}/g, (_, name: string, governed?: Governed) => {
    const value = vars[name];
    if (value === undefined) return "";
    if (typeof value === "number") return digits(value, lang);
    return governed ? inCase(value, governed) : value;
  });
}

/** The case a word puts the name after it in: accusative after a verb, genitive after a preposition or a noun it completes. */
type Governed = "acc" | "gen";

/**
 * A name in the case the word before it puts it in. Unvowelled, only a name that starts with «أبو», one of the five
 * nouns, shows it: «نزّل أبا بكر الشاطري», «بصوت أبي بكر الشاطري». The name alone, in a row or as the artist, stays
 * «أبو بكر الشاطري».
 */
const inCase = (name: string, governed: Governed) => name.replace(/^أبو /, governed === "acc" ? "أبا " : "أبي ");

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
