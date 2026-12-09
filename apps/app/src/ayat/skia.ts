import type { CharFeatures, Line, Shaper } from "@bisawt/justify";
import { Image } from "react-native";
import {
  Skia,
  TextAlign,
  TextDirection,
  type SkColor,
  type SkParagraph,
  type SkParagraphBuilder,
  type SkTextStyle,
  type SkTypefaceFontProvider,
} from "@shopify/react-native-skia";

const FAMILY = "DigitalKhatt";

/** Wider than any line, so Skia never wraps one. */
const LAYOUT_WIDTH = 1e5;

/** A line ready for <Paragraph>, which also takes a y. */
export type DrawnLine = { paragraph: SkParagraph; x: number; width: number };

/** A line's height in ems: New Madina's own ascent and descent (1500 and 700 units of 1000). */
const LINE_HEIGHT = 2.2;

/** The font's file: a path on the web, an asset the phones resolve. */
const FILE: string | number = require("@bisawt/justify/madina.otf");

let madina: Promise<SkTypefaceFontProvider> | undefined;

/** New Madina, loaded once for as long as the app runs. */
function loadMadina(): Promise<SkTypefaceFontProvider> {
  madina ??= Skia.Data.fromURI(typeof FILE === "string" ? FILE : Image.resolveAssetSource(FILE)!.uri).then((data) => {
    const typeface = Skia.Typeface.MakeFreeTypeFaceFromData(data);
    if (!typeface) throw new Error("New Madina didn't load");
    const fonts = Skia.TypefaceFontProvider.Make();
    fonts.registerFont(typeface, FAMILY);
    return fonts;
  });
  madina.catch(() => (madina = undefined));
  return madina;
}

export type SkiaText = ReturnType<typeof skiaText>;

const texts = new Map<number, Promise<SkiaText>>();

/** The ayat's text in Skia at `fontSize`, made once for each size. */
export function textAt(fontSize: number): Promise<SkiaText> {
  let text = texts.get(fontSize);
  if (!text) {
    texts.set(fontSize, (text = loadMadina().then((fonts) => skiaText(fonts, fontSize))));
    text.catch(() => texts.delete(fontSize));
  }
  return text;
}

/** The ayat's text in Skia at one font size: measuring for the layout, and the lines to draw. */
function skiaText(fonts: SkTypefaceFontProvider, fontSize: number) {
  // React Native Skia's paragraph builders have no dispose(), so each is made once and reset.
  const measuring = Skia.ParagraphBuilder.Make({ textDirection: TextDirection.RTL }, fonts);
  const drawing = Skia.ParagraphBuilder.Make({ textDirection: TextDirection.RTL, textAlign: TextAlign.Left }, fonts);
  const style: SkTextStyle = { fontFamilies: [FAMILY], fontSize };
  const lineHeight = LINE_HEIGHT * fontSize;

  const shaper: Shaper = {
    width(text, features) {
      measuring.reset();
      addText(measuring, text, style, features, 0);
      const paragraph = measuring.build();
      paragraph.layout(LAYOUT_WIDTH);
      // Unlike the longest line, the intrinsic width counts a lone space.
      const width = paragraph.getMaxIntrinsicWidth();
      paragraph.dispose();
      return width;
    },
  };
  const space = shaper.width(" ");

  /**
   * A line `lineHeight` tall, placed in a column `column` wide: a justified
   * line from edge to edge, an ayah's last line centred.
   */
  function draw(line: Line, color: SkColor, column: number): DrawnLine {
    const built = paragraph(line, color);
    const drawn = built.getLongestLine();
    return { paragraph: built, x: line.justified ? column - drawn : (column - drawn) / 2, width: LAYOUT_WIDTH };
  }

  /**
   * Skia ignores letter and word spacing in Arabic, so each space gets its
   * width from its own font size; every run is given the same height so those
   * sizes leave the line box alone. (React Native Skia drops a strut's font
   * families, so a strut can't pin it.)
   */
  function paragraph(line: Line, color: SkColor): SkParagraph {
    drawing.reset();
    const words = { ...style, color, heightMultiplier: LINE_HEIGHT };
    let start = 0;
    line.text.split(" ").forEach((word, i) => {
      if (i > 0) {
        const size = Math.max((fontSize * line.spaces[i - 1]!) / space, 0.01);
        drawing.pushStyle({ ...words, fontSize: size, heightMultiplier: lineHeight / size });
        drawing.addText(" ");
        drawing.pop();
      }
      addText(drawing, word, words, line.features, start);
      start += word.length + 1;
    });
    const built = drawing.build();
    built.layout(LAYOUT_WIDTH);
    return built;
  }

  return { shaper, draw, lineHeight };
}

/** Adds `text` in `style`, each character with its features (`features` indexes from `offset`). */
function addText(builder: SkParagraphBuilder, text: string, style: SkTextStyle, features: CharFeatures | undefined, offset: number) {
  builder.pushStyle(style);
  let plain = "";
  for (let i = 0; i < text.length; i++) {
    const set = features?.get(offset + i);
    if (!set) {
      plain += text[i];
      continue;
    }
    if (plain) builder.addText(plain);
    plain = "";
    builder.pushStyle({ ...style, fontFeatures: [...set] });
    builder.addText(text[i]!);
    builder.pop();
  }
  if (plain) builder.addText(plain);
  builder.pop();
}
