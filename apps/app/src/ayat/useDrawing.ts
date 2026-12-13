import { useEffect, useState } from "react";
import { Platform } from "react-native";
import type { Drawing } from "./draw";
import type { Block } from "./layout";
import { loadDraw } from "./loadDraw";

/** A surah's drawing, and the column width and text size it is set at. */
export type Drawn = { drawing: Drawing; surah: number; width: number; fontSize: number };

type Size = Pick<Drawn, "width" | "fontSize">;
export const sameSize = (a: Size, b: Size) => a.width === b.width && a.fontSize === b.fontSize;

/**
 * The Skia drawing of `surah`, its `blocks` set in a column `width` wide at
 * `fontSize`, once it is ready; until then null, and the web shows plain text
 * while the phones wait. A new ink (another theme) keeps the drawing of the
 * same size until the new one is ready, so it swaps in place. So does a new
 * size on the phones, whose page fades the old one out before it places the
 * new one; the web shows its plain text meanwhile, which follows a window
 * being dragged. Nothing is drawn while the column has no width, nor before the
 * blocks are there (the web's text of a surah, while it loads), while Skia loads.
 */
export function useDrawing(surah: number, blocks: Block[] | null, width: number, fontSize: number, ink: string): Drawn | null {
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  useEffect(() => {
    if (width <= 0) return;
    let live = true;
    loadDraw()
      .then((draw) => blocks && draw.prepare(surah, blocks, width, fontSize, ink))
      .then(
        (drawing) => drawing && live && setDrawn({ drawing, surah, width, fontSize }),
        // Without Skia the web keeps its plain text. The phones have Skia built in: only New Madina, which they ship,
        // failing to load would get here.
        (error: unknown) => console.warn("The ayat can't be drawn", error),
      );
    return () => {
      live = false;
    };
  }, [surah, blocks, width, fontSize, ink]);
  if (drawn?.surah !== surah) return null;
  return sameSize(drawn, { width, fontSize }) || Platform.OS !== "web" ? drawn : null;
}
