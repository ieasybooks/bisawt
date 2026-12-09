// The justified ayat, drawn with Skia. It sets the surah (layout.ts), then
// hands the page a way to draw each block; the page decides which blocks are
// near enough to the screen to draw. On the web this module and Skia load only
// with the ayat page (skiaLoader.web.tsx).
import { AlphaType, Canvas, ColorType, Paragraph, Skia } from "@shopify/react-native-skia";
import { useEffect, type ReactNode } from "react";
import { PixelRatio, Platform } from "react-native";
import { setSurah } from "./layout";
import { Raster } from "./Raster";
import { skiaText, useMadina, type DrawnLine } from "./skia";

/** How the page draws a surah's blocks once they are set. */
export type Drawing = {
  /** Block `i`'s height. */
  height(i: number): number;
  draw(i: number): ReactNode;
};

/** Lines between a line's top and the next line's, in ems: a touch closer than New Madina's own 2.2, as in the mocks. */
const PITCH = 2;
/** Lines in one canvas, so the tallest ayah at the largest text size never asks for a canvas taller than a phone draws. */
const CANVAS_LINES = 12;

const texts = new Map<number, ReturnType<typeof skiaText>>();

export function SkiaLayer({
  surah,
  width,
  fontSize,
  ink,
  onReady,
}: {
  surah: number;
  width: number;
  fontSize: number;
  ink: string;
  onReady(drawing: Drawing): void;
}) {
  const fonts = useMadina();
  useEffect(() => {
    if (!fonts || width <= 0) return;
    let live = true;
    let text = texts.get(fontSize);
    if (!text) texts.set(fontSize, (text = skiaText(fonts, fontSize)));
    const typeset = text;
    void setSurah(surah, width, typeset.shaper, String(fontSize)).then((setting) => {
      if (!live) return;
      const color = Skia.Color(ink);
      const pitch = PITCH * fontSize;
      const drawn = new Map<number, DrawnLine[]>();
      const lines = (i: number) => setting.blocks[i]!.breaks.length;
      const height = (i: number) => (lines(i) - 1) * pitch + typeset.lineHeight;
      const paragraphs = (i: number) => {
        let made = drawn.get(i);
        if (!made) drawn.set(i, (made = setting.lines(i).map((line) => typeset.draw(line, color, width))));
        return made;
      };
      if (Platform.OS === "web") {
        // A browser gives a page about sixteen WebGL contexts, one per <Canvas>, so the web
        // paints each block in software into a plain canvas instead.
        const rasters = new Map<number, ReactNode>();
        onReady({
          height,
          draw(i) {
            let raster = rasters.get(i);
            if (!raster) {
              const pixels = () => paint(paragraphs(i), width, height(i), pitch);
              rasters.set(i, (raster = <Raster pixels={pixels} width={width} height={height(i)} />));
            }
            return raster;
          },
        });
        return;
      }
      // The same elements each time, so a block that only dims or lights isn't drawn again.
      const blocks = new Map<number, ReactNode>();
      onReady({
        height,
        draw(i) {
          const known = blocks.get(i);
          if (known) return known;
          const canvases: ReactNode[] = [];
          const all = paragraphs(i);
          for (let first = 0; first < all.length; first += CANVAS_LINES) {
            const part = all.slice(first, first + CANVAS_LINES);
            // Each canvas holds its last line whole; the next one starts where that line's pitch ends.
            const overlap = first + part.length < all.length ? pitch - typeset.lineHeight : 0;
            canvases.push(
              <Canvas key={first} style={{ width, height: (part.length - 1) * pitch + typeset.lineHeight, marginBottom: overlap }}>
                {part.map((line, n) => (
                  <Paragraph key={n} paragraph={line.paragraph} x={line.x} y={n * pitch} width={line.width} />
                ))}
              </Canvas>,
            );
          }
          blocks.set(i, canvases);
          return canvases;
        },
      });
    });
    return () => {
      live = false;
    };
  }, [fonts, surah, width, fontSize, ink, onReady]);
  return null;
}

/** A block's lines painted at the screen's pixel density. */
function paint(lines: DrawnLine[], width: number, height: number, pitch: number): ImageData {
  const scale = PixelRatio.get();
  const [w, h] = [Math.ceil(width * scale), Math.ceil(height * scale)];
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
