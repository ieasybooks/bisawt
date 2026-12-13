// What the car shows, the same in CarPlay and Android Auto (android/.../core/Car.kt): its
// tabs, Recent once it has a surah, the surahs and the reciters, both in groups, as
// lists of rows made from what the player keeps; and the names the player gives a surah
// it plays, or can't. Both phones run modules/bisawt-player/car.json.
import Foundation

/// What the car's lists are made from, as the player has it.
struct Shelf {
  let english: Bool
  let words: Words
  /// The reciter and the surah in hand, the places and Recent.
  let state: State
  /// In the order they were chosen.
  let favourites: [String]
  /// The catalog's, in its order.
  let reciters: [Reciter]
  let surahs: [Surah]
  /// Whether a reciter's surah can play now, as the rules ask.
  let playable: (_ reciter: String, _ surah: Int) -> Bool
}

/// A row of a list: one that plays a surah in a reciter's voice, or opens the list of its `id`.
struct CarRow: Equatable, Sendable {
  let id: String
  let title: String
  let detail: String?
  let enabled: Bool
  /// The one in hand.
  let current: Bool
  let plays: Recitation?
}

struct CarSection: Equatable, Sendable {
  let title: String?
  let rows: [CarRow]
}

enum CarLists {
  /// Whose rows are the tabs.
  static let root = "root"
  static let recent = "recent"
  static let surahs = "surahs"
  static let reciters = "reciters"
  /// A group of surahs is named by its first: some cars list only 12 rows while driving.
  static let group = "surahs:"
  /// The rows those cars list while driving.
  static let rows = 12
  /// A group of reciters by its place among them, from 1, as which reciters it holds depends on the language.
  static let reciterGroup = "reciters:"
  static let groupSize = 10
}

