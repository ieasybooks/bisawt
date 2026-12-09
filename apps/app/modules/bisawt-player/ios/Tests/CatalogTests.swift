import Foundation
import Testing

@testable import BisawtCore

struct CatalogTests {
  let surahs = try! load([Surah].self, "packages/catalog/src/surahs.json")

  func reciter(_ id: String, _ change: (inout [SurahAudio]) -> Void = { _ in }) -> Reciter {
    var audio = surahs.enumerated().map { index, surah in
      SurahAudio(
        file: "\(id)/001.0123456789ab.mp3", bytes: 1000, sha256: String(repeating: "0", count: 64),
        duration: 5000 + surah.ayat * 1000, basmala: hasBasmala(index + 1) ? 2000 : nil,
        ayat: (0..<surah.ayat).map { 5000 + $0 * 1000 })
    }
    change(&audio)
    return Reciter(id: id, name: .init(ar: "قارئ", en: "Reciter"), style: .murattal, surahs: audio)
  }

  func catalog(_ reciters: [Reciter]) throws -> Data { try JSONEncoder().encode(["reciters": reciters]) }

  @Test func readsTheCatalogTheAppShips() throws {
    let data = try Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json"))
    struct Listed: Decodable {
      struct Entry: Decodable { let id: String }
      let reciters: [Entry]
    }
    let listed = try JSONDecoder().decode(Listed.self, from: data).reciters.map(\.id)
    #expect(try parseCatalog(data, surahs: surahs).map(\.id) == listed)
  }

  @Test func leavesOutABrokenReciterAndKeepsTheRest() throws {
    let broken = [
      reciter("short") { $0[1] = with($0[1], ayat: Array($0[1].ayat.dropLast())) },
      reciter("backwards") { $0[0] = with($0[0], ayat: $0[0].ayat.reversed()) },
      reciter("late") { $0[1] = with($0[1], basmala: 6000) },
      reciter("past") { $0[2] = with($0[2], duration: 1000) },
      reciter("tawbah") { $0[8] = with($0[8], basmala: 500) },
      reciter("Upper"),
    ]
    let reciters = try parseCatalog(catalog(broken + [reciter("good")]), surahs: surahs)
    #expect(reciters.map(\.id) == ["good"])
  }

  @Test func refusesWhatIsntACatalog() {
    #expect(throws: NotACatalog.self) { try parseCatalog(Data(#"{"reciter":[]}"#.utf8), surahs: surahs) }
    #expect(throws: NotACatalog.self) { try parseCatalog(Data("<html>".utf8), surahs: surahs) }
  }
}

private func with(_ audio: SurahAudio, ayat: [Int]? = nil, basmala: Int?? = nil, duration: Int? = nil) -> SurahAudio {
  SurahAudio(
    file: audio.file, bytes: audio.bytes, sha256: audio.sha256, duration: duration ?? audio.duration,
    basmala: basmala ?? audio.basmala, ayat: ayat ?? audio.ayat)
}
