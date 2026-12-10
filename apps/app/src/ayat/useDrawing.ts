import { ayat } from "@bisawt/quran";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import type { Drawing } from "./draw";
import { loadDraw } from "./loadDraw";

/** A surah's drawing, and the size it was set at: `size` tells sizes apart, `fontSize` spaces its blocks. */
export type Drawn = { drawing: Drawing; surah: number; size: string; fontSize: number };

/** The size a drawing is set at: its column's width and its text size. */
const sizeOf = (width: number, fontSize: number) => `${width}|${fontSize}`;

/**
 * The Skia drawing of `surah` in a column `width` wide at `fontSize`, once it
 * is ready; until then null, and the web shows plain text while the phones
 * wait. A new ink (another theme) keeps the drawing of the same size until the
 * new one is ready, so it swaps in place. So does a new size on the phones,
 * whose page fades the old one out before it places the new one; the web shows
 * its plain text meanwhile, which follows a window being dragged. Nothing is
 * drawn while `width` is 0.
 */
export function useDrawing(surah: number, width: number, fontSize: number, ink: string): Drawn | null {
  const size = sizeOf(width, fontSize);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  // On the web a surah is set from its text, which may load only when the page asks for it again (useBlocks):
  // a drawing whose text didn't load is tried again once it has.
  const text = ayat(surah) !== undefined;
  useEffect(() => {
    if (width <= 0) return;
    let live = true;
    loadDraw()
      .then((draw) => draw.prepare(surah, width, fontSize, ink))
      .then(
        (drawing) => live && setDrawn({ drawing, surah, size, fontSize }),
        // Without Skia the web keeps its plain text.
        (error: unknown) => console.warn("The ayat can't be drawn", error),
      );
    return () => {
      live = false;
    };
  }, [surah, size, width, fontSize, ink, text]);
  if (drawn?.surah !== surah) return null;
  return drawn.size === size || Platform.OS !== "web" ? drawn : null;
}
