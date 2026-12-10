// Draws Bisawt's mark and everything made from it. The mark is «بصوت» in New
// Madina, the font of the dial and the ayat, with the dot under its ب lit warm
// like the ayah being recited. HarfBuzz shapes the word as Skia does and hands
// over each glyph's outline, so every size is drawn from the font itself, with
// Skia's WebAssembly build, as scripts/surah-art.ts draws the surahs' pictures.
// The looks are the approved sketches' (night, day, Light, Dark and tinted).
//
// - apps/app/assets/icon/ios: iOS's icons as Icon Composer documents: Sky's,
//   the day sky in the light appearance and the night sky in the dark one, and
//   the Light and Dark icons a listener's theme switches to.
// - apps/app/assets/icon/android: Android's launcher icons as resources, the
//   night sky's and Light's and Dark's, each an adaptive icon with the word in
//   the middle 72 dp of its 108, sharing one monochrome layer for themed icons.
// - apps/app/assets/launch.png and launch-dark.png: the launch screen's word.
// - The media notification's small icon, in bisawt-player's resources.
// - apps/app/public: the web's favicons and the home screen icon iOS takes.
//
//   bun scripts/icons.ts
import { glyphOutlines } from "@bisawt/justify/harfbuzz";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const APP = join(import.meta.dirname, "../apps/app");
const skia = createRequire(join(APP, "package.json")).resolve("@shopify/react-native-skia/package.json");
const canvaskit = createRequire(skia).resolve("canvaskit-wasm/bin/full/canvaskit.js");
const CK = await createRequire(skia)(canvaskit)({ locateFile: (file: string) => join(dirname(canvaskit), file) });

const WORD = "بصوت";
/** The word's ink, as a share of the icon's width, and how far below the middle it sits (the sketches' 640 and 10 of 1024 px). */
const WIDTH = 0.625;
const DROP = 10 / 1024;

type Rgba = readonly [number, number, number, number];
/** The ink of the word and of its lit dot, and the dot's glow: blurs as the sketches' canvas shadows, in px of a 1024 px icon. */
type Ink = { body: Rgba; dot: Rgba; glow?: { colour: Rgba; blurs: readonly number[] } };
/** A ground from top to bottom, and how strongly the app's paper grain lies over it. */
type Ground = { stops: readonly (readonly [number, string])[]; grain: number };

const hex = (h: string, a = 1): Rgba => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];

const INKS = {
  /** On a dark ground the dot glows. */
  night: { body: hex("#f4efe7"), dot: hex("#ffd7a1"), glow: { colour: [255, 196, 130, 0.95], blurs: [70, 24] } },
  /** On a light one it is a deeper amber with a soft halo. */
  day: { body: hex("#10151f"), dot: hex("#d68028"), glow: { colour: [255, 170, 70, 0.55], blurs: [46, 14] } },
  /** iOS tints by brightness: the word a little dimmer than the dot, so the dot still leads. */
  tinted: { body: hex("#bebebe"), dot: hex("#ffffff") },
  /** A shape for the phone to colour (themed icons, the status bar). */
  shape: { body: hex("#ffffff"), dot: hex("#ffffff") },
} satisfies Record<string, Ink>;

const GROUNDS = {
  /** The night sky, from deep blue to a rose horizon. */
  night: {
    stops: [
      [0, "#363f70"],
      [0.5, "#56608f"],
      [0.82, "#8a7ea2"],
      [1, "#d2aaa4"],
    ],
    grain: 0.22,
  },
  /** The duha sky (SKIES.duha in apps/app/src/theme/sky.ts). */
  day: {
    stops: [
      [0, "#7fa7d1"],
      [0.5, "#b5cde3"],
      [0.82, "#e3eaec"],
      [1, "#eef1ef"],
    ],
    grain: 0.22,
  },
  /** The app's flat Dark and Light grounds (FLAT in apps/app/src/theme/index.tsx). */
  dark: {
    stops: [
      [0, "#0b0f17"],
      [1, "#111723"],
    ],
    grain: 0.12,
  },
  light: {
    stops: [
      [0, "#f5f6f7"],
      [1, "#f5f6f7"],
    ],
    grain: 0,
  },
} satisfies Record<string, Ground>;

