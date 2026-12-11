import Foundation
import Testing

@testable import BisawtCore

/// apps/app/modules/bisawt-player/car.json. How a case runs is in its "about".
struct CarCases: Decodable, Sendable {
  struct Given: Decodable, Sendable {
    var lang: String?
    var reciter: String?
    var surah: Int?
    var places: [String: Int]?
    var recent: [Recitation]?
    var favourites: [String]?
    var unplayable: [String: [Int]]?

    /// `self` with what `over` gives laid over it.
    func with(_ over: Given?) -> Given {
      guard let over else { return self }
      return Given(
        lang: over.lang ?? lang, reciter: over.reciter ?? reciter, surah: over.surah ?? surah, places: over.places ?? places,
        recent: over.recent ?? recent, favourites: over.favourites ?? favourites, unplayable: over.unplayable ?? unplayable)
    }
  }
  struct Row: Decodable, Sendable {
    let id: String
    let title: String
    let detail: String?
    let enabled: Bool
    let current: Bool
    let plays: Recitation?
  }
  struct Section: Decodable, Sendable {
    let title: String?
    let rows: [Row]
  }
  struct Case: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let given: Given?
    let list: String
    let expect: [Section]?
    var testDescription: String { name }
  }
  struct Title: Decodable, Sendable {
    let lang: String
    let surah: Int
    let ayah: Int?
    let title: String
  }
  struct Refusal: Decodable, Sendable {
    let lang: String
    let surah: Int
    let says: String
  }
  struct Listed: Decodable, Sendable {
    struct Name: Decodable, Sendable {
      let ar: String
      let en: String
    }
    let id: String
    let name: Name
    let style: Reciter.Style
  }
  let reciters: [Listed]
  let start: Given
  let cases: [Case]
  let titles: [Title]
  let refusals: [Refusal]

  static let shared = try! load(CarCases.self, "apps/app/modules/bisawt-player/car.json")
}

@Test(arguments: CarCases.shared.cases)
func carLists(_ c: CarCases.Case) {
  let given = CarCases.shared.start.with(c.given)
  let places = Dictionary(uniqueKeysWithValues: (given.places ?? [:]).map { (Int($0)!, $1) })
  let state = State(
    reciter: given.reciter!, surah: given.surah!, ayah: nil, playing: false, places: places, sleep: .off, recent: given.recent ?? [])
  let reciters = CarCases.shared.reciters.map { Reciter(id: $0.id, name: .init(ar: $0.name.ar, en: $0.name.en), style: $0.style, surahs: []) }
  let unplayable = given.unplayable ?? [:]
  let shelf = Shelf(
    english: given.lang == "en", words: words, state: state, favourites: given.favourites ?? [], reciters: reciters, surahs: surahs,
    playable: { reciter, surah in !(unplayable[reciter] ?? []).contains(surah) })
  let expected = c.expect?.map { section in
    CarSection(
      title: section.title,
      rows: section.rows.map {
        CarRow(id: $0.id, title: $0.title, detail: $0.detail, enabled: $0.enabled, current: $0.current, plays: $0.plays)
      })
  }
  #expect(carList(c.list, shelf) == expected)
  for row in expected?.flatMap(\.rows) ?? [] { #expect(Recitation(id: row.id) == row.plays, "\(row.id)") }
}

@Test func titlesTheAyahBeingRecited() {
  for c in CarCases.shared.titles {
    #expect(nowPlayingTitle(surahs[c.surah - 1], ayah: c.ayah, english: c.lang == "en", words: words) == c.title)
  }
}

@Test func saysWhyASurahCantPlay() {
  for c in CarCases.shared.refusals {
    #expect(needsConnection(surahs[c.surah - 1], english: c.lang == "en", words: words) == c.says)
  }
}

private let words = try! Words(Data(contentsOf: repo.appendingPathComponent("apps/app/modules/bisawt-player/words.json")))
