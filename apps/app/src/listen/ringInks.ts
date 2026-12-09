// Where the ring and its line sit, and the inks they take there. The theme's
// ink is chosen for the top of the page; at dawn and sunset the horizon behind
// the ring glows too bright for it.
import { colourAt, inkOn, type Sky } from "../theme/sky";

/** The ring's button, the gap under it, and the line's box, top to bottom. */
export const BUTTON = 66;
export const GAP = 8;
export const LINE = 24;
/** The circle round the button's middle, and the square it is drawn in. */
export const RADIUS = 34;
export const STROKE = 2.2;
export const BOX = 90;

/** What sits under the ring and its line at the page's foot, above the phone's own bar. */
export const footPadding = (safeBottom: number) => Math.max(safeBottom, 24) + 10;

/** Where the line's text is read, its middle, and where the ring's stroke is, from its top to its bottom: px under the ring's top. */
export const LINE_MIDDLE = BUTTON + GAP + LINE / 2;
const REACH = RADIUS + STROKE / 2;
export const STROKE_SPAN = Array.from({ length: 8 }, (_, i) => BUTTON / 2 - REACH + (i * 2 * REACH) / 7);

/**
 * The inks of the ring and its line, `top` px down a page `page` tall in `sky`:
 * the sky's own ink where it reads, or one that gives the line's text 4.5:1 in
 * its middle and the ring's stroke 3:1 from its top to its bottom. When no one
 * ink reads on both, each takes its own.
 */
export function ringInks(sky: Sky, top: number, page: number): { ring: string; line: string } {
  const at = (offset: number) => colourAt(sky, (top + offset) / page);
  const text = [[at(LINE_MIDDLE), 4.5]] as const;
  const stroke = STROKE_SPAN.map((offset) => [at(offset), 3] as const);
  const both = inkOn(sky.ink, [...text, ...stroke]);
  return { line: both ?? inkOn(sky.ink, text) ?? sky.ink, ring: both ?? inkOn(sky.ink, stroke) ?? sky.ink };
}
