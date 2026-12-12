// Draws the store images in apps/app/store/screenshots, laid out as
// @ieasybooks/release's README gives: the app's own screens in each language,
// taken on the iOS Simulator (an iPhone with a 6.9" screen and an iPad 13", for
// the App Store) and the Android emulator (a 1080x1920 phone, for Google Play
// and AppGallery), and the stores' icons and Google Play's feature graphic,
// drawn as scripts/icons.ts draws the app's icon. Run it on a Mac after a change
// to how the app looks, and commit what it writes; the release sends the images
// to the stores.
//
//   bun run store:screenshots [art] [iphone] [ipad] [android]   (all of them when none is named)
//
// The screens come from the Release builds, from where these build them (or
// from IOS_APP and ANDROID_APK):
//
//   cd apps/app && bunx expo prebuild
//   (cd ios && pod install && xcodebuild -workspace bswt.xcworkspace -scheme bswt -configuration Release \
//     -sdk iphonesimulator -derivedDataPath build build)
//   (cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)   # Apple silicon's emulator is arm64
//
// Each run makes its own simulators and emulator and deletes them after, so the
// app starts as on a listener's first launch. It needs Xcode's iOS 27 runtime,
// Android's SDK with the system image below (ANDROID_HOME, or Android Studio's
// on a Mac) and AXe, which taps the Simulator's screens (brew install
// cameroncooke/axe/axe). The phones' screenshots keep at most 256 colours:
// the sky's grain makes full-colour ones twice the size, and the two look the
// same.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { t, type Lang } from "../apps/app/src/i18n.ts";
import { placeOf, skyAt, SKIES, type Sky } from "../apps/app/src/theme/sky.ts";
import zones from "../apps/app/src/theme/zones.json";
import { NIGHT, picture } from "./icons.ts";

const ROOT = join(import.meta.dirname, "..");
const APP = join(ROOT, "apps/app");
const OUT = join(APP, "store/screenshots");
const LANGS: Lang[] = ["ar", "en"];
const BUNDLE = "com.bisawt.app";

/** The reciter and surah every scene shows: the launch's first reciter, and the mocks' surah at Ayat al-Kursi. */
const RECITER = "muaiqly";
const SURAH = "al-baqarah";
const AYAH = 255;
/** Starred in the reciter picker: they sit next to him in both languages' order, so the stars show. */
const FAVOURITES = ["muaiqly", "minshawi", "alafasy"];

// ---------------------------------------------------------------------------
// The sky

const MINUTE = 60_000;

/** A time zone's offset from UTC at `at`, in minutes. */
function offsetOf(zone: string, at: number): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")!.value;
  const [, sign, hours, minutes] = /^GMT(?:([+-])(\d\d):(\d\d))?$/.exec(name) ?? [];
  return sign ? (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) : 0;
}

/**
 * A time zone whose sky is `sky` now and for the next half hour: the Sky theme holds the afternoon's sky
 * from Asr until shortly before Maghrib, and the night's from Isha to Fajr, so a phone set to that zone
 * shows the same sky whenever the script runs. The phones work out the sky from their time zone alone.
 */
function zoneUnder(sky: Sky, now = Date.now()): string {
  const holds = (zone: string) => {
    for (let at = now - 5 * MINUTE; at <= now + 30 * MINUTE; at += 5 * MINUTE) {
      const offset = offsetOf(zone, at);
      if (skyAt(at, offset, placeOf(zone, offset)) !== sky) return false;
    }
    return true;
  };
  const zone = Object.keys(zones).sort().find(holds);
  if (!zone) throw new Error("no time zone has that sky now");
  return zone;
}

// ---------------------------------------------------------------------------
// The scenes

/** A phone the scenes are shown on: an iPhone, an iPad, or an Android phone. */
type Phone = {
  /** Whether it shows the dial and the ayat side by side. */
  wide: boolean;
  /** Starts the app afresh in `lang`, with its clock in a time zone under `sky`. */
  launch(lang: Lang, sky: Sky): Promise<void>;
  /** Opens one of the app's addresses, as a link to it does. */
  open(path: string): Promise<void>;
  /** Taps what a screen reader calls `label`, once it shows. */
  tap(label: string | RegExp): Promise<void>;
  /** Scrolls the list in the middle of the screen back to its top. */
  top(): Promise<void>;
  /** The screen as PNG bytes. */
  shot(): Promise<Buffer>;
};

