// DigitalKhatt's justification rules for New Madina, ported from just.service.ts
// (MIT) in DigitalKhatt/digitalkhatt-js at be4e771:
// apps/site-angular/src/app/components/hbmedina/just.service.ts, the functions
// justifyLine and applyExperimentalJust calls. The font's stretched letters are
// chosen with feature values on single characters: cv01/cv02 lengthen a joining
// pair (cv10–cv18 pick a decomposed form for some pairs), cv01 alone takes a
// wider final letter, cv03 a stretched kaf. The order of the steps, the limits
// and the forbidden pairs are DigitalKhatt's.
import type { CharFeatures, Feature, Shaper, Words } from "./measure.ts";

export type Line = {
  /** The line's words joined by single spaces. */
  text: string;
  /** Features by character index in `text`. */
  features: CharFeatures;
  /** The gap after each word but the last: a space and the kerning between the two words, for words drawn one by one. */
  spaces: number[];
  /** Width of the words and spaces together. */
  width: number;
  /** Whether the line fills the width it was justified to. */
  justified: boolean;
};

const RIGHT_NO_JOIN = "آاٱأإدذرزوؤءة";
const BASES = new Set(RIGHT_NO_JOIN + "بتثجحخسشصضطظعغفقكلمنهيئى");
const HAMZA = "ء";
const FINAL_ASCENDANT = "آادذٱأإكلهة";
const FATHA = "\u064E";
const SHADDA = "\u0651";

/** Letters a kashida can leave from (the right letter of a pair). */
const R = "بتثنيئجحخسشصضطظعغفقمه";
/** Letters other than reh and zain a kashida can reach (the left letter of a pair). */
const L = "ئبتثنيجحخطظعغفقةلم";

// Each pattern's first group is the text before the pair it finds, so a match's
// pair starts at index + group 1's length. Hermes has no RegExp match indices.
const BEH = /^(.+)[بتثنيسشصض][بتثنيم].+$/gu;
const FINAL = new RegExp(`^(.*)[${R}][${FINAL_ASCENDANT}]$`, "gu");
const REH = new RegExp(`(.*)[${R}][رز]`, "gu");
const OTHER = new RegExp(`(.*)[${R}][${L}]`, "gu");

type Stretch = "beh" | "final" | "other" | "kaf" | "secondOtherSubword" | "secondSameSubword";

const PAIRS: Record<Stretch, RegExp[]> = {
  beh: [BEH],
  final: [FINAL],
  other: [REH, OTHER],
  kaf: [/^(.*)ك./gu],
  secondOtherSubword: [BEH, FINAL, REH, OTHER],
  secondSameSubword: [
    BEH,
    new RegExp(`()[${R}][${FINAL_ASCENDANT}]$`, "gu"),
    new RegExp(`()[${R}][رز]`, "gu"),
    new RegExp(`()[${R}][${L}]`, "gu"),
  ],
};

type Result = "unchanged" | "stretched" | "overflow" | "forbidden";

/** A run of joined letters: its base letters and their indexes in the word. */
type Subword = { base: string; at: number[] };

type Word = {
  text: string;
  /** Index of the word's first character in the line. */
  start: number;
  subwords: Subword[];
  /** Its width: the shaper's, with its features, from its first stretch on; till then the one it came with. */
  width: number;
  shaped: boolean;
  /** The pair each kind of kashida stretched: subword and index in its base. */
  kashidas: Map<Stretch, [number, number]>;
};

type State = {
  text: string;
  words: Word[];
  features: Map<number, Feature[]>;
  width: number;
  desired: number;
  shaper: Shaper;
};