/** Each icon: its ground and the word's ink on it. */
const LOOKS = {
  night: { ground: GROUNDS.night, ink: INKS.night },
  light: { ground: GROUNDS.light, ink: INKS.day },
  dark: { ground: GROUNDS.dark, ink: INKS.night },
} satisfies Record<string, { ground: Ground; ink: Ink }>;

// ---------------------------------------------------------------------------
// The word's outlines

type Command = { type: string; values: number[] };
/** Path commands in units of the word's ink width, y down, about the middle of its ink. */
export type Outline = Command[];

/**
 * `text`'s outlines, split into its body and the dot of its first letter, which the font places as a glyph
 * of its own: the ب's in «بصوت».
 */
export function outlines(text: string): { body: Outline; dot: Outline } {
  const glyphs = glyphOutlines(text);
  const dots = glyphs.filter((g) => g.char === 0 && !g.advance);
  if (dots.length !== 1) throw new Error(`«${text}»: expected one dot on its first letter, found ${dots.length}`);
  const values = glyphs.flatMap((g) => g.commands.flatMap((c) => c.values));
  const xs = values.filter((_, i) => i % 2 === 0);
  const ys = values.filter((_, i) => i % 2 === 1);
  const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const width = right - left;
  const unit = (gs: typeof glyphs): Outline =>
    gs.flatMap((g) =>
      g.commands.map(({ type, values }) => ({
        type,
        values: values.map((v, i) => (i % 2 ? ((top + bottom) / 2 - v) / width : (v - (left + right) / 2) / width)),
      })),
    );
  return { body: unit(glyphs.filter((g) => !dots.includes(g))), dot: unit(dots) };
}

/** SVG path data for `outline` drawn `width` wide with its middle at (cx, cy). */
function pathData(outline: Outline, width: number, cx: number, cy: number, digits = 2): string {
  const n = (v: number) => +v.toFixed(digits);
  return outline.map(({ type, values }) => type + values.map((v, i) => n(i % 2 ? cy + v * width : cx + v * width)).join(" ")).join("");
}

// ---------------------------------------------------------------------------
// Drawing

type Canvas = ReturnType<ReturnType<typeof CK.MakeSurface>["getCanvas"]>;
const grain = CK.MakeImageFromEncoded(readFileSync(join(APP, "assets/grain.png")))!;
const colour = ([r, g, b, a]: Rgba) => CK.Color(r, g, b, a);

/** `ground` over the square `frame` px wide `y` px down, carried on to the canvas's edges. */
function ground(canvas: Canvas, { stops, grain: strength }: Ground, y: number, frame: number, size: number) {
  const paint = new CK.Paint();
  paint.setShader(
    CK.Shader.MakeLinearGradient(
      [0, y],
      [0, y + frame],
      stops.map(([, c]) => CK.parseColorString(c)),
      stops.map(([o]) => o),
      CK.TileMode.Clamp,
    ),
  );
  canvas.drawRect(CK.XYWHRect(0, 0, size, size), paint);
  if (strength) {
    // The sketches lay the 160 px tile at twice its size on a 1024 px icon, in overlay.
    const scale = (2 * frame) / 1024;
    paint.setShader(
      grain.makeShaderOptions(
        CK.TileMode.Repeat,
        CK.TileMode.Repeat,
        CK.FilterMode.Linear,
        CK.MipmapMode.Linear,
        CK.Matrix.scaled(scale, scale),
      ),
    );
    paint.setBlendMode(CK.BlendMode.Overlay);
    paint.setAlphaf(strength);
    canvas.drawRect(CK.XYWHRect(0, 0, size, size), paint);
  }
  paint.delete();
}

/** A path from `outline`, `width` px wide with its middle at (cx, cy). */
const path = (outline: Outline, width: number, cx: number, cy: number) => CK.Path.MakeFromSVGString(pathData(outline, width, cx, cy, 4))!;

/**
 * The word in `ink`, `width` px wide with its middle at (cx, cy), on an icon `frame` px wide. The dot's glow
 * is drawn as the sketches' canvas shadows were: each blur with the dot over it, then the dot once more.
 */
