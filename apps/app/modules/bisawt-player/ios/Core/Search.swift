// The search: surahs and reciters, found by number or by name in any common spelling, Arabic or English, while the
// name is still being typed. A port of packages/quran/src/search.ts, step for step, so that Siri and the car find what
// the screens do; every search runs packages/quran/src/search.json, which holds them to the same answers. On top of it,
// `asked`: what a request said to Siri or the car's assistant asks to play. See docs/quran.md.
import Foundation

/// What a search finds: a surah and a reciter together, a surah, or a reciter.
enum Match: Hashable, Sendable {
  case pair(surah: Int, reciter: String)
  case surah(Int)
  case reciter(String)
}

/// How well a query fits a name, best first: all of it, some of its words, the start of it, or the start of a later
/// word in it.
private enum Quality {
  static let all = 4
  static let words = 3
  static let start = 2
  static let later = 1
}

/// Words that say a surah's name comes next: «سورة الكهف», "Surah Al-Kahf".
private let surahWords: Set<String> = ["surah", "sura", "surat", "soorah", "soora", "سوره"]
/// Words a query may carry around a name: «سورة الكهف», "Kahf by Alafasy", «بصوت العفاسي».
private let noise = surahWords.union(["by", "sheikh", "shaikh", "shaykh", "qari", "بصوت", "الشيخ", "شيخ", "القاري", "قاري"])
private let articles: Set<String> = ["al", "el", "an", "ar", "as", "ash", "at", "ath", "ad", "adh", "az", "ال"]

/// A folded word. `typed` is the same but for the query's last word, which may be half typed: it keeps a final h that
/// `text` drops (Kah, on the way to Kahf). `afterSurah`: it is said right after «سورة» or "surah", or after an article
/// that is, so a surah's name starts with it.
private struct Word {
  var text: String
  var typed: String
  var article: Bool
  var afterSurah = false
}

/// How well an exact and a prefix match of a key count.
private struct Fit {
  var exact = 0
  var prefix = 0
}

/// The keys a name is found by, each with how well an exact and a prefix match count.
private typealias Keys = [String: Fit]

private struct Scored<T> {
  let what: T
  let quality: Int
}

/// `words`: how many of the query's words the match was found by, where it was found by a part of the query.
private struct Ranked {
  let match: Match
  let quality: Int
  var words: Int?
}

/// Lower case, without marks, apostrophes, tatweel or hamza.
private func unmarked(_ text: String) -> String {
  var kept = String.UnicodeScalarView()
  for scalar in text.decomposedStringWithCompatibilityMapping.lowercased().unicodeScalars {
    switch scalar.properties.generalCategory {
    case .nonspacingMark, .spacingMark, .enclosingMark: continue
    default: break
    }
    switch scalar.value {
    case 0x640, 0x6E5, 0x6E6, 0x621, 0x27, 0x60, 0x2019, 0x2018, 0xB4, 0x2BF, 0x2BE, 0x2BC, 0x2BB: continue
    default: kept.append(scalar)
    }
  }
  return String(kept)
}

/// Unmarked, with each letter's other forms as one (ا for أ إ آ ٱ, ي for ى, ه for ة) and Latin digits.
private func fold(_ text: String) -> String {
  string(
    unmarked(text).unicodeScalars.map { scalar in
      switch scalar.value {
      case 0x671: "ا"
      case 0x649, 0x6CC: "ي"
      case 0x6A9: "ك"
      case 0x629, 0x6D5: "ه"
      case 0x660...0x669: Unicode.Scalar(scalar.value - 0x660 + 0x30)!
      case 0x6F0...0x6F9: Unicode.Scalar(scalar.value - 0x6F0 + 0x30)!
      default: scalar
      }
    })
}

/// \p{L}, as the TypeScript's expressions mean it.
private func isLetter(_ scalar: Unicode.Scalar) -> Bool {
  switch scalar.properties.generalCategory {
  case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter: return true
  default: return false
  }
}

/// \p{N}.
private func isNumber(_ scalar: Unicode.Scalar) -> Bool {
  switch scalar.properties.generalCategory {
  case .decimalNumber, .letterNumber, .otherNumber: return true
  default: return false
  }
}

private func isLowerLatin(_ scalar: Unicode.Scalar) -> Bool { ("a"..."z").contains(scalar) }