const STEPS: ((state: State) => boolean)[] = [
  (s) => kashidas(s, "beh", 2),
  (s) => alternates(s, "بتثكن", 2),
  (s) => kashidas(s, "final", 3),
  (s) => kashidas(s, "other", 2),
  (s) => alternates(s, "ىصضسشفقيئ", 2),
  (s) => kashidas(s, "kaf", 1),
  (s) => kashidas(s, "beh", 1),
  (s) => alternates(s, "بتثكن", 1),
  (s) => kashidas(s, "final", 1),
  (s) => kashidas(s, "other", 1),
  (s) => alternates(s, "ىصضسشفقيئ", 1),
  (s) => alternates(s, "بتثكن", 2),
  (s) => alternates(s, "ىصضسشفقيئبتثكن", 2),
  (s) => kashidas(s, "beh", 1),
  (s) => kashidas(s, "final", 1),
  (s) => kashidas(s, "other", 1),
  (s) => alternates(s, "ىصضسشفقيئبتثكن", 2),
  (s) => kashidas(s, "secondOtherSubword", 2),
  (s) => kashidas(s, "secondSameSubword", 2),
];

/**
 * Justifies words `start` to `end` to `width`: the gaps first widen by up to a
 * space each, then letters stretch, then the gaps share what is left. The
 * words must fit at their natural spacing, as `breakLines` gives them.
 */
export function justifyLine(words: Words, start: number, end: number, width: number, shaper: Shaper): Line {
  const natural = naturalLine(words, start, end);
  const count = end - start - 1;
  if (natural.width >= width || count === 0) return natural;
  const state: State = { text: natural.text, words: [], features: new Map(), width: natural.width, desired: width, shaper };
  for (let i = start, at = 0; i < end; at += words.text[i]!.length + 1, i++) {
    const text = words.text[i]!;
    state.words.push({ text, start: at, subwords: subwords(text), width: words.widths[i]!, shaped: false, kashidas: new Map() });
  }
  // DigitalKhatt caps this first widening at min(0.1 em, space); New Madina's space is 0.1 em.
  state.width += Math.min(width - state.width, words.space * count);
  if (state.width < width) STEPS.some((step) => step(state));
  const wordsWidth = state.words.reduce((sum, word) => sum + word.width, 0);
  const gapsWidth = natural.spaces.reduce((sum, gap) => sum + gap, 0);
  const extra = (width - wordsWidth - gapsWidth) / count;
  return { text: natural.text, features: state.features, spaces: natural.spaces.map((gap) => gap + extra), width, justified: true };
}

/** Words `start` to `end` at their natural width and spacing, as an ayah's last line is set. */
export function naturalLine(words: Words, start: number, end: number): Line {
  const spaces = words.gaps.slice(start, end - 1);
  const width = words.widths.slice(start, end).reduce((sum, w) => sum + w, 0) + spaces.reduce((sum, gap) => sum + gap, 0);
  return { text: words.text.slice(start, end).join(" "), features: new Map(), spaces, width, justified: false };
}

function subwords(word: string): Subword[] {
  const result: Subword[] = [{ base: "", at: [] }];
  for (let i = 0; i < word.length; i++) {
    const char = word[i]!;
    if (!BASES.has(char)) continue;
    if (char === HAMZA) result.push({ base: "", at: [] });
    const subword = result[result.length - 1]!;
    subword.base += char;
    subword.at.push(i);
    if (char !== HAMZA && RIGHT_NO_JOIN.includes(char)) result.push({ base: "", at: [] });
  }
  return result;
}