function word(canvas: Canvas, mark: { body: Outline; dot: Outline }, ink: Ink, width: number, cx: number, cy: number, frame: number) {
  const paint = new CK.Paint();
  paint.setAntiAlias(true);
  const body = path(mark.body, width, cx, cy);
  const dot = path(mark.dot, width, cx, cy);
  paint.setColor(colour(ink.body));
  canvas.drawPath(body, paint);
  for (const blur of ink.glow?.blurs ?? []) {
    const glow = paint.copy();
    glow.setColor(colour(ink.glow!.colour));
    // A canvas shadow's blur is twice its Gaussian's sigma.
    glow.setMaskFilter(CK.MaskFilter.MakeBlur(CK.BlurStyle.Normal, ((blur / 2) * frame) / 1024, false));
    canvas.drawPath(dot, glow);
    glow.delete();
    paint.setColor(colour(ink.dot));
    canvas.drawPath(dot, paint);
  }
  paint.setColor(colour(ink.dot));
  canvas.drawPath(dot, paint);
  [body, dot, paint].forEach((o) => o.delete());
}

type Picture = {
  /** The PNG's side, px. */
  size: number;
  /** The icon's square in its middle, px: an adaptive icon's layer draws it in the middle 72 dp of its 108. */
  frame?: number;
  ground?: Ground;
  ink?: Ink;
  /** The word's ink width, as a share of the frame. */
  width?: number;
  /** How far below the frame's middle the word sits, as a share of the frame. */
  drop?: number;
  /** Rounds the picture's corners, as a share of its side; a half makes a circle. */
  corner?: number;
  mark?: { body: Outline; dot: Outline };
};

const MARK = outlines(WORD);

/** One picture as PNG bytes. */
function picture({ size, frame = size, ground: g, ink, width = WIDTH, drop = DROP, corner, mark = MARK }: Picture): Uint8Array {
  const surface = CK.MakeSurface(size, size)!;
  const canvas = surface.getCanvas();
  canvas.clear(CK.TRANSPARENT);
  if (corner) canvas.clipRRect(CK.RRectXY(CK.XYWHRect(0, 0, size, size), corner * size, corner * size), CK.ClipOp.Intersect, true);
  const offset = (size - frame) / 2;
  if (g) ground(canvas, g, offset, frame, size);
  if (ink) word(canvas, mark, ink, width * frame, size / 2, size / 2 + drop * frame, frame);
  surface.flush();
  const png = surface.makeImageSnapshot().encodeToBytes()!;
  surface.delete();
  return png;
}

/** An .ico of PNGs, which every browser reads. */
function ico(pngs: { size: number; png: Uint8Array }[]): Buffer {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pngs.map(({ png }) => Buffer.from(png))]);
}

// ---------------------------------------------------------------------------
// What the apps and the site take

/** Android's densities, as multiples of a dp. */
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 } as const;