private func string(_ scalars: some Sequence<Unicode.Scalar>) -> String { String(String.UnicodeScalarView(scalars)) }

/// Latin vowels as people swap them in Arabic names (Yaseen, Yasin; Hood, Hud; Quraysh, Quraish; Kawthar, Kauthar), q
/// as k, and a final h after a vowel dropped (Baqarah, Baqara). Doubled letters are squeezed after joining.
private func vowels(_ word: String) -> String {
  string(
    word.unicodeScalars.map { scalar in
      switch scalar {
      case "q": "k"
      case "e": "i"
      case "o": "u"
      case "y": "i"
      case "w": "u"
      default: scalar
      }
    })
}

private func latin(_ word: String) -> String {
  let swapped = Array(vowels(word).unicodeScalars)
  guard swapped.count >= 2, swapped.last == "h", "aiu".unicodeScalars.contains(swapped[swapped.count - 2]) else { return string(swapped) }
  return string(swapped.dropLast())
}

/// An article written onto its word: Alafasy, Elkahf, الكهف.
private func gluedArticle(_ word: String) -> (article: String, rest: String)? {
  let scalars = Array(word.unicodeScalars)
  guard scalars.count > 2 else { return nil }
  let article = string(scalars[..<2])
  let rest = scalars[2...]
  if article == "al" || article == "el", rest.count >= 3, rest.allSatisfy(isLowerLatin) { return (article, string(rest)) }
  if article == "ال", rest.count >= 2, rest.allSatisfy(isLetter) { return (article, string(rest)) }
  return nil
}

/// A text's words, folded, without the noise, each article a word of its own. `typing`: the text is a query, whose
/// last word may be half typed.
private func words(_ text: String, typing: Bool = false) -> [Word] {
  var all: [String] = []
  var current = String.UnicodeScalarView()
  for scalar in fold(text).unicodeScalars {
    if isLetter(scalar) || isNumber(scalar) {
      current.append(scalar)
    } else if !current.isEmpty {
      all.append(String(current))
      current = String.UnicodeScalarView()
    }
  }
  if !current.isEmpty { all.append(String(current)) }
  // Each word, and whether it is said right after «سورة» or "surah", or after an article that is.
  var found: [(word: String, afterSurah: Bool)] = []
  var afterSurah = false
  for word in all {
    if noise.contains(word) {
      afterSurah = surahWords.contains(word)
    } else {
      found.append((word, afterSurah))
      afterSurah = afterSurah && articles.contains(word)
    }
  }
  return found.enumerated().flatMap { i, said -> [Word] in
    let word = said.word
    if articles.contains(word) { return [Word(text: word, typed: word, article: true)] }
    let glued = gluedArticle(word)
    let rest = glued?.rest ?? word
    let isLatin = rest.unicodeScalars.contains(where: isLowerLatin)
    let text = isLatin ? latin(rest) : rest
    let plain = Word(
      text: text, typed: isLatin && typing && i == found.count - 1 ? vowels(rest) : text, article: false, afterSurah: said.afterSurah)
    guard let glued else { return [plain] }
    return [Word(text: glued.article, typed: glued.article, article: true), plain]
  }
}

/// Words three ways: their articles as written, each Latin one as "al", and none.
private func forms(_ name: [Word]) -> [[Word]] {
  [
    name,
    name.map { $0.article && $0.text.unicodeScalars.contains(where: isLowerLatin) ? Word(text: "al", typed: "al", article: true) : $0 },
    name.filter { !$0.article },
  ]
}

/// A doubled sh, th, dh, kh or gh as one, then any letter written more than once in a row as one.
private func squeeze(_ key: String) -> String {
  let scalars = Array(key.unicodeScalars)
  var pairs: [Unicode.Scalar] = []
  var i = 0
  while i < scalars.count {
    if i + 3 < scalars.count, "stdkg".unicodeScalars.contains(scalars[i]), scalars[i + 1] == "h", scalars[i + 2] == scalars[i], scalars[i + 3] == "h" {
      pairs += scalars[i...i + 1]
      i += 4
    } else {
      pairs.append(scalars[i])
      i += 1
    }
  }
  var squeezed = String.UnicodeScalarView()
  for scalar in pairs where scalar != squeezed.last { squeezed.append(scalar) }
  return String(squeezed)
}

private func join(_ name: some Collection<Word>, typed: Bool = false) -> String {
  squeeze(name.map { typed ? $0.typed : $0.text }.joined())
}

