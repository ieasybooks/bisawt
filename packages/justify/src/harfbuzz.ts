import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as hb from "harfbuzzjs";
import { measureWords, UNITS_PER_EM, type CharFeatures, type Shaper, type Widths } from "./measure.ts";

// DigitalKhatt's justification build of New Madina, the file digitalkhatt.org
// justifies with: DigitalKhatt/digitalkhatt-js at
// be4e771fe0fd664042c11cc48c0b846e0e548a9b,
// apps/site-angular/src/assets/fonts/hb/madina.otf. The rules in justify.ts
// were written for this file, so a different one must be checked again.
const FONT = new URL("../font/madina.otf", import.meta.url);
const SHA256 = "1017c5bfdcbdf97c4e6dc3f7fed57d1bbef5c839750892d6c80a994474d1244c";

const data = readFileSync(FONT);
if (createHash("sha256").update(data).digest("hex") !== SHA256) throw new Error(`${FONT.pathname} is not the pinned font`);
const face = new hb.Face(new hb.Blob(data));
const font = new hb.Font(face);

/** Glyphs of `text` shaped with HarfBuzz as Skia shapes it, advances and offsets in font units. */
function shape(text: string, features?: CharFeatures) {
  const buffer = new hb.Buffer();
  buffer.addText(text);
  buffer.guessSegmentProperties();
  // Skia's shaper keeps one cluster per character, so a feature can reach a single mark.
  buffer.setClusterLevel(hb.ClusterLevel.MONOTONE_CHARACTERS);
  const settings: hb.Feature[] = [];
  for (const [i, set] of features ?? []) for (const { name, value } of set) settings.push(new hb.Feature(name, value, i, i + 1));
  hb.shape(font, buffer, settings);
  return buffer.getGlyphInfosAndPositions();
}

/** Measures with HarfBuzz at `fontSize` px, for the tests, which run off the phone. */
export function harfbuzzShaper(fontSize: number): Shaper {
  const scale = fontSize / face.upem;
  return { width: (text, features) => shape(text, features).reduce((sum, glyph) => sum + (glyph.xAdvance ?? 0), 0) * scale };
}

const inUnits = harfbuzzShaper(UNITS_PER_EM);

/** `text`'s words in New Madina's units, which wordsAt scales to a text size: what scripts/quran/extract.ts keeps with each ayah. */
export function widthsInUnits(text: string): Widths {
  const { widths, gaps } = measureWords(text, inUnits);
  return [widths, gaps];
}

/**
 * The glyphs of `text` as HarfBuzz shapes it, for drawing the font's own shapes off the phone (scripts/icons.ts):
 * each glyph's character, advance, and outline as SVG path commands in font units, y up, at its place on the line.
 */
export function glyphOutlines(text: string) {
  let pen = 0;
  return shape(text).map((glyph) => {
    const [x, y] = [pen + (glyph.xOffset ?? 0), glyph.yOffset ?? 0];
    pen += glyph.xAdvance ?? 0;
    return {
      char: glyph.cluster,
      advance: glyph.xAdvance ?? 0,
      commands: font.glyphToJson(glyph.codepoint).map(({ type, values }) => ({ type, values: values.map((v, i) => v + (i % 2 ? y : x)) })),
    };
  });
}