/** Stretches one pair of each word per level, the last subword first; true once the line would overflow. */
function kashidas(state: State, type: Stretch, levels: number): boolean {
  const matches = state.words.map((word) =>
    word.subwords.map((subword) =>
      PAIRS[type].flatMap((pattern) => [...subword.base.matchAll(pattern)].map((m) => m.index + m[1]!.length)),
    ),
  );
  for (let level = 0; level < levels; level++) {
    for (let w = 0; w < state.words.length; w++) {
      const word = state.words[w]!;
      const beh = word.kashidas.get("beh");
      const final = word.kashidas.get("final");
      const other = word.kashidas.get("other");
      const secondOther = word.kashidas.get("secondOtherSubword");
      if (type === "beh" && (final || other)) continue;
      if (type === "final" && (beh || other)) continue;
      if (type === "other" && (beh || final)) continue;
      const first = beh ?? final ?? other;
      let done = false;
      for (let s = word.subwords.length - 1; s >= 0 && !done; s--) {
        for (const pair of matches[w]![s]!) {
          if (type === "secondOtherSubword" && first?.[0] === s) continue;
          if (
            type === "secondSameSubword" &&
            ((first?.[0] === s && first[1] === pair) || (secondOther?.[0] === s && secondOther[1] === pair))
          )
            continue;
          const result = type === "kaf" ? kaf(state, w, s, pair) : kashida(state, w, s, pair);
          if (result === "overflow") return true;
          if (result === "forbidden") continue;
          if (result === "stretched") word.kashidas.set(type, [s, pair]);
          done = true;
          break;
        }
      }
    }
  }
  return false;
}

const ALTERNATES = new Map<string, RegExp>();

/** Widens the last letter of a subword when it is one of `letters`, one step per level. */
function alternates(state: State, letters: string, levels: number): boolean {
  let pattern = ALTERNATES.get(letters);
  if (!pattern) ALTERNATES.set(letters, (pattern = new RegExp(`^(.*)[${letters}]$`, "u")));
  const found = state.words.map((word) => word.subwords.map((subword) => pattern.exec(subword.base)?.[1]!.length));
  for (let level = 0; level < levels; level++) {
    for (let w = 0; w < state.words.length; w++) {
      const word = state.words[w]!;
      for (let s = word.subwords.length - 1; s >= 0; s--) {
        const letter = found[w]![s];
        if (letter === undefined) continue;
        const result = alternate(state, w, word.start + word.subwords[s]!.at[letter]!);
        if (result === "overflow") return true;
        if (result !== "forbidden") break;
      }
    }
  }
  return false;
}

function kashida(state: State, w: number, s: number, pair: number): Result {
  const word = state.words[w]!;
  const subword = word.subwords[s]!;
  const firstAt = subword.at[pair]!;
  const secondAt = subword.at[pair + 1]!;
  const firstIndex = word.start + firstAt;
  const secondIndex = word.start + secondAt;
  const firstPrev = state.features.get(firstIndex);
  if (value(state.features.get(secondIndex), "cv01")) return "forbidden";

  const right = word.text[firstAt]!;
  const left = word.text[secondAt]!;
  const startsSubword = subword.at[0] === firstAt;
  const endsSubword = subword.at[subword.at.length - 1] === secondAt;
  if (left === "ق" && endsSubword) return "forbidden";
  if (right === "ل" && (has("كدذة", left) || (left === "ه" && endsSubword))) return "forbidden";
  if (has("ئبتثنيى", right) && !startsSubword && has("رز", left)) return "forbidden";

  const cv01 = Math.min(value(firstPrev, "cv01") + 1, 6);
  const firstSet: Feature[] = [{ name: "cv01", value: cv01 }];
  if (has("بتثنيئ", right)) firstSet.push({ name: "cv10", value: 1 });
  const secondSet: Feature[] = [];
  const decomposed = decomposition(right, left, subword, startsSubword, endsSubword, secondAt);
  if (decomposed) {
    firstSet.push({ name: decomposed, value: 1 });
    secondSet.push({ name: decomposed, value: 1 });
  }
  secondSet.push({ name: "cv02", value: has(FINAL_ASCENDANT, left) && endsSubword ? cv01 : 2 * cv01 });

  const features = new Map(state.features);
  features.set(firstIndex, merge(firstPrev, firstSet));
  features.set(secondIndex, secondSet);
  return tryFeatures(state, w, features);
}

