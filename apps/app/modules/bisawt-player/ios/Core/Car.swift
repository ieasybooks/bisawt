// What the car shows, the same in CarPlay and Android Auto (android/.../core/Car.kt): three
// tabs, Recent, the surahs in groups and the reciters, as lists of rows made from what
// the player keeps. Both cars run modules/bisawt-player/car.json, so CarPlay's code only
// turns rows into templates.
import Foundation

/// What the car's lists are made from, as the player has it.
struct Shelf {
  let english: Bool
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
  static let groupSize = 10
}

/// The list the car browses by `id`, in sections, or nil where `id` names none.
func carList(_ id: String, _ shelf: Shelf) -> [CarSection]? {
  let words = shelf.english ? Words.english : Words.arabic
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
    surah == state.surah ? nil : state.places[surah].map { words.fromAyah.replacingOccurrences(of: "{n}", with: number($0)) }
  }
  // A surah in a voice; one that can't play now says so in place of its last part, as the phone dims it.
  let recitation = { (played: Recitation, title: String, current: Bool, parts: [String?]) -> CarRow in
    let playable = shelf.playable(played.reciter, played.surah)
    let detail = playable ? line(parts) : line(parts.dropLast() + [words.needsNet])
    return CarRow(id: "\(played.reciter)/\(played.surah)", title: title, detail: detail, enabled: playable, current: current, plays: played)
  }
  let list = { (sections: [(String?, [CarRow])]) in sections.filter { !$0.1.isEmpty }.map { CarSection(title: $0.0, rows: $0.1) } }

  switch id {
  case CarLists.root:
    return list([(nil, [opens(CarLists.recent, words.recent), opens(CarLists.surahs, words.surahs), opens(CarLists.reciters, words.reciters)])])
  case CarLists.recent:
    return list([
      (
        nil,
        state.recent.compactMap { played in
          guard let reciter = byId[played.reciter] else { return nil }
          let current = played.surah == state.surah && played.reciter == state.reciter
          return recitation(
            played, name(played.surah), current, [words.byReciter.replacingOccurrences(of: "{reciter}", with: nameOf(reciter)), place(played.surah)])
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
  case CarLists.reciters:
    // Each carries the surah in hand on in his voice, from its place, as the phone's picker does.
    let locale = Locale(identifier: shelf.english ? "en" : "ar")
    let sorted = shelf.reciters.enumerated().sorted { a, b in
      let order = nameOf(a.element).compare(nameOf(b.element), locale: locale)
      return order == .orderedSame ? a.offset < b.offset : order == .orderedAscending
    }.map(\.element)
    let row = { (reciter: Reciter) in
      recitation(
        Recitation(surah: state.surah, reciter: reciter.id), nameOf(reciter), reciter.id == state.reciter,
        [reciter.style == .mujawwad ? words.mujawwad : words.murattal])
    }
    let favoured = sorted.filter { shelf.favourites.contains($0.id) }
    let others = sorted.filter { !shelf.favourites.contains($0.id) }
    if favoured.isEmpty { return list([(nil, others.map(row))]) }
    return list([(words.favourites, favoured.map(row)), (words.otherReciters, others.map(row))])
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

/// The title the lock screen and the car show: the surah's name and the ayah being recited, as CarPlay shows no
/// ayah's text («الكهف، الآية ١٠», "Al-Kahf, ayah 10"), or the name alone before ayah 1.
func nowPlayingTitle(_ surah: Surah, ayah: Int?, english: Bool) -> String {
  let name = english ? surah.en : surah.ar
  guard let ayah, ayah >= 1 else { return name }
  return (english ? Words.english : Words.arabic).ayahOfSurah.replacingOccurrences(of: "{surah}", with: name)
    .replacingOccurrences(of: "{n}", with: digits(ayah, english: english))
}

/// A number as the app writes it: in Arabic-Indic digits in Arabic.
func digits(_ n: Int, english: Bool) -> String {
  english ? String(n) : String(String(n).unicodeScalars.map { Character(Unicode.Scalar($0.value - 0x30 + 0x660)!) })
}

private func opens(_ id: String, _ title: String, _ detail: String? = nil) -> CarRow {
  CarRow(id: id, title: title, detail: detail, enabled: true, current: false, plays: nil)
}

/// The car's words, from the app's own (apps/app/src/i18n.ts) where it has them.
private struct Words {
  let recent, surahs, reciters, favourites, otherReciters, byReciter, fromAyah, needsNet, murattal, mujawwad, ayahOfSurah: String

  static let arabic = Words(
    recent: "ما سمعته حديثًا", surahs: "السور", reciters: "القرّاء", favourites: "المفضّلة", otherReciters: "بقية القرّاء",
    byReciter: "بصوت {reciter}", fromAyah: "من الآية {n}", needsNet: "تحتاج إلى اتصال", murattal: "مرتّل", mujawwad: "مجوّد",
    ayahOfSurah: "{surah}، الآية {n}")
  static let english = Words(
    recent: "Recent", surahs: "Surahs", reciters: "Reciters", favourites: "Favourites", otherReciters: "Other reciters",
    byReciter: "{reciter}", fromAyah: "from ayah {n}", needsNet: "needs a connection", murattal: "Murattal", mujawwad: "Mujawwad",
    ayahOfSurah: "{surah}, ayah {n}")
}
