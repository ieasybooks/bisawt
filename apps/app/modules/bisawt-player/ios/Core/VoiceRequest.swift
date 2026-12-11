// What a spoken request names, as Siri passes it with no JavaScript running: a surah, a reciter, or both, by
// their names in the catalog and surahs.json, in either language, folded as packages/quran/src/search.ts folds
// them. The screens' search does more (half-typed words, the search spellings, styles); this is only as much as
// the car's first test needed.
import Foundation

struct VoiceRequest: Equatable, Sendable {
  var surah: Int?
  var reciter: String?
}

/// The surah and the reciter `text` names in whole words, each by the longest run of its words that is a name or
/// part of one: «سورة الكهف بصوت مشاري العفاسي», "Surah Al-Kahf by Mishary Alafasy", "18", "Alafasy". Where both
/// would take the same words, the longer name takes them («علي جابر» is the reciter, not Ali 'Imran), the surah's on a
/// tie, and the other is looked for around it. Of reciters named alike, the first in the catalog's order.
func voiceRequest(_ text: String, surahs: [Surah], reciters: [Reciter]) -> VoiceRequest {
  let query = words(text)
  if query.count == 1, let number = Int(query[0]), (1...surahCount).contains(number) { return VoiceRequest(surah: number) }
  let surahKeys = surahs.map { keys([$0.ar, $0.en]) }
  let reciterKeys = reciters.map { keys([$0.name.ar, $0.name.en]) }
  typealias Found = (index: Int, run: Range<Int>)
  // The longest run of words in `parts` that names one of `names`, the first such run, and which one it names.
  func longest(_ names: [Set<String>], in parts: [ArraySlice<String>]) -> Found? {
    var best: Found?
    for words in parts where words.count > best?.run.count ?? 0 {
      search: for length in stride(from: words.count, to: best?.run.count ?? 0, by: -1) {
        for start in words.startIndex...(words.endIndex - length) {
          let key = squeeze(words[start..<start + length].joined())
          if let index = names.firstIndex(where: { $0.contains(key) }) {
            best = (index, start..<start + length)
            break search
          }
        }
      }
    }
    return best
  }
  let around = { (run: Range<Int>) in [query[..<run.lowerBound], query[run.upperBound...]] }
  var surah = longest(surahKeys, in: [query[...]])
  var reciter = longest(reciterKeys, in: [query[...]])
  if let s = surah, let r = reciter, s.run.overlaps(r.run) {
    if r.run.count > s.run.count { surah = longest(surahKeys, in: around(r.run)) } else { reciter = longest(reciterKeys, in: around(s.run)) }
  }
  return VoiceRequest(surah: surah.map { $0.index + 1 }, reciter: reciter.map { reciters[$0.index].id })
}

/// Words a request carries around a name, as search.ts's NOISE.
private let noise: Set<String> = [
  "surah", "sura", "surat", "soorah", "soora", "by", "sheikh", "shaikh", "shaykh", "qari",
  "سوره", "بصوت", "الشيخ", "شيخ", "القاري", "قاري",
]
private let articles: Set<String> = ["al", "el", "an", "ar", "as", "ash", "at", "ath", "ad", "adh", "az", "ال"]

/// Every run of a name's words, joined: the keys it is found by.
private func keys(_ names: [String]) -> Set<String> {
  var keys = Set<String>()
  for name in names {
    let name = words(name)
    for i in name.indices { for j in i..<name.count { keys.insert(squeeze(name[i...j].joined())) } }
  }
  return keys
}

/// A text's words, folded, without the noise and the articles, as search.ts's `words` for a whole word.
private func words(_ text: String) -> [String] {
  fold(text).split { !$0.isLetter && !$0.isNumber }.map(String.init).compactMap { word in
    if noise.contains(word) || articles.contains(word) { return nil }
    // An article written onto its word: Alafasy, Elkahf, الكهف.
    let latin = word.allSatisfy { $0.isASCII && $0.isLetter }
    if latin, word.count >= 5, word.hasPrefix("al") || word.hasPrefix("el") { return swapped(String(word.dropFirst(2))) }
    if word.hasPrefix("ال"), word.count >= 4 { return String(word.dropFirst(2)) }
    return word.allSatisfy(\.isASCII) ? swapped(word) : word
  }
}

/// Lower case, without marks, apostrophes, tatweel or hamza, with each Arabic letter's other forms as one and Latin
/// digits, as search.ts's `fold`.
private func fold(_ text: String) -> String {
  var folded = String.UnicodeScalarView()
  for scalar in text.decomposedStringWithCompatibilityMapping.lowercased().unicodeScalars {
    switch scalar.properties.generalCategory {
    case .nonspacingMark, .spacingMark, .enclosingMark: continue
    default: break
    }
    switch scalar.value {
    case 0x640, 0x6E5, 0x6E6, 0x621, 0x27, 0x60, 0x2019, 0x2018, 0xB4, 0x2BF, 0x2BE, 0x2BC, 0x2BB: continue
    case 0x671: folded.append("ا")
    case 0x649, 0x6CC: folded.append("ي")
    case 0x6A9: folded.append("ك")
    case 0x629, 0x6D5: folded.append("ه")
    case 0x660...0x669: folded.append(Unicode.Scalar(scalar.value - 0x660 + 0x30)!)
    case 0x6F0...0x6F9: folded.append(Unicode.Scalar(scalar.value - 0x6F0 + 0x30)!)
    default: folded.append(scalar)
    }
  }
  return String(folded)
}

/// Latin vowels as people swap them in Arabic names, q as k, and a final h after a vowel dropped, as search.ts's
/// `latin`.
private func swapped(_ word: String) -> String {
  let swaps: [Character: Character] = ["q": "k", "e": "i", "o": "u", "y": "i", "w": "u"]
  let swapped = String(word.map { swaps[$0] ?? $0 })
  guard swapped.last == "h", let before = swapped.dropLast().last, "aiu".contains(before) else { return swapped }
  return String(swapped.dropLast())
}

/// Doubled letters as one, as search.ts's `squeeze`.
private func squeeze(_ key: String) -> String {
  var rest = key
  for pair in ["sh", "th", "dh", "kh", "gh"] { rest = rest.replacingOccurrences(of: pair + pair, with: pair) }
  var squeezed = ""
  for character in rest where character != squeezed.last { squeezed.append(character) }
  return squeezed
}