/// Every run of a name's words that doesn't end on an article, in each form.
private func keysOf(_ names: [String]) -> Keys {
  var keys = Keys()
  for name in names {
    for form in forms(words(name)) {
      for i in form.indices {
        for j in i..<form.count where !form[j].article {
          let key = join(form[i...j])
          var fit = keys[key] ?? Fit()
          fit.exact = max(fit.exact, i == 0 && j == form.count - 1 ? Quality.all : Quality.words)
          fit.prefix = max(fit.prefix, i == 0 ? Quality.start : Quality.later)
          keys[key] = fit
        }
      }
    }
  }
  return keys
}

/// How well the query's keys, whole or as typed so far, fit a name's.
private func quality(_ whole: Set<String>, _ typed: Set<String>, _ keys: Keys) -> Int {
  var best = 0
  for (key, fit) in keys {
    if whole.contains(key) {
      best = max(best, fit.exact)
    } else if typed.contains(where: { key.unicodeScalars.starts(with: $0.unicodeScalars) }) {
      best = max(best, fit.prefix)
    }
  }
  return best
}

/// The names a search finds, worked out once for a catalog: each surah's and each reciter's keys, from their names and
/// the spellings no folding reaches, packages/quran/src/surah-spellings.json and reciter-spellings.json, given as their
/// JSON.
struct Names: Sendable {
  /// The reciters, in the app's order.
  let reciters: [Reciter]
  fileprivate let surahCount: Int
  fileprivate let surahKeys: [Keys]
  fileprivate let reciterKeys: [Keys]
  fileprivate let listed: [String: Int]
  /// The style each of its words asks for: «مجود», murattal.
  fileprivate let styleWords: [String: String]

  init(surahs: [Surah], reciters: [Reciter], surahSpellings: Data, reciterSpellings: Data) throws {
    struct Spellings: Decodable {
      let styles: [String: [String]]
      let reciters: [String: [String]]
    }
    let bySurah = try JSONDecoder().decode([String: [String]].self, from: surahSpellings)
    let spellings = try JSONDecoder().decode(Spellings.self, from: reciterSpellings)
    self.reciters = reciters
    surahCount = surahs.count
    surahKeys = surahs.enumerated().map { i, surah in keysOf([surah.ar, surah.en] + (bySurah["\(i + 1)"] ?? [])) }
    reciterKeys = reciters.map { keysOf([$0.name.ar, $0.name.en] + (spellings.reciters[$0.id] ?? [])) }
    listed = Dictionary(reciters.enumerated().map { ($1.id, $0) }) { _, last in last }
    styleWords = Dictionary(
      spellings.styles.flatMap { style, spelled in spelled.flatMap { words($0) }.filter { !$0.article }.map { (squeeze($0.text), style) } }
    ) { _, last in last }
  }

  /// Whether a reciter has the recordings `styles` ask for: any, where they ask for none.
  fileprivate func recites(_ id: String, in styles: Set<String>) -> Bool {
    styles.isEmpty || styles.contains(reciters[listed[id]!].style.rawValue)
  }
}

private struct Found {
  var surahs: [Scored<Int>] = []
  var reciters: [Scored<String>] = []
}

/// The surahs and reciters some of the query's words name.
private func find(_ query: some Collection<Word>, _ names: Names) -> Found {
  var found = Found()
  let text = query.count == 1 ? query.first!.text : ""
  if !text.isEmpty, text.unicodeScalars.allSatisfy({ ("0"..."9").contains($0) }) {
    if let surah = Int(text), surah >= 1, surah <= names.surahCount { found.surahs.append(Scored(what: surah, quality: Quality.all)) }
    return found
  }
  let ways = forms(Array(query))
  let whole = Set(ways.map { join($0) }.filter { !$0.isEmpty })
  let typed = Set(ways.map { join($0, typed: true) }.filter { !$0.isEmpty })
  guard !whole.isEmpty else { return found }
  for (i, keys) in names.surahKeys.enumerated() {
    let fit = quality(whole, typed, keys)
    if fit > 0 { found.surahs.append(Scored(what: i + 1, quality: fit)) }
  }
  for (i, keys) in names.reciterKeys.enumerated() {
    let fit = quality(whole, typed, keys)
    if fit > 0 { found.reciters.append(Scored(what: names.reciters[i].id, quality: fit)) }
  }
  return found
}