/// The list the car browses by `id`, in sections, or nil where `id` names none.
func carList(_ id: String, _ shelf: Shelf) -> [CarSection]? {
  func say(_ key: String, _ values: [String: Any] = [:]) -> String { shelf.words.say(key, english: shelf.english, values) }
  let state = shelf.state
  let byId = Dictionary(shelf.reciters.map { ($0.id, $0) }) { first, _ in first }
  let number = { (n: Int) in digits(n, english: shelf.english) }
  let name = { (surah: Int) in shelf.english ? shelf.surahs[surah - 1].en : shelf.surahs[surah - 1].ar }
  let nameOf = { (reciter: Reciter) in shelf.english ? reciter.name.en : reciter.name.ar }
  // A line starts with a capital, as the app's do; its parts are the app's own strings.
  let line = { (parts: [String?]) -> String? in
    let joined = parts.compactMap { $0 }.joined(separator: " · ")
    guard let first = joined.first else { return nil }
    return shelf.english ? first.uppercased() + joined.dropFirst() : joined
  }
  // The surah in hand's place is the ayah being recited, which Now Playing shows; in a row it would change the list with
  // every ayah while the car is driven.
  let place = { (surah: Int) in
    surah == state.surah ? nil : state.places[surah].map { say("fromAyah", ["n": $0]) }
  }
  // A surah in a voice; one that can't play now says so in place of its last part, as the phone dims it.
  let recitation = { (played: Recitation, title: String, current: Bool, parts: [String?]) -> CarRow in
    let playable = shelf.playable(played.reciter, played.surah)
    let detail = playable ? line(parts) : line(parts.dropLast() + [say("needsNet")])
    return CarRow(id: played.id, title: title, detail: detail, enabled: playable, current: current, plays: played)
  }
  let list = { (sections: [(String?, [CarRow])]) in sections.filter { !$0.1.isEmpty }.map { CarSection(title: $0.0, rows: $0.1) } }

  switch id {
  // Recent comes in once it has a surah: empty, it would open the car on nothing but the car's own "No items".
  case CarLists.root:
    let recent = carList(CarLists.recent, shelf)?.isEmpty == false ? [opens(CarLists.recent, say("recent"))] : []
    return list([(nil, recent + [opens(CarLists.surahs, say("surahs")), opens(CarLists.reciters, say("reciters"))])])
  case CarLists.recent:
    return list([
      (
        nil,
        state.recent.compactMap { played in
          guard let reciter = byId[played.reciter] else { return nil }
          let current = played.surah == state.surah && played.reciter == state.reciter
          return recitation(
            played, name(played.surah), current,
            [say("byReciter", ["reciter": nameOf(reciter)]), place(played.surah)])
        }
      )
    ])
  case CarLists.surahs:
    return list([
      (
        nil,
        stride(from: 1, through: surahCount, by: CarLists.groupSize).map { first in
          let last = min(first + CarLists.groupSize - 1, surahCount)
          return opens(CarLists.group + String(first), "\(name(first)) – \(name(last))", "\(number(first))–\(number(last))")
        }
      )
    ])
  case _ where id == CarLists.reciters || id.hasPrefix(CarLists.reciterGroup):
    // Each carries the surah in hand on in his voice, from its place, as the phone's picker does.
    let locale = Locale(identifier: shelf.english ? "en" : "ar")
    let sorted = shelf.reciters.enumerated().sorted { a, b in
      let order = nameOf(a.element).compare(nameOf(b.element), locale: locale)
      return order == .orderedSame ? a.offset < b.offset : order == .orderedAscending
    }.map(\.element)
    let row = { (reciter: Reciter) in
      recitation(
        Recitation(surah: state.surah, reciter: reciter.id), nameOf(reciter), reciter.id == state.reciter,
        [say(reciter.style.rawValue)])
    }
    let groups = reciterGroups(sorted.map(nameOf))
    guard id == CarLists.reciters else {
      guard let n = Int(id.dropFirst(CarLists.reciterGroup.count)), groups.indices.contains(n - 1) else { return nil }
      return list([(nil, sorted[groups[n - 1].reciters].map(row))])
    }
    // Every reciter has his group, favourites too, as the picker lists them again under all the reciters. So the
    // favourites above the groups are only as many as leave every group a row of the 12 some cars list, and the rest
    // are found in their groups.
    let rows = groups.enumerated().map { opens(CarLists.reciterGroup + String($0.offset + 1), $0.element.title) }
    let favoured = sorted.filter { shelf.favourites.contains($0.id) }.prefix(max(0, CarLists.rows - rows.count))
    if favoured.isEmpty { return list([(nil, rows)]) }
    return list([(say("favourites"), favoured.map(row)), (say("allReciters"), rows)])
  default:
    guard id.hasPrefix(CarLists.group), let first = Int(id.dropFirst(CarLists.group.count)),
      (1...surahCount).contains(first), (first - 1) % CarLists.groupSize == 0
    else { return nil }
    return list([
      (
        nil,
        (first...min(first + CarLists.groupSize - 1, surahCount)).map { surah in
          recitation(Recitation(surah: surah, reciter: state.reciter), name(surah), surah == state.surah, [place(surah)])
        }
      )
    ])
  }
}

/// A group of the reciters: where it starts and ends among them, and its name.
private struct ReciterGroup {
  let reciters: ClosedRange<Int>
  let title: String
}