/** The feature that draws `right` and `left` in a decomposed form, if any. */
function decomposition(right: string, left: string, subword: Subword, startsSubword: boolean, endsSubword: boolean, secondAt: number) {
  if (right === "ه" && left === "م" && endsSubword) return "cv11";
  if (startsSubword && has("جحخ", left)) {
    if (has("بتثنيئ", right)) return "cv12";
    if (right === "م") return "cv13";
    if (has("فق", right)) return "cv14";
    if (right === "ل") return "cv15";
  }
  if (has("عغ", right) && startsSubword && (has("آادذٱأإل", left) || (has("بتثنيئ", left) && has("سش", subword.base[2])))) return "cv16";
  if (has("جحخ", right)) {
    if (
      has("آادذٱأإل", left) ||
      (has("هة", left) && endsSubword) ||
      (has("بتثنيئ", left) && subword.at[subword.at.length - 2] === secondAt && has("رزن", subword.base[subword.base.length - 1]))
    )
      return "cv16";
    if (startsSubword && left === "م") return "cv18";
    return undefined;
  }
  if (has("سشصض", right) && has("رز", left)) return "cv17";
  return undefined;
}

function kaf(state: State, w: number, s: number, pair: number): Result {
  const word = state.words[w]!;
  const subword = word.subwords[s]!;
  const firstIndex = word.start + subword.at[pair]!;
  const secondIndex = word.start + subword.at[pair + 1]!;
  const features = new Map(state.features);
  features.set(firstIndex, merge(features.get(firstIndex), [{ name: "cv03", value: 1 }]));
  const second = merge(features.get(secondIndex), [{ name: "cv03", value: 1 }]);
  features.set(secondIndex, second);
  setFatha(state.text, features, firstIndex, value(second, "cv01"));
  return tryFeatures(state, w, features);
}

function alternate(state: State, w: number, index: number): Result {
  const prev = state.features.get(index);
  if (value(prev, "cv02")) return "forbidden";
  const cv01 = Math.min(value(prev, "cv01") + 1, 12);
  const features = new Map(state.features);
  features.set(index, merge(prev, [{ name: "cv01", value: cv01 }]));
  setFatha(state.text, features, index, cv01);
  return tryFeatures(state, w, features);
}

/** A fatha on a stretched letter (after its shadda, if any) widens with it. */
function setFatha(text: string, features: Map<number, Feature[]>, index: number, cv01: number) {
  const fatha = text[index + 1] === FATHA ? index + 1 : text[index + 1] === SHADDA && text[index + 2] === FATHA ? index + 2 : undefined;
  if (fatha !== undefined) features.set(fatha, [{ name: "cv01", value: 1 + Math.floor(cv01 / 3) }]);
}

/** Keeps `features` if the reshaped word changes width and the line stays short of the width it is justified to. */
function tryFeatures(state: State, w: number, features: Map<number, Feature[]>): Result {
  const word = state.words[w]!;
  if (!word.shaped) {
    // The width a word comes with can be another engine's (the text's kept widths are HarfBuzz's), a hair off the
    // shaper's: a stretch is told from the shaper's own, or one that changes nothing would count as a stretch.
    const own = state.shaper.width(word.text);
    state.width += own - word.width;
    word.width = own;
    word.shaped = true;
  }
  const own = new Map<number, Feature[]>();
  for (let i = 0; i < word.text.length; i++) {
    const set = features.get(word.start + i);
    if (set) own.set(i, set);
  }
  const width = state.shaper.width(word.text, own);
  const diff = width - word.width;
  if (diff !== 0 && state.width + diff < state.desired) {
    state.width += diff;
    word.width = width;
    state.features = features;
    return "stretched";
  }
  return diff === 0 ? "unchanged" : "overflow";
}

function merge(prev: readonly Feature[] | undefined, set: readonly Feature[]): Feature[] {
  const merged = (prev ?? []).map((feature) => ({ ...feature }));
  for (const feature of set) {
    const existing = merged.find((f) => f.name === feature.name);
    if (existing) existing.value = feature.value;
    else merged.push({ ...feature });
  }
  return merged;
}

function value(features: readonly Feature[] | undefined, name: string): number {
  return features?.find((feature) => feature.name === name)?.value ?? 0;
}

function has(letters: string, char: string | undefined): boolean {
  return char !== undefined && letters.includes(char);
}
