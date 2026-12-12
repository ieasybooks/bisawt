import Foundation
import Testing

@testable import BisawtCore

@Test func everySurahNamesAPictureTheAppHas() {
  for surah in 1...surahCount {
    let file = repo.appendingPathComponent("apps/app/modules/bisawt-player/\(artworkFile(surah))")
    #expect(FileManager.default.fileExists(atPath: file.path), "\(file.path)")
  }
}
