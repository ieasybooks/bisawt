import { useEffect, useState } from "react";
import { Platform } from "react-native";
import type { Drawing } from "./draw";
import type { Block } from "./layout";
import { loadDraw } from "./loadDraw";

/** A surah's drawing, and the size it was set at: `size` tells sizes apart, `fontSize` spaces its blocks. */
export type Drawn = { drawing: Drawing; surah: number; size: string; fontSize: number };

/** The size a drawing is set at: its column's width and its text size. */
const sizeOf = (width: number, fontSize: number) => `${width}|${fontSize}`;

/**
 * The Skia drawing of `surah`, its `blocks` set in a column `width` wide at
 * `fontSize`, once it is ready; until then null, and the web shows plain text
 * while the phones wait. A new ink (another theme) keeps the drawing of the
 * same size until the new one is ready, so it swaps in place. So does a new
 * size on the phones, whose page fades the old one out before it places the
 * new one; the web shows its plain text meanwhile, which follows a window
 * being dragged. Nothing is drawn while `width` is 0, nor before the blocks are
 * there (the web's text of a surah, while it loads), while Skia loads.
 */
export function useDrawing(surah: number, blocks: Block[] | null, width: number, fontSize: number, ink: string): Drawn | null {
  const size = sizeOf(width, fontSize);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  useEffect(() => {
    if (width <= 0) return;
    let live = true;
    loadDraw()
      .then((draw) => blocks && draw.prepare(surah, blocks, width, fontSize, ink))
      .then(
        (drawing) => drawing && live && setDrawn({ drawing, surah, size, fontSize }),
        // Without Skia the web keeps its plain text; the phones always have it.
        (error: unknown) => console.warn("The ayat can't be drawn", error),
      );
    return () => {
      live = false;
    };
  }, [surah, blocks, size, width, fontSize, ink]);
  if (drawn?.surah !== surah) return null;
  return drawn.size === size || Platform.OS !== "web" ? drawn : null;
}
