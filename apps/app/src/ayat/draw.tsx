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

/** `surah`, its `blocks` set in a column `width` wide at `fontSize`, in `ink`. */
export async function prepare(surah: number, blocks: Block[], width: number, fontSize: number, ink: string): Promise<Drawing> {
  const text = await textAt(fontSize);
  const setting = setSurah(surah, blocks, width, fontSize, text.shaper);
  const color = Skia.Color(ink);
  const pitch = PITCH * fontSize;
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
          const pixels = () => paint(paragraphs(i), width, height(i), pitch);
          rasters.set(i, (raster = <Raster pixels={pixels} width={width} height={height(i)} />));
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
        const picture = createPicture((canvas) => paintLines(canvas, part, pitch));
        views.push(
          <SkiaPictureView
            key={first}
            picture={picture}
            style={{ width, height: blockHeight(part.length, fontSize), marginBottom: overlap }}
          />,
        );
      }
      elements.set(i, views);
      return views;
    },
  };
}

function paintLines(canvas: SkCanvas, lines: DrawnLine[], pitch: number) {
  lines.forEach((line, n) => line.paragraph.paint(canvas, line.x, n * pitch));
}

/** A block's lines painted at the screen's pixel density. */
function paint(lines: DrawnLine[], width: number, height: number, pitch: number): ImageData {
  const scale = PixelRatio.get();
  // Rounded to the box's pixels: a block a whole number of pixels tall can come out a hair over in floating point
  // (a line at 25 px is 55.00000000000001 px), which a pixel more would squeeze into the box.
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
  const surface = Skia.Surface.Make(w, h)!;
  const canvas = surface.getCanvas();
  canvas.scale(scale, scale);
  paintLines(canvas, lines, pitch);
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
