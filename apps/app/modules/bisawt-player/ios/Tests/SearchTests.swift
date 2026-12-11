import Foundation
import Testing

@testable import BisawtCore

/// packages/quran/src/search.json. How a case runs, and the checks every runner makes from the data besides, are in its
/// "about".
struct SearchCases: Decodable, Sendable {
  struct Check: Decodable, Sendable {
    let queries: [String]
    let first: Match?
    let starts: [Match]?
    let all: [Match]?
  }
  struct Case: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let checks: [Check]
    var testDescription: String { name }
  }
  let cases: [Case]

  static let shared = try! load(SearchCases.self, "packages/quran/src/search.json")
}

/// apps/app/modules/bisawt-player/voice.json: the phones' spoken requests. How a case runs is in its "about".
struct VoiceCases: Decodable, Sendable {
  struct Case: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let query: String
    let plays: Recitation?
    var testDescription: String { name }
  }
  let inHand: Recitation
  let cases: [Case]

  static let shared = try! load(VoiceCases.self, "apps/app/modules/bisawt-player/voice.json")
}

private struct ReciterSpellings: Decodable { let reciters: [String: [String]] }

private func spellings(_ name: String) -> Data {
  try! Data(contentsOf: repo.appendingPathComponent("packages/quran/src/\(name).json"))
}
private let bySurah = try! JSONDecoder().decode([String: [String]].self, from: spellings("surah-spellings"))
private let byReciter = try! JSONDecoder().decode(ReciterSpellings.self, from: spellings("reciter-spellings")).reciters

private let reciters = try! parseCatalog(Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json")), surahs: surahs)
private let names = try! Names(
  surahs: surahs, reciters: reciters, surahSpellings: spellings("surah-spellings"), reciterSpellings: spellings("reciter-spellings"))

private func top(_ query: String) -> Match? { search(query, in: names).first }

@Test(arguments: SearchCases.shared.cases)
func searching(_ c: SearchCases.Case) {
  for check in c.checks {
    for query in check.queries {
      let found = search(query, in: names)
      if let first = check.first {
        #expect(found.first == first, "\(query)")
      } else if let starts = check.starts {
        #expect(Array(found.prefix(starts.count)) == starts, "\(query)")
      } else {
        #expect(found == check.all, "\(query)")
      }
    }
  }
}

@Test func everySurahIsFoundFirstByItsOwnArabicAndEnglishNames() {
  for (i, surah) in surahs.enumerated() {
    for name in [surah.ar, surah.en] { #expect(top(name) == .surah(i + 1), "\(name)") }
  }
}

@Test func everySpellingInTheDataFindsItsSurahOrAReciterOfThatNameFirst() {
  for (surah, spelled) in bySurah {
    for name in spelled { #expect(top(name) == .surah(Int(surah)!), "\(name)") }
  }
  func nameOf(_ id: String) -> String? { reciters.first { $0.id == id }?.name.en }
  for (id, spelled) in byReciter {
    for name in spelled {
      let found: String? =
        switch top(name) {
        case .reciter(let reciter)?: nameOf(reciter)
        case let other?: "\(other)"
        case nil: nil
        }
      #expect(found == nameOf(id), "\(name)")
    }
  }
}

@Test func theSpellingsAreForSurahsAndRecitersThatExist() {
  #expect(bySurah.keys.filter { !(1...surahs.count).contains(Int($0) ?? 0) } == [])
  #expect(byReciter.keys.filter { id in !reciters.contains { $0.id == id } } == [])
}

@Test(arguments: VoiceCases.shared.cases)
func spokenRequests(_ c: VoiceCases.Case) {
  #expect(asked(c.query, in: names, inHand: VoiceCases.shared.inHand) == c.plays)
}

/// A match as search.json writes it, as search.ts's Match.
extension Match: Decodable {
  private enum Keys: String, CodingKey { case kind, surah, reciter }

  // Public, as @testable import shows Match to the tests as public.
  public init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Keys.self)
    switch try json.decode(String.self, forKey: .kind) {
    case "pair": self = .pair(surah: try json.decode(Int.self, forKey: .surah), reciter: try json.decode(String.self, forKey: .reciter))
    case "surah": self = .surah(try json.decode(Int.self, forKey: .surah))
    case "reciter": self = .reciter(try json.decode(String.self, forKey: .reciter))
    case let kind: throw DecodingError.dataCorruptedError(forKey: .kind, in: json, debugDescription: "a match of kind \(kind)")
    }
  }
}
