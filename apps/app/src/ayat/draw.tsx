// The justified ayat, drawn with Skia. A surah is set (layout.ts), then the
// page gets a way to draw each block; it decides which blocks are near enough
// to the screen to draw. On the web this module and Skia load only with the
// ayat (loadDraw.web.ts).
import { AlphaType, ColorType, createPicture, Skia, SkiaPictureView, type SkCanvas } from "@shopify/react-native-skia";
import type { ReactNode } from "react";
import { PixelRatio, Platform } from "react-native";
import { setSurah, type Block } from "./layout";
import { blockHeight, PITCH } from "./pitch";
import { Raster } from "./Raster";
import { textAt, type DrawnLine } from "./skia";

export { loadMadina } from "./skia";

/** How the page draws a surah's blocks once they are set. */
export type Drawing = {
  /** Block `i`'s height. */
  height(i: number): number;
  draw(i: number): ReactNode;
};

/** Lines in one view, so the tallest ayah at the largest text size never asks for a canvas taller than a phone draws. */
const CANVAS_LINES = 12;
/**
 * How far a block's canvas reaches past its box, in ems: `x` on either side, `y` above and below. Letters and marks
 * draw past a line's box, and the box's edge would cut them off: a final meem's tail or a kaf's stroke reaches up to
 * 0.26 em past a line's ends, and the pause marks stacked over Ya-Sin 52 up to 0.28 em above its line. Across, it
 * stays within the page's 28 px margins: at iOS's largest text size the ayat are set at 89 px at most, or 100 in the
 * widest column, so it reaches 25 px past the column, or 28. Up and down it has the gap between blocks, 0.8 em.
 */
const BLEED = { x: 0.28, y: 0.4 };

/** A canvas's reach past its box, in whole pixels. */
export type Bleed = { x: number; y: number };

/** `surah`, its `blocks` set in a column `width` wide at `fontSize`, in `ink`. */
export async function prepare(surah: number, blocks: Block[], width: number, fontSize: number, ink: string): Promise<Drawing> {
  const text = await textAt(fontSize);
  const setting = setSurah(surah, blocks, width, fontSize, text.shaper);
  const color = Skia.Color(ink);
  const pitch = PITCH * fontSize;
  // In whole pixels, so the lines fall on the screen's pixels as they would in a canvas of the box's size.
  const bleed: Bleed = { x: Math.round(BLEED.x * fontSize), y: Math.round(BLEED.y * fontSize) };
  const drawn = new Map<number, DrawnLine[]>();
  const height = (i: number) => blockHeight(setting.lineCount(i), fontSize);
  const paragraphs = (i: number) => {
    let made = drawn.get(i);
    if (!made) drawn.set(i, (made = setting.lines(i).map((line) => text.draw(line, color, width))));
    return made;
  };
  if (Platform.OS === "web") {
    // A browser gives a page about sixteen WebGL contexts, one per Skia view, so the web
    // paints each block in software into a plain canvas instead.
    const rasters = new Map<number, ReactNode>();
    return {
      height,
      draw(i) {
        let raster = rasters.get(i);
        if (!raster) {
          const pixels = () => paint(paragraphs(i), width + 2 * bleed.x, height(i) + 2 * bleed.y, pitch, bleed);
          rasters.set(i, (raster = <Raster pixels={pixels} width={width} height={height(i)} bleed={bleed} />));
        }
        return raster;
      },
    };
  }
  // The same elements each time, so a block that only dims or lights isn't drawn again.
  const elements = new Map<number, ReactNode>();
  return {
    height,
    draw(i) {
      const known = elements.get(i);
      if (known) return known;
      const views: ReactNode[] = [];
      const all = paragraphs(i);
      for (let first = 0; first < all.length; first += CANVAS_LINES) {
        const part = all.slice(first, first + CANVAS_LINES);
        // Each view holds its last line whole; the next one starts where that line's pitch ends.
        const overlap = first + part.length < all.length ? pitch - blockHeight(1, fontSize) : 0;
        // Recorded here and handed to the view before it mounts, so its first frame has it. A <Canvas> sends its
        // picture once it has mounted, and Skia (2.14) loses one that arrives while the view draws that first frame:
        // the frame's end clears the redraw the picture asked for, and the ayah stays blank.
        const picture = createPicture((canvas) => paintLines(canvas, part, pitch, bleed));
        views.push(
          <SkiaPictureView
            key={first}
            picture={picture}
            style={{
              width: width + 2 * bleed.x,
              height: blockHeight(part.length, fontSize) + 2 * bleed.y,
              marginHorizontal: -bleed.x,
              marginTop: -bleed.y,
              marginBottom: overlap - bleed.y,
            }}
          />,
        );
      }
      elements.set(i, views);
      return views;
    },
  };
}

/** A block's lines, in a canvas that reaches `bleed` past their box. */
function paintLines(canvas: SkCanvas, lines: DrawnLine[], pitch: number, bleed: Bleed) {
  lines.forEach((line, n) => line.paragraph.paint(canvas, bleed.x + line.x, bleed.y + n * pitch));
}

/** A block's lines painted at the screen's pixel density, in a canvas `width` by `height` with its bleed. */
function paint(lines: DrawnLine[], width: number, height: number, pitch: number, bleed: Bleed): ImageData {
  const scale = PixelRatio.get();
  // Rounded to the box's pixels: a block a whole number of pixels tall can come out a hair over in floating point
  // (a line at 25 px is 55.00000000000001 px), which a pixel more would squeeze into the box.
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  const surface = Skia.Surface.Make(w, h)!;
  const canvas = surface.getCanvas();
  canvas.scale(scale, scale);
  paintLines(canvas, lines, pitch, bleed);
  surface.flush();
  const image = surface.makeImageSnapshot();
  const pixels = image.readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  }) as Uint8Array;
  image.dispose();
  surface.dispose();
  return new ImageData(new Uint8ClampedArray(pixels), w, h);
}
