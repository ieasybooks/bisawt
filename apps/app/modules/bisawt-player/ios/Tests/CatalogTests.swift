import Foundation
import Testing

@testable import BisawtCore

/// packages/catalog/src/cases.json. How the cases run is in its "about".
struct CatalogCases: Decodable, Sendable {
  struct AyahAt: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let timing: Timing
    let at: [[Int?]]
    var testDescription: String { name }
  }
  struct Broken: Decodable, Sendable, CustomTestStringConvertible {
    struct Operation: Decodable, Sendable {
      let op: String
      let path: String
      let value: JSON?
    }
    let name: String
    let patch: [Operation]
    var testDescription: String { name }
  }
  let ayahAt: [AyahAt]
  let notCatalogs: [String]
  let broken: [Broken]

  static let shared = try! load(CatalogCases.self, "packages/catalog/src/cases.json")
}

private let bundled = try! Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json"))

@Test(arguments: CatalogCases.shared.ayahAt)
func tellsWhatIsRecited(_ c: CatalogCases.AyahAt) {
  for pair in c.at { #expect(ayahAt(c.timing, pair[0]!) == pair[1], "\(pair[0]!)") }
}

@Test func countsTheSurahsSurahsJsonLists() {
  #expect(surahs.count == surahCount)
}

@Test func keepsEveryReciterOfTheCatalogTheAppShips() throws {
  #expect(try parseCatalog(bundled, surahs: surahs).map(\.id) == ids())
}

@Test(arguments: CatalogCases.shared.broken)
func leavesOutABrokenReciter(_ c: CatalogCases.Broken) throws {
  guard case .object(var catalog) = try JSONDecoder().decode(JSON.self, from: bundled), case .array(var reciters) = catalog["reciters"]
  else { fatalError("catalog.json isn't a catalog") }
  for operation in c.patch {
    reciters[0] = reciters[0].patched(operation.path.split(separator: "/"), operation.op == "remove" ? nil : operation.value)
  }
  catalog["reciters"] = .array(reciters)
  #expect(try parseCatalog(JSONEncoder().encode(JSON.object(catalog)), surahs: surahs).map(\.id) == Array(ids().dropFirst()))
}

@Test(arguments: CatalogCases.shared.notCatalogs)
func refuses(_ text: String) {
  #expect(throws: NotACatalog.self) { try parseCatalog(Data(text.utf8), surahs: surahs) }
}

/// The reciters' ids in catalog.json, read without the catalog's rules.
private func ids() throws -> [String] {
  struct Listed: Decodable {
    struct Entry: Decodable { let id: String }
    let reciters: [Entry]
  }
  return try JSONDecoder().decode(Listed.self, from: bundled).reciters.map(\.id)
}
