// The justified ayat, drawn with Skia. A surah is set (layout.ts), then the
// page gets a way to draw each block; it decides which blocks are near enough
// to the screen to draw. On the web this module and Skia load only with the
// ayat (loadDraw.web.ts).
import { AlphaType, Canvas, ColorType, Paragraph, Skia } from "@shopify/react-native-skia";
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

/** Lines in one canvas, so the tallest ayah at the largest text size never asks for a canvas taller than a phone draws. */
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
    // A browser gives a page about sixteen WebGL contexts, one per <Canvas>, so the web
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
      const canvases: ReactNode[] = [];
      const all = paragraphs(i);
      for (let first = 0; first < all.length; first += CANVAS_LINES) {
        const part = all.slice(first, first + CANVAS_LINES);
        // Each canvas holds its last line whole; the next one starts where that line's pitch ends.
        const overlap = first + part.length < all.length ? pitch - blockHeight(1, fontSize) : 0;
        canvases.push(
          <Canvas key={first} style={{ width, height: blockHeight(part.length, fontSize), marginBottom: overlap }}>
            {part.map((line, n) => (
              <Paragraph key={n} paragraph={line.paragraph} x={line.x} y={n * pitch} width={line.width} />
            ))}
          </Canvas>,
        );
      }
      elements.set(i, canvases);
      return canvases;
    },
  };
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
  lines.forEach((line, n) => line.paragraph.paint(canvas, line.x, n * pitch));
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