/// The reciters' names, in the order the car lists them, in groups of up to ten, as few as can be: some cars list only
/// 12 rows while driving. A group is named by the first letters of its first and last reciters («أ – ب», "S – Z"), or,
/// where one letter has more than ten, by as many of their words as tell them from their neighbours in the next group
/// («ص – عبد الرحمن», "A – Abdullah"). Of the fewest groups, it takes those with none under five, then the shortest
/// names, then the most even sizes.
private func reciterGroups(_ names: [String]) -> [ReciterGroup] {
  let count = names.count
  // How much of each name tells it from the one before: 0 for its first letter, n for its first n words.
  let apart = names.indices.map { $0 == 0 ? 0 : wordsApart(names[$0 - 1], names[$0]) }
  // The best grouping of the first i names, the fewest groups first, then groups of under five, longer names, uneven
  // sizes; and where its last group starts.
  var best: [(cost: (groups: Int, short: Int, words: Int, squares: Int), start: Int)?] = Array(repeating: nil, count: count + 1)
  best[0] = ((0, 0, 0, 0), 0)
  for end in stride(from: 1, through: count, by: 1) {
    for start in max(0, end - CarLists.groupSize)..<end {
      guard let before = best[start]?.cost else { continue }
      let size = end - start
      let cost = (
        groups: before.groups + 1, short: before.short + max(0, smallGroup - size), words: before.words + apart[start],
        squares: before.squares + size * size
      )
      if let other = best[end]?.cost, !(cost < other) { continue }
      best[end] = (cost, start)
    }
  }
  var groups: [ReciterGroup] = []
  var end = count
  while end > 0 {
    let start = best[end]!.start
    let from = mark(names[start], apart[start])
    let to = mark(names[end - 1], end == count ? 0 : apart[end])
    groups.insert(ReciterGroup(reciters: start...(end - 1), title: from == to ? from : "\(from) – \(to)"), at: 0)
    end = start
  }
  return groups
}

/// A group of fewer is one a reciter is hard to look for in.
private let smallGroup = 5

/// How much of `name` tells it from `before`: 0 when its first letter does, n when its first n words do.
private func wordsApart(_ before: String, _ name: String) -> Int {
  guard letter(before) == letter(name) else { return 0 }
  let a = wordsOf(before)
  let b = wordsOf(name)
  // A reciter's two recordings share a name no word tells apart: parting them costs more than any name that one does.
  return (0..<max(a.count, b.count)).first { $0 >= a.count || $0 >= b.count || a[$0] != b[$0] }.map { $0 + 1 } ?? b.count + 1
}

/// A name's first letter, as the order has it: Arabic's alif in any of its forms is one letter, shown «أ».
private func letter(_ name: String) -> String {
  let first = name.first!
  return "اأإآٱ".contains(first) ? "أ" : first.uppercased()
}

private func wordsOf(_ name: String) -> [String] { name.split(separator: " ", omittingEmptySubsequences: false).map(String.init) }

/// The part of `name` a group's title shows: its first letter for 0, or its first `count` words.
private func mark(_ name: String, _ count: Int) -> String {
  count == 0 ? letter(name) : wordsOf(name).prefix(count).joined(separator: " ")
}

/// The title the lock screen and the car show: the surah's name and the ayah being recited, as CarPlay shows no
/// ayah's text («الكهف، الآية ١٠», "Al-Kahf, ayah 10"), or the name alone before ayah 1.
func nowPlayingTitle(_ surah: Surah, ayah: Int?, english: Bool, words: Words) -> String {
  let name = english ? surah.en : surah.ar
  guard let ayah, ayah >= 1 else { return name }
  return words.say("ayahOfSurah", english: english, ["surah": name, "n": ayah])
}

/// Why a surah can't play now, as Siri and Android Auto say it when asked for one: «تحتاج سورة الملك إلى اتصال
/// بالإنترنت», as the phone's dial says it.
func needsConnection(_ surah: Surah, english: Bool, words: Words) -> String {
  words.say("needsConnection", english: english, ["surah": english ? surah.en : surah.ar])
}

extension Recitation {
  /// Its media ID, as the car's rows, the phone's Now Playing and Siri name it: "<reciter>/<surah>".
  var id: String { "\(reciter)/\(surah)" }

  /// The recitation a media ID names, nil for one that names a list or a surah the Quran hasn't.
  init?(id: String) {
    let parts = id.split(separator: "/", omittingEmptySubsequences: false)
    guard parts.count == 2, let surah = Int(parts[1]), (1...surahCount).contains(surah) else { return nil }
    self.init(surah: surah, reciter: String(parts[0]))
  }
}

private func opens(_ id: String, _ title: String, _ detail: String? = nil) -> CarRow {
  CarRow(id: id, title: title, detail: detail, enabled: true, current: false, plays: nil)
}
