import { useEffect, useState } from "react";
import type { Drawing } from "./draw";
import { loadDraw } from "./loadDraw";

/**
 * The Skia drawing of `surah` in a column `width` wide at `fontSize`, once it
 * is ready; until then null, and the web shows plain text while the phones
 * wait. A new ink (another theme) keeps the drawing of the same shape until
 * the new one is ready, so it swaps in place. Nothing is drawn while `width`
 * is 0.
 */
export function useDrawing(surah: number, width: number, fontSize: number, ink: string): Drawing | null {
  const shape = `${surah}|${width}|${fontSize}`;
  const [drawn, setDrawn] = useState<{ shape: string; drawing: Drawing } | null>(null);
  useEffect(() => {
    if (width <= 0) return;
    let live = true;
    loadDraw()
      .then((draw) => draw.prepare(surah, width, fontSize, ink))
      .then(
        (drawing) => live && setDrawn({ shape, drawing }),
        // Without Skia the web keeps its plain text.
        (error: unknown) => console.warn("The ayat can't be drawn", error),
      );
    return () => {
      live = false;
    };
  }, [shape, surah, width, fontSize, ink]);
  return drawn?.shape === shape ? drawn.drawing : null;
}