/** Writes `bytes` to `path` under the app, making its folders. */
function write(path: string, bytes: Uint8Array | string) {
  const file = join(APP, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

/** An adaptive icon's layers, all of them sharing one monochrome layer. */
const adaptive = (name: string) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/${name}_background"/>
    <foreground android:drawable="@mipmap/${name}_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;

/** Android's launcher icons: the night sky's, Light's and Dark's, from API 26 adaptive, before it squares and circles. */
function android() {
  const res = "assets/icon/android";
  rmSync(join(APP, res), { recursive: true, force: true });
  const looks = { ic_launcher: LOOKS.night, ic_launcher_light: LOOKS.light, ic_launcher_dark: LOOKS.dark };
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const layer = 108 * scale;
    const frame = 72 * scale;
    const legacy = 48 * scale;
    for (const [name, { ground: g, ink }] of Object.entries(looks)) {
      write(`${res}/mipmap-${density}/${name}_background.png`, picture({ size: layer, frame, ground: g }));
      write(`${res}/mipmap-${density}/${name}_foreground.png`, picture({ size: layer, frame, ink }));
      write(`${res}/mipmap-${density}/${name}.png`, picture({ size: legacy, ground: g, ink, corner: 0.12 }));
      write(`${res}/mipmap-${density}/${name}_round.png`, picture({ size: legacy, ground: g, ink, corner: 0.5 }));
    }
    write(`${res}/mipmap-${density}/ic_launcher_monochrome.png`, picture({ size: layer, frame, ink: INKS.shape }));
  }
  for (const name of Object.keys(looks))
    for (const shape of ["", "_round"]) write(`${res}/mipmap-anydpi-v26/${name}${shape}.xml`, adaptive(name));
}

/** A colour as an Icon Composer document writes it. */
const srgb = ([r, g, b, a]: Rgba) => `srgb:${[r / 255, g / 255, b / 255, a].map((v) => v.toFixed(5)).join(",")}`;
/** A property's value in every appearance, then the appearances that differ. */
const specialized = (value: unknown, by: Record<string, unknown> = {}) => [
  { value },
  ...Object.entries(by).map(([appearance, value]) => ({ appearance, value })),
];

/** One icon's ground and ink in the phone's light and dark appearances. */
type Appearances = { light: { ground: string; ink: Ink }; dark: { ground: string; ink: Ink } };

/**
 * An Icon Composer document: the ground as a picture under the word, both flat, as the sketches are. In the
 * tinted and clear looks, which take the "tinted" values, the ground gives way and the word turns to glass,
 * with the dot whiter than the word.
 */
function iconDocument({ light, dark }: Appearances) {
  const glass = specialized(false, { tinted: true });
  const both = (pick: (a: Appearances["light"]) => unknown, tinted?: unknown) =>
    specialized(pick(light), { dark: pick(dark), ...(tinted === undefined ? {} : { tinted }) });
  return {
    // Under the ground: what the system fills with its own colour in the tinted and clear looks.
    "fill-specializations": both((a) => ({ solid: srgb(hex(GROUNDS[a.ground as keyof typeof GROUNDS].stops[0]![1])) })),
    groups: [
      {
        name: "Word",
        translucency: { enabled: false, value: 0 },
        "shadow-specializations": specialized({ kind: "none", opacity: 0 }, { tinted: { kind: "neutral", opacity: 0.5 } }),
        "specular-specializations": glass,
        layers: [
          {
            name: "Dot",
            "image-name": "dot.svg",
            "glass-specializations": glass,
            "fill-specializations": both((a) => ({ solid: srgb(a.ink.dot) }), { solid: "extended-gray:1.00000,1.00000" }),
          },
          {
            name: "Glow",
            glass: false,
            "image-name-specializations": both((a) => `glow-${a.ground}.png`),
            "hidden-specializations": specialized(false, { tinted: true }),
          },
          {
            name: "Word",
            "image-name": "word.svg",
            "glass-specializations": glass,
            "fill-specializations": both((a) => ({ solid: srgb(a.ink.body) }), {
              solid: `extended-gray:${(INKS.tinted.body[0] / 255).toFixed(5)},1.00000`,
            }),
          },
        ],
      },
      {
        name: "Ground",
        layers: [
          {
            name: "Ground",
            glass: false,
            "image-name-specializations": both((a) => `ground-${a.ground}.png`),
            "hidden-specializations": specialized(false, { tinted: true }),
          },
        ],
      },
    ],
    "supported-platforms": { squares: ["iOS"] },
  };
}

/**
 * iOS's icons as Icon Composer documents: the Sky icon, the day sky in the light appearance and the night
 * sky in the dark one, and the Light and Dark icons, each the same in both.
 */
function ios() {
  const dir = "assets/icon/ios";
  rmSync(join(APP, dir), { recursive: true, force: true });
  const icon = { width: WIDTH * 1024, cx: 512, cy: 512 + DROP * 1024 };
  const svg = (outline: Outline) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><path fill="#fff" d="${pathData(outline, icon.width, icon.cx, icon.cy)}"/></svg>\n`;
  const glow = (ink: Ink) => picture({ size: 1024, ink: { body: [0, 0, 0, 0], dot: [0, 0, 0, 0], glow: ink.glow } });
  const documents: Record<string, Appearances> = {
    AppIcon: { light: { ground: "day", ink: INKS.day }, dark: { ground: "night", ink: INKS.night } },
    AppIconLight: { light: { ground: "light", ink: INKS.day }, dark: { ground: "light", ink: INKS.day } },
    AppIconDark: { light: { ground: "dark", ink: INKS.night }, dark: { ground: "dark", ink: INKS.night } },
  };
  for (const [name, looks] of Object.entries(documents)) {
    const assets = `${dir}/${name}.icon/Assets`;
    write(`${dir}/${name}.icon/icon.json`, JSON.stringify(iconDocument(looks), null, 2) + "\n");
    write(`${assets}/word.svg`, svg(MARK.body));
    write(`${assets}/dot.svg`, svg(MARK.dot));
    for (const { ground: g, ink } of new Set([looks.light, looks.dark])) {
      write(`${assets}/ground-${g}.png`, picture({ size: 1024, ground: GROUNDS[g as keyof typeof GROUNDS] }));
      write(`${assets}/glow-${g}.png`, glow(ink));
    }
  }
}

/**
 * The launch screen's word, on its square of the launch colours: dark ink on the duha sky's, light on the
 * isha sky's (app.config.ts). The word takes most of the square, which app.config.ts sizes.
 */
const LAUNCH_WORD = 0.8;
function launch() {
  write("assets/launch.png", picture({ size: 1024, ink: INKS.day, width: LAUNCH_WORD, drop: 0 }));
  write("assets/launch-dark.png", picture({ size: 1024, ink: INKS.night, width: LAUNCH_WORD, drop: 0 }));
}

/** The ب with its dot, for where the whole word is too small to read. */
const BA = outlines("ب");

/**
 * The media notification's small icon, a shape the phone colours: the ب with its dot in 20 of its 24 dp,
 * as the status bar's icons are. The whole word, 22 dp wide, is a smudge 7 dp tall.
 */
function notification() {
  const res = "modules/bisawt-player/android/src/main/res";
  for (const [density, scale] of Object.entries(DENSITIES))
    write(
      `${res}/drawable-${density}/bisawt_notification.png`,
      picture({ size: 24 * scale, ink: INKS.shape, mark: BA, width: 20 / 24, drop: 0 }),
    );
}

/** The favicon's ب, as a share of its side: about as wide as the icon's word. */
const FAVICON_BA = 0.62;
const FAVICON_CORNER = 0.22;

/** The favicon as SVG, from the same outlines and with the same glow, `side` units wide. */
function faviconSvg(side = 64) {
  const glow = INKS.night.glow;
  const rgba = ([r, g, b, a]: Rgba) => `rgba(${r},${g},${b},${a})`;
  const d = (outline: Outline) => pathData(outline, FAVICON_BA * side, side / 2, side / 2, 3);
  const stops = GROUNDS.night.stops.map(([offset, colour]) => `<stop offset="${offset}" stop-color="${colour}"/>`).join("");
  const blur = (b: number, i: number) =>
    `<filter id="g${i}" x="-2" y="-2" width="5" height="5"><feGaussianBlur stdDeviation="${(b / 2) * (side / 1024)}"/></filter>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}">`,
    `<defs><linearGradient id="sky" x2="0" y2="1">${stops}</linearGradient>${glow.blurs.map(blur).join("")}</defs>`,
    `<rect width="${side}" height="${side}" rx="${FAVICON_CORNER * side}" fill="url(#sky)"/>`,
    `<path fill="${rgba(INKS.night.body)}" d="${d(BA.body)}"/>`,
    ...glow.blurs.map((_, i) => `<path fill="${rgba(glow.colour)}" filter="url(#g${i})" d="${d(BA.dot)}"/>`),
    `<path fill="${rgba(INKS.night.dot)}" d="${d(BA.dot)}"/>`,
    "</svg>\n",
  ].join("");
}

/**
 * The site's icons, on the night sky, as the phones' Sky icon by night. In a browser's tab, 16 px, the word
 * is a smudge, so the favicons (16, 32 and 48 px, and SVG) carry the ب with its lit dot, with their corners
 * rounded, as browsers show them bare. A page added to an iPhone's home screen gets the whole icon, 180 px,
 * which iOS rounds itself.
 */
function web() {
  const sizes = [16, 32, 48].map((size) => ({
    size,
    png: picture({ size, ...LOOKS.night, mark: BA, width: FAVICON_BA, drop: 0, corner: FAVICON_CORNER }),
  }));
  write("public/favicon.ico", ico(sizes));
  write("public/favicon.svg", faviconSvg());
  write("public/apple-touch-icon.png", picture({ size: 180, ...LOOKS.night }));
}

if (import.meta.main) {
  ios();
  android();
  launch();
  notification();
  web();
  console.log("icons drawn");
}