/** The words of the app's own buttons, which the scenes tap. */
const words = (lang: Lang) => ({
  back: t(lang, "back"),
  more: t(lang, "more"),
  downloads: t(lang, "downloads"),
  reciter: new RegExp(`^${t(lang, "chooseReciter")}: `),
  star: (reciter: string) => new RegExp(`^${t(lang, "favourite")}: ${reciter}$`),
});

/** Flicks that bring a list of the 55 reciters back to its top from anywhere in it. */
const SWIPES = 6;

/** Long enough for the glides and fades the screens open with to end. */
const SETTLE = 2500;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const surahPath = (lang: Lang) => `/${lang}/${RECITER}/${SURAH}/${AYAH}`;

type Scene = { name: string; sky: Sky; show(phone: Phone, lang: Lang): Promise<void> };

/** The scenes, in the order the stores show them: the first two or three are what a store's search shows. */
const SCENES: Scene[] = [
  {
    // The ayat at Ayat al-Kursi, lit, under the afternoon sky, as a link to it opens them: paused, so every run
    // shows the same, and the Mac stays silent. A wide screen shows the dial beside them.
    name: "01-ayat",
    sky: SKIES.asr,
    async show(phone, lang) {
      await phone.open(surahPath(lang));
    },
  },
  {
    // The dial at night, Al-Baqarah lit and paused where the listener left off.
    name: "02-dial",
    sky: SKIES.isha,
    async show(phone, lang) {
      await phone.open(surahPath(lang));
      if (!phone.wide) await phone.tap(words(lang).back);
    },
  },
  {
    // The reciters, favourites first.
    name: "03-reciters",
    sky: SKIES.asr,
    async show(phone, lang) {
      await phone.open(surahPath(lang));
      if (!phone.wide) await phone.tap(words(lang).back);
      await phone.tap(words(lang).reciter);
      // It opens at the reciter reciting; at its top it starts with the favourites.
      await phone.top();
    },
  },
  {
    // Downloads, which keep a whole reciter on the phone.
    name: "04-downloads",
    sky: SKIES.asr,
    async show(phone, lang) {
      await phone.open(surahPath(lang));
      if (!phone.wide) await phone.tap(words(lang).back);
      await phone.tap(words(lang).more);
      await phone.tap(words(lang).downloads);
    },
  },
  {
    // The ⋯ sheet: the sleep timer, the theme and the language.
    name: "05-more",
    sky: SKIES.asr,
    async show(phone, lang) {
      await phone.open(surahPath(lang));
      if (!phone.wide) await phone.tap(words(lang).back);
      await phone.tap(words(lang).more);
    },
  },
];

/**
 * A phone's screenshot in at most 256 colours, which keeps it as small as the sky's grain lets it be and looks
 * the same, as the 24-bit PNG without alpha the stores ask for.
 */
