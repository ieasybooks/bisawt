import Foundation
import Testing

@testable import BisawtCore

private func audio(_ file: String) -> SurahAudio {
  SurahAudio(file: file, bytes: 1, sha256: file, duration: 1000, timing: Timing(basmala: nil, ayat: [0]))
}

private func reciter(_ id: String, _ files: String...) -> Reciter {
  Reciter(id: id, name: .init(ar: id, en: id), style: .murattal, surahs: files.map(audio))
}

private let played = [reciter("a", "a1", "a2"), reciter("b", "b1", "b2")]
private let fetched = [reciter("a", "a1", "a2-new"), reciter("b", "b1", "b2-new")]

private func on(_ files: String...) -> (SurahAudio) -> Bool { { files.contains($0.file) } }

@Test func aDownloadedReciterWhoseNewFilesArentOnThePhoneYetStaysOnTheOnesThatAre() {
  #expect(staying(["a"], played: played, fetched: fetched, onPhone: on("a1", "a2")) == ["a"])
}

@Test func onceHisNewFilesAreAllOnThePhoneHeTakesThem() {
  #expect(staying(["a"], played: played, fetched: fetched, onPhone: on("a1", "a2", "a2-new")).isEmpty)
}

@Test func aReciterStillDownloadingTakesTheNewFilesAtOnce() {
  #expect(staying(["a"], played: played, fetched: fetched, onPhone: on("a1")).isEmpty)
}

@Test func aReciterNotDownloadedOrOneTheFetchedCatalogNoLongerHasDoesntStay() {
  #expect(staying(["b"], played: played, fetched: fetched, onPhone: on("a1", "a2")).isEmpty)
  #expect(staying(["a"], played: played, fetched: [reciter("b", "b1", "b2-new")], onPhone: on("a1", "a2")).isEmpty)
}

@Test func aNewFileThatCantBeFetchedLeavesAStayingReciterOnHisAndAnyOtherFileStopsTheDownload() {
  // `played` has a staying on a1 and a2 while a2-new comes.
  #expect(newWhileStaying(played, reciter: "a", sha256: "a2-new"))
  #expect(!newWhileStaying(played, reciter: "a", sha256: "a2"))
  #expect(!newWhileStaying(played, reciter: "c", sha256: "c1"))
}

@Test func aStayingReciterKeepsHisSurahsInTheCatalogThePhonePlaysAndTheOthersTakeTheFetchedOnes() throws {
  let had = try Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json"))
  let reciters = try parseCatalog(had, surahs: surahs)
  let (first, second) = (reciters[0].id, reciters[1].id)
  // A refresh gives both reciters another Al-Fatihah.
  var next = try JSONSerialization.jsonObject(with: had) as! [String: Any]
  var all = next["reciters"] as! [[String: Any]]
  for i in 0...1 {
    var surahs = all[i]["surahs"] as! [[String: Any]]
    surahs[0]["sha256"] = String(repeating: "f", count: 64)
    all[i]["surahs"] = surahs
  }
  next["reciters"] = all
  let fresh = try JSONSerialization.data(withJSONObject: next)

  let playing = try parseCatalog(withStaying(fresh, surahsOf(had, [first])!)!, surahs: surahs)
  #expect(playing.first { $0.id == first } == reciters.first { $0.id == first })
  #expect(playing.first { $0.id == second } == (try parseCatalog(fresh, surahs: surahs)).first { $0.id == second })
}
