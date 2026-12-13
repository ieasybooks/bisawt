import Foundation
import Testing

@testable import BisawtCore

/// apps/app/modules/bisawt-player/staying.json. How the cases run is in its "about".
struct StayingCases: Decodable, Sendable {
  /// Each reciter's surahs by their files.
  typealias Catalog = [String: [String]]
  struct Staying: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let downloaded: Set<String>
    let fetched: Catalog?
    let onPhone: Set<String>
    let stay: Set<String>
    var testDescription: String { name }
  }
  struct New: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let reciter: String
    let file: String
    let new: Bool
    var testDescription: String { name }
  }
  struct Overlay: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let played: [JSON.Operation]?
    let patch: [JSON.Operation]
    let stay: [Int]
    var testDescription: String { name }
  }
  let played: Catalog
  let fetched: Catalog
  let staying: [Staying]
  let newWhileStaying: [New]
  let overlay: [Overlay]

  static let shared = try! load(StayingCases.self, "apps/app/modules/bisawt-player/staying.json")

  /// A case's catalog, each file's checksum its name after a #.
  static func reciters(_ catalog: Catalog) -> [Reciter] {
    catalog.keys.sorted().map { id in
      let surahs = catalog[id]!.map { SurahAudio(file: $0, bytes: 1, sha256: "#\($0)", duration: 1000, timing: Timing(basmala: nil, ayat: [0])) }
      return Reciter(id: id, name: .init(ar: id, en: id), style: .murattal, surahs: surahs)
    }
  }
}

@Test(arguments: StayingCases.shared.staying)
func staysOnHisSurahsUntilHisNewOnesAreOnThePhone(_ c: StayingCases.Staying) {
  let played = StayingCases.reciters(StayingCases.shared.played)
  let fetched = StayingCases.reciters(c.fetched ?? StayingCases.shared.fetched)
  #expect(staying(c.downloaded, played: played, fetched: fetched, onPhone: { c.onPhone.contains($0.file) }) == c.stay)
}

@Test(arguments: StayingCases.shared.newWhileStaying)
func staysForANewFileOrStopsTheDownload(_ c: StayingCases.New) {
  #expect(newWhileStaying(StayingCases.reciters(StayingCases.shared.played), reciter: c.reciter, sha256: "#\(c.file)") == c.new)
}

@Test(arguments: StayingCases.shared.overlay)
func playsTheStayingReciterSurahsAndTheFetchedOnesOfTheRest(_ c: StayingCases.Overlay) throws {
  let catalog = try JSONDecoder().decode(JSON.self, from: Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json")))
  let had = try JSONEncoder().encode((c.played ?? []).reduce(catalog) { $0.applying($1) })
  let fetched = try JSONEncoder().encode(c.patch.reduce(catalog) { $0.applying($1) })
  let before = try parseCatalog(had, surahs: surahs)
  let ids = Set(c.stay.map { before[$0].id })
  let played = try #require(surahsOf(had, ids, surahs: surahs).flatMap { withStaying(fetched, $0, surahs: surahs) })
  let again = try #require(surahsOf(played, ids, surahs: surahs).flatMap { withStaying(fetched, $0, surahs: surahs) })
  let after = try parseCatalog(fetched, surahs: surahs)
  let expected = after.map { reciter in ids.contains(reciter.id) ? before.first { $0.id == reciter.id }! : reciter }
  for playing in [played, again] { #expect(try parseCatalog(playing, surahs: surahs) == expected) }
}
