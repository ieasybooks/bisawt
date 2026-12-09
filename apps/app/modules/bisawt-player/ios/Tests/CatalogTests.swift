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
  struct Patched: Decodable, Sendable, CustomTestStringConvertible {
    struct Operation: Decodable, Sendable {
      let op: String
      let path: String
      /// What an add or a replace puts there, JSON's null too; nil for a remove, which has none.
      let value: JSON?

      private enum Keys: String, CodingKey { case op, path, value }

      init(from decoder: Decoder) throws {
        let json = try decoder.container(keyedBy: Keys.self)
        op = try json.decode(String.self, forKey: .op)
        path = try json.decode(String.self, forKey: .path)
        value = json.contains(.value) ? try json.decode(JSON.self, forKey: .value) : nil
      }
    }
    let name: String
    let patch: [Operation]
    var testDescription: String { name }
  }
  struct Passes: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let timing: Timing
    let passes: [Pass]
    var testDescription: String { name }
  }
  let ayahAt: [AyahAt]
  let passes: [Passes]
  let notCatalogs: [String]
  let broken: [Patched]
  let valid: [Patched]

  static let shared = try! load(CatalogCases.self, "packages/catalog/src/cases.json")
}

private let bundled = try! Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json"))

@Test(arguments: CatalogCases.shared.ayahAt)
func tellsWhatIsRecited(_ c: CatalogCases.AyahAt) {
  for pair in c.at { #expect(ayahAt(c.timing, pair[0]!) == pair[1], "\(pair[0]!)") }
}

@Test(arguments: CatalogCases.shared.passes)
func listsThePasses(_ c: CatalogCases.Passes) {
  #expect(passes(c.timing) == c.passes)
}

@Test func countsTheSurahsSurahsJsonLists() {
  #expect(surahs.count == surahCount)
}

@Test func keepsEveryReciterOfTheCatalogTheAppShips() throws {
  #expect(try parseCatalog(bundled, surahs: surahs).map(\.id) == ids())
}

@Test(arguments: CatalogCases.shared.broken)
func leavesOutABrokenReciter(_ c: CatalogCases.Patched) throws {
  #expect(try parseCatalog(patched(c), surahs: surahs).map(\.id) == Array(ids().dropFirst()))
}

@Test(arguments: CatalogCases.shared.valid)
func keepsAValidReciter(_ c: CatalogCases.Patched) throws {
  #expect(try parseCatalog(patched(c), surahs: surahs).map(\.id) == ids())
}

/// catalog.json with a case's patch done on its first reciter.
private func patched(_ c: CatalogCases.Patched) throws -> Data {
  guard case .object(var catalog) = try JSONDecoder().decode(JSON.self, from: bundled), case .array(var reciters) = catalog["reciters"]
  else { fatalError("catalog.json isn't a catalog") }
  for operation in c.patch {
    reciters[0] = reciters[0].patched(operation.path.split(separator: "/"), operation.op == "remove" ? nil : operation.value)
  }
  catalog["reciters"] = .array(reciters)
  return try JSONEncoder().encode(JSON.object(catalog))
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