async function flatten(png: Buffer): Promise<Buffer> {
  const few = await sharp(png).removeAlpha().png({ palette: true, quality: 100, dither: 1, effort: 10 }).toBuffer();
  // From its pixels, as sharp writes a palette's image with a palette again.
  const { data, info } = await sharp(few).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

/** Takes every scene in both languages into `folders`, emptied first, a sky at a time. */
async function shoot(phone: Phone, folders: (lang: Lang, scene: number) => string[]) {
  for (const lang of LANGS) for (const folder of folders(lang, 0)) rmSync(join(OUT, folder), { recursive: true, force: true });
  for (const sky of new Set(SCENES.map((scene) => scene.sky))) {
    for (const lang of LANGS) {
      for (const [i, scene] of SCENES.entries()) {
        if (scene.sky !== sky) continue;
        await phone.launch(lang, sky);
        await scene.show(phone, lang);
        await wait(SETTLE);
        const png = await flatten(await phone.shot());
        for (const folder of folders(lang, i)) write(`${folder}/${scene.name}.png`, png);
        console.log(`  ${lang} ${scene.name}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Running things

function run(command: string, args: string[], options: { env?: Record<string, string>; input?: string } = {}): string {
  return execFileSync(command, args, {
    encoding: "utf8",
    env: { ...process.env, ...options.env },
    input: options.input,
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * Asks `find` again until it answers, for up to `seconds`; a tool that fails meanwhile is asked again too, as
 * AXe's first look at a simulator just booted times out.
 */
async function until<T>(what: string, find: () => T | undefined | null | false, seconds = 30): Promise<T> {
  for (const end = Date.now() + seconds * 1000; ; await wait(500)) {
    let failed: unknown;
    try {
      const found = find();
      if (found) return found;
    } catch (error) {
      failed = error;
    }
    if (Date.now() > end) throw new Error(`${what}: not there after ${seconds} s`, { cause: failed });
  }
}

const matches = (label: string | RegExp, text: string) => (typeof label === "string" ? text === label : label.test(text));

// ---------------------------------------------------------------------------
// The iOS Simulator

const RUNTIME = "com.apple.CoreSimulator.SimRuntime.iOS-27-0";
const IOS_APP = process.env.IOS_APP ?? join(APP, "ios/build/Build/Products/Release-iphonesimulator/bswt.app");

/**
 * The status bar's time, Apple's 9:41 on 9 January 2007, in the Mac's time zone, as the Simulator's status bar
 * shows it and in the one form of ISO date it takes. An iPad shows the date too, which would otherwise be the
 * day of the run.
 */
const NINE_FORTY_ONE = new Date(2007, 0, 9, 9, 41).toISOString();

type Element = { AXLabel?: string | null; frame?: { x: number; y: number; width: number; height: number }; children?: Element[] };

function* elements(nodes: Element[]): Generator<Element> {
  for (const node of nodes) {
    yield node;
    yield* elements(node.children ?? []);
  }
}

/** A simulator of `type`, made for this run and deleted after. */
async function simulator(type: string, take: (phone: Phone) => Promise<void>, wide: boolean) {
  const udid = run("xcrun", ["simctl", "create", `Bisawt shots ${type}`, `com.apple.CoreSimulator.SimDeviceType.${type}`, RUNTIME]).trim();
  const simctl = (...args: string[]) => run("xcrun", ["simctl", ...args]);
  const axe = (...args: string[]) => run("axe", [...args, "--udid", udid]);
  try {
    simctl("boot", udid);
    simctl("bootstatus", udid, "-b");
    simctl("install", udid, IOS_APP);
    // The status bar of Apple's own screenshots.
    simctl("status_bar", udid, "override", "--time", NINE_FORTY_ONE, "--dataNetwork", "wifi", "--wifiMode", "active", "--wifiBars", "3");
    simctl("status_bar", udid, "override", "--cellularMode", "active", "--cellularBars", "4", "--operatorName", "");
    simctl("status_bar", udid, "override", "--batteryState", "discharging", "--batteryLevel", "100");
    // AXe's first look at a simulator just booted times out while it sets itself up.
    await until("AXe", () => axe("describe-ui"), 300);
    const defaults = (...args: string[]) => simctl("spawn", udid, "defaults", "write", BUNDLE, ...args);
    defaults("bisawt.favourites", "-array", ...FAVOURITES);
    /** Where what a screen reader calls `label` is, once it shows within `seconds`. */
    const find = (label: string | RegExp, seconds?: number) =>
      until(
        `${label}`,
        () => {
          const tree = JSON.parse(axe("describe-ui")) as Element[];
          return [...elements(tree)].find((e) => e.AXLabel && matches(label, e.AXLabel))?.frame;
        },
        seconds,
      );
    const tap = async (label: string | RegExp, seconds?: number) => {
      const { x, y, width, height } = await find(label, seconds);
      axe("tap", "-x", String(Math.round(x + width / 2)), "-y", String(Math.round(y + height / 2)));
      await wait(SETTLE);
    };
    await take({
      wide,
      async launch(lang, sky) {
        try {
          simctl("terminate", udid, BUNDLE);
        } catch {}
        // The player keeps the language the listener chose in the ⋯ sheet (modules/bisawt-player/ios/Language.swift).
        defaults("bisawt.lang", "-string", lang);
        run("xcrun", ["simctl", "launch", udid, BUNDLE], { env: { SIMCTL_CHILD_TZ: zoneUnder(sky) } });
        await wait(SETTLE);
      },
      async open(path) {
        simctl("openurl", udid, `bisawt://${path}`);
        // iOS asks, in the Simulator's own language, before the first link opens the app.
        await tap("Open", 5).catch(() => {});
      },
      tap,
      async top() {
        const { width, height } = (JSON.parse(axe("describe-ui")) as Element[])[0]!.frame!;
        const x = String(Math.round(width / 2));
        for (let i = 0; i < SWIPES; i++)
          axe(
            "swipe",
            "--start-x",
            x,
            "--start-y",
            String(Math.round(height * 0.4)),
            "--end-x",
            x,
            "--end-y",
            String(Math.round(height * 0.9)),
            "--duration",
            "0.15",
          );
        await wait(SETTLE);
      },
      async shot() {
        const file = join(tmpdir(), `bisawt-shot-${udid}.png`);
        simctl("io", udid, "screenshot", "--type=png", file);
        const png = readFileSync(file);
        rmSync(file);
        return png;
      },
    });
  } finally {
    try {
      simctl("shutdown", udid);
    } catch {}
    simctl("delete", udid);
  }
}

// ---------------------------------------------------------------------------
// The Android emulator

const SDK = process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk");
const IMAGE = "system-images;android-36.1;google_apis_playstore;arm64-v8a";
const AVD = "bisawt-shots";
const PORT = 5598;
const SERIAL = `emulator-${PORT}`;
const ANDROID_APK = process.env.ANDROID_APK ?? join(APP, "android/app/build/outputs/apk/release/app-release.apk");

const adb = (...args: string[]) => run(join(SDK, "platform-tools/adb"), ["-s", SERIAL, ...args]);
const shell = (...args: string[]) => adb("shell", ...args);

/** What the screen shows, as uiautomator lists it: each view's words and where it is. */
function views(): { label: string; x: number; y: number }[] {
  shell("uiautomator", "dump", "/sdcard/views.xml");
  const xml = shell("cat", "/sdcard/views.xml");
  return [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map(
    ([, text, desc, x1, y1, x2, y2]) => ({
      label: unescape(desc || text!),
      x: (Number(x1) + Number(x2)) / 2,
      y: (Number(y1) + Number(y2)) / 2,
    }),
  );
}
const unescape = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** A 1080x1920 phone, made for this run and deleted after. */
async function emulator(take: (phone: Phone) => Promise<void>) {
  const avdmanager = join(SDK, "cmdline-tools/latest/bin/avdmanager");
  run(avdmanager, ["create", "avd", "--force", "--name", AVD, "--package", IMAGE, "--device", "pixel_2"], { input: "no\n" });
  const config = join(homedir(), `.android/avd/${AVD}.avd/config.ini`);
  writeFileSync(config, readFileSync(config, "utf8") + "hw.keyboard=yes\nhw.ramSize=3072\n");
  const emulator = spawn(
    join(SDK, "emulator/emulator"),
    ["-avd", AVD, "-port", String(PORT), "-no-window", "-no-audio", "-no-boot-anim", "-no-snapshot"],
    {
      stdio: "ignore",
    },
  );
  const screen = () => /(\d+)x(\d+)/.exec(shell("wm", "size"))!.slice(1).map(Number) as [number, number];
  /** Taps `label` in the list in the middle of the screen, scrolling down it until it shows. */
  const tapInList = async (label: RegExp) => {
    const [width, height] = screen();
    const x = String(Math.round(width / 2));
    for (let i = 0; i < 10; i++) {
      const view = views().find((v) => matches(label, v.label));
      if (view) {
        shell("input", "tap", String(Math.round(view.x)), String(Math.round(view.y)));
        return wait(SETTLE);
      }
      shell("input", "swipe", x, String(Math.round(height * 0.7)), x, String(Math.round(height * 0.5)), "400");
      await wait(1000);
    }
    throw new Error(`${label}: not in the list`);
  };
  let set: Lang | undefined;
  try {
    await until("the emulator", () => shell("getprop", "sys.boot_completed").trim() === "1", 600);
    adb("install", "-r", ANDROID_APK);
    await take({
      wide: false,
      async launch(lang, sky) {
        shell("am", "force-stop", BUNDLE);
        // The phone's time zone, as the system's settings set it (IAlarmManager's setTimeZone), which the shell may.
        shell("service", "call", "alarm", "3", "s16", zoneUnder(sky));
        if (set === lang) {
          shell("monkey", "-p", BUNDLE, "1");
          return wait(2 * SETTLE);
        }
        // A first launch, in which the listener chooses the language in the ⋯ sheet and stars the favourites.
        shell("pm", "clear", BUNDLE);
        shell("monkey", "-p", BUNDLE, "1");
        await wait(2 * SETTLE);
        if (lang === "en") {
          await this.tap(t("ar", "more"));
          await this.tap("English");
          shell("input", "keyevent", "KEYCODE_BACK");
          await wait(SETTLE);
        }
        await this.tap(words(lang).reciter);
        // Each star adds a row to the favourites above the list, which pushes the next one down.
        for (const id of FAVOURITES) await tapInList(words(lang).star(nameOf(id, lang)));
        shell("input", "keyevent", "KEYCODE_BACK");
        await wait(SETTLE);
        set = lang;
      },
      async open(path) {
        shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", `bisawt://${path}`, BUNDLE);
        await wait(SETTLE);
      },
      async tap(label) {
        const view = await until(`${label}`, () => views().find((v) => matches(label, v.label)));
        shell("input", "tap", String(Math.round(view.x)), String(Math.round(view.y)));
        await wait(SETTLE);
      },
      async top() {
        const [width, height] = screen();
        const x = String(Math.round(width / 2));
        for (let i = 0; i < SWIPES; i++)
          shell("input", "swipe", x, String(Math.round(height * 0.4)), x, String(Math.round(height * 0.9)), "150");
        await wait(SETTLE);
      },
      async shot() {
        demoBar();
        await wait(2000);
        return execFileSync(join(SDK, "platform-tools/adb"), ["-s", SERIAL, "exec-out", "screencap", "-p"], {
          maxBuffer: 64 * 1024 * 1024,
        });
      },
    });
  } finally {
    try {
      adb("emu", "kill");
    } catch {}
    await until("the emulator to stop", () => emulator.exitCode !== null || emulator.signalCode !== null, 60);
    run(avdmanager, ["delete", "avd", "--name", AVD]);
  }
}

/**
 * Android's demo mode: the status bar of Google's own screenshots, with nothing waiting in it. It's set afresh
 * for each screenshot, as the system turns it off again some time after it starts, and a status bar it half
 * reached shows two Wi-Fi icons.
 */
function demoBar() {
  shell("settings", "put", "global", "sysui_demo_allowed", "1");
  const demo = (...args: string[]) => shell("am", "broadcast", "-a", "com.android.systemui.demo", "-e", "command", ...args);
  demo("exit");
  demo("enter");
  demo("clock", "-e", "hhmm", "0941");
  demo("battery", "-e", "level", "100", "-e", "plugged", "false");
  // Connected in the same command as the Wi-Fi it shows: on its own it adds a second Wi-Fi icon.
  demo("network", "-e", "wifi", "show", "-e", "level", "4", "-e", "fully", "true");
  demo("network", "-e", "mobile", "hide");
  demo("notifications", "-e", "visible", "false");
}

const catalog = JSON.parse(readFileSync(join(ROOT, "packages/catalog/catalog.json"), "utf8")) as {
  reciters: { id: string; name: Record<Lang, string> }[];
};
const nameOf = (id: string, lang: Lang) => catalog.reciters.find((r) => r.id === id)!.name[lang];

// ---------------------------------------------------------------------------
// The pictures

/** Writes `bytes` to `path` under the screenshots, making its folders. */
function write(path: string, bytes: Uint8Array) {
  const file = join(OUT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

/**
 * The stores' icons, Android's launcher icon on its night sky as a full square, which the stores round
 * themselves; and Google Play's feature graphic, the word alone on the same sky, the same in both languages.
 */
async function art() {
  for (const lang of LANGS) {
    write(`google-play/${lang}/icon.png`, picture({ size: 512, ...NIGHT }));
    write(`appgallery/${lang}/icon.png`, picture({ size: 216, ...NIGHT }));
    const banner = picture({ size: 1024, height: 500, ...NIGHT, width: 0.8, drop: 0.02 });
    write(`google-play/${lang}/feature-graphic.png`, await sharp(banner).removeAlpha().png().toBuffer());
  }
}

/** AppGallery takes at most five screenshots: Google Play's, as many as fit. */
const APPGALLERY = 5;

const PARTS = {
  art,
  iphone: () => simulator("iPhone-18-Pro-Max", (phone) => shoot(phone, (lang) => [`app-store/${lang}/iphone`]), false),
  ipad: () => simulator("iPad-Pro-13-inch-M5-12GB", (phone) => shoot(phone, (lang) => [`app-store/${lang}/ipad`]), true),
  android: () =>
    emulator((phone) =>
      shoot(phone, (lang, scene) => [`google-play/${lang}/phone`, ...(scene < APPGALLERY ? [`appgallery/${lang}/phone`] : [])]),
    ),
};

if (import.meta.main) {
  const named = process.argv.slice(2) as (keyof typeof PARTS)[];
  for (const part of named) if (!(part in PARTS)) throw new Error(`no part called ${part}: ${Object.keys(PARTS).join(", ")}`);
  for (const part of named.length ? named : (Object.keys(PARTS) as (keyof typeof PARTS)[])) {
    console.log(part);
    await PARTS[part]();
  }
  console.log(`store images in ${OUT}`);
}