/// A style («مجود», murattal) keeps that style's reciters, so «الحصري مجود» is the mujawwad recording: the words apart
/// from the style words and their articles, and the styles those ask for.
private func styled(_ given: [Word], _ names: Names) -> (words: [Word], styles: Set<String>) {
  func styleAt(_ i: Int) -> String? { names.styleWords[squeeze(i < given.count ? given[i].text : "")] }
  let words = given.indices.filter { i in styleAt(i) == nil && !(given[i].article && styleAt(i + 1) != nil) }.map { given[$0] }
  return (words, Set(given.indices.compactMap(styleAt)))
}

/// Best match first. An empty query gives no matches.
func search(_ query: String, in names: Names) -> [Match] {
  let (all, styles) = styled(words(query, typing: true), names)
  if all.isEmpty { return names.reciters.filter { styles.contains($0.style.rawValue) }.map { .reciter($0.id) } }
  let listed = names.listed
  func inStyle(_ match: Match) -> Bool {
    switch match {
    case .surah: true
    case .pair(_, let reciter), .reciter(let reciter): names.recites(reciter, in: styles)
    }
  }
  // Equally good matches: surahs in order, each with its reciters in the list's order, then the reciters.
  func place(_ match: Match) -> (Int, Int) {
    switch match {
    case .reciter(let reciter): (names.surahCount + 1, listed[reciter]!)
    case .surah(let surah): (surah, -1)
    case .pair(let surah, let reciter): (surah, listed[reciter]!)
    }
  }
  // Of two names that parts of a query fit as well, the one the longer part fits comes first: "Abdul Rashid" of "Abdul
  // Rashid Ali Sufi" names Sufi, where "Abdul" alone is a word of Abdul Basit's name too.
  func longer(_ a: Ranked, _ b: Ranked) -> Int {
    switch (a.match, b.match) {
    case (.pair, .pair), (.surah, .surah), (.reciter, .reciter): (b.words ?? 0) - (a.words ?? 0)
    default: 0
    }
  }
  func best(_ a: Ranked, _ b: Ranked) -> Bool {
    let (pa, pb) = (place(a.match), place(b.match))
    return ([b.quality - a.quality, longer(a, b), pa.0 - pb.0, pa.1 - pb.1].first { $0 != 0 } ?? 0) < 0
  }
  func singles(_ found: Found, _ words: Int? = nil) -> [Ranked] {
    found.surahs.map { Ranked(match: .surah($0.what), quality: $0.quality, words: words) }
      + found.reciters.map { Ranked(match: .reciter($0.what), quality: $0.quality, words: words) }
  }
  func pair(_ s: Scored<Int>, _ r: Scored<String>) -> Ranked {
    Ranked(match: .pair(surah: s.what, reciter: r.what), quality: s.quality + r.quality)
  }

  let whole = singles(find(all, names)).sorted(by: best)
  // The query split in two, either way round, keeping each article with its word. One side must name its surah or
  // reciter in whole words; the other may still be being typed.
  var pairs: [Ranked] = []
  var parts: [Ranked] = []
  for k in 1..<all.count {
    if all[k - 1].article || all[k...].allSatisfy(\.article) { continue }
    let first = find(all[..<k], names)
    let last = find(all[k...], names)
    parts += singles(first, k) + singles(last, all.count - k)
    for s in first.surahs where s.quality >= Quality.words { pairs += last.reciters.map { pair(s, $0) } }
    for r in first.reciters where r.quality >= Quality.words { pairs += last.surahs.map { pair($0, r) } }
  }
  // A query that is a whole name stays first; then the pairs, the rest of what the whole query matches, and what each
  // side matches on its own.
  let ranked =
    whole.filter { $0.quality == Quality.all } + pairs.sorted(by: best) + whole.filter { $0.quality < Quality.all } + parts.sorted(by: best)
  var seen = Set<Match>()
  return ranked.map(\.match).filter { seen.insert($0).inserted && inStyle($0) }
}

/// What a request said to Siri or the car's assistant asks to play, as it passes it on: the surah and the reciter it
/// names, the one in hand (`inHand`) standing in for the one it leaves out. A request with nothing said ("Play Bisawt")
/// plays the one in hand; one whose words name neither asks for nothing (nil). modules/bisawt-player/voice.json holds the
/// cases.
func asked(_ request: String, in names: Names, inHand: Recitation) -> Recitation? {
  let named = spoken(request, in: names)
  if named.surah == nil && named.reciter == nil && !request.allSatisfy(\.isWhitespace) { return nil }
  return Recitation(surah: named.surah ?? inHand.surah, reciter: named.reciter ?? inHand.reciter)
}

/// What a spoken request names: a surah, a reciter, both, or neither (nil).
private struct Spoken {
  var surah: Int?
  var reciter: String?
}

/// A request's own words, which name nothing: those naming the app it is made in («على بصوت», «في تطبيق بصوت», "on
/// Bisawt", "in the Bisawt app"), «على» among them wherever it is («سورة الكهف على الهاتف»). They are left out before
/// the request is folded, which would make «على» «علي», a word of several reciters' names, and so can't join a name's
/// words either: "Nuh on" is Nun.
private let asking: Set<String> = ["على", "في", "تطبيق", "on", "in", "the", "app", "bisawt"]

/// «لِ» before an article writes «لل»: «للدوسري», Al-Dosari's, is «الدوسري» to the names.
private func withoutLi(_ word: String) -> String {
  let scalars = Array(word.unicodeScalars)
  guard scalars.count >= 4, string(scalars[..<2]) == "لل", scalars[2...].allSatisfy(isLetter) else { return word }
  return "ال" + string(scalars[2...])
}

/// What a request said to Siri or the car's assistant names, as it passes it on: "Play Surah Al-Kahf by Mishary
/// Alafasy on Bisawt", «شغّل سورة الكهف بصوت مشاري العفاسي», "Alafasy reciting Yaseen". Its words are found as the
/// search finds them, but whole, as speech has no half-said word, and a surah only by its whole name or its number: the
/// words of its other names («أم القرآن», «هل أتى») are everyday words in a request. Words that name nothing are left
/// out. Of the ways to read the request (a surah, a reciter, or one of each on words apart), the one that accounts for
/// most of its words wins; then the one with the longest name in it, so where two names overlap the longer one wins
/// ("Ibrahim Al-Dosari" is the reciter, not Surah Ibrahim by Yasser Al-Dosari); then the one named best; then the
/// first, a surah before a reciter, each where the request says it first, of reciters named alike the first in the
/// catalog. But a word said right after «سورة» or "surah" is the surah's, so a reciter is found in the rest: "Surah
/// Ibrahim by Al-Dosari" is Ibrahim by Al-Dosari. A style word keeps that style's recording, as in the search.
private func spoken(_ request: String, in names: Names) -> Spoken {
  let kept = unmarked(request).unicodeScalars.split { !isLetter($0) && !isNumber($0) }.map { string($0) }.filter { !asking.contains($0) }
  let (all, styles) = styled(words(kept.map(withoutLi).joined(separator: " ")), names)
  struct Named {
    let match: Match
    let run: ClosedRange<Int>
    let quality: Int
  }
  var surahs: [Named] = []
  var reciters: [Named] = []
  // Every run of the words that keeps each article with its word.
  for i in all.indices where i == 0 || !all[i - 1].article {
    for j in i..<all.count where !all[j].article {
      let found = find(all[i...j], names)
      for s in found.surahs where s.quality == Quality.all { surahs.append(Named(match: .surah(s.what), run: i...j, quality: s.quality)) }
      if all[i...j].contains(where: \.afterSurah) { continue }
      for r in found.reciters where r.quality >= Quality.words && names.recites(r.what, in: styles) {
        reciters.append(Named(match: .reciter(r.what), run: i...j, quality: r.quality))
      }
    }
  }
  let readings = surahs.map { [$0] } + reciters.map { [$0] } + surahs.flatMap { s in reciters.filter { !$0.run.overlaps(s.run) }.map { [s, $0] } }
  func score(_ reading: [Named]) -> [Int] {
    [reading.map(\.run.count).reduce(0, +), reading.map(\.run.count).max()!, reading.map(\.quality).reduce(0, +)]
  }
  var said = Spoken()
  for named in readings.max(by: { score($0).lexicographicallyPrecedes(score($1)) }) ?? [] {
    switch named.match {
    case .surah(let surah): said.surah = surah
    case .reciter(let reciter): said.reciter = reciter
    case .pair: break
    }
  }
  return said
}
