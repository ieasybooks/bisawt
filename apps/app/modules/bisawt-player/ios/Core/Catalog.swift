// The catalog as packages/catalog reads it: every reciter's audio for each surah,
// with when each ayah starts in it (docs/catalog.md). Plain Swift, so the
// rules' tests run it with `swift test`.
import Foundation

/// The Quran's surahs. surahs.json, which the catalog is checked against, lists each of them.
let surahCount = 114

/// A surah as packages/catalog/src/surahs.json lists it.
struct Surah: Codable, Equatable, Sendable {
  let ar: String
  let en: String
  let ayat: Int
}

/// When a recording's basmala and ayat start: what the player and the ayat page follow.
struct Timing: Codable, Equatable, Sendable {
  /// Null where the surah has none and where the reciter doesn't say it.
  let basmala: Int?
  /// ayat[0] is ayah 1.
  let ayat: [Int]
}

struct SurahAudio: Codable, Equatable, Sendable {
  /// The file's key under the audio address: <reciter>/<surah>.<hash>.mp3, which never takes other bytes.
  let file: String
  let bytes: Int
  let sha256: String
  /// Playing time, in milliseconds, as are the times below.
  let duration: Int
  let basmala: Int?
  let ayat: [Int]

  var timing: Timing { Timing(basmala: basmala, ayat: ayat) }
}

extension SurahAudio {
  /// As zod reads it: the basmala is given in every surah, null where there is none.
  init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: CodingKeys.self)
    self.init(
      file: try json.decode(String.self, forKey: .file), bytes: try json.decode(Int.self, forKey: .bytes),
      sha256: try json.decode(String.self, forKey: .sha256), duration: try json.decode(Int.self, forKey: .duration),
      basmala: try json.decode(Int?.self, forKey: .basmala), ayat: try json.decode([Int].self, forKey: .ayat))
  }
}

struct Reciter: Codable, Equatable, Sendable {
  enum Style: String, Codable, Sendable { case murattal, mujawwad }
  struct Name: Codable, Equatable, Sendable {
    let ar: String
    let en: String
  }

  let id: String
  let name: Name
  let style: Style
  /// surahs[0] is Al-Fatihah.
  let surahs: [SurahAudio]
}

/// Whether a surah has a basmala before ayah 1: all but Al-Fatihah, where the basmala is ayah 1, and At-Tawbah, which has none.
func hasBasmala(_ surah: Int) -> Bool { surah != 1 && surah != 9 }

/// What is being recited at `ms`: an ayah's number, 0 for the basmala, or nil
/// before either, where a reciter may say the isti'adha.
func ayahAt(_ timing: Timing, _ ms: Int) -> Int? {
  let ayat = timing.ayat
  if ms < ayat[0] {
    guard let basmala = timing.basmala, ms >= basmala else { return nil }
    return 0
  }
  var low = 0
  var high = ayat.count - 1
  while low < high {
    let mid = (low + high + 1) / 2
    if ayat[mid] <= ms { low = mid } else { high = mid - 1 }
  }
  return low + 1
}

struct NotACatalog: Error {}

/// Reads a catalog as downloaded, by parseCatalog's rules: a reciter whose entry
/// is broken is left out rather than failing the rest; a file that isn't a
/// catalog at all, or has no reciter left to play, throws.
func parseCatalog(_ data: Data, surahs: [Surah]) throws -> [Reciter] {
  struct Entry: Decodable {
    let reciter: Reciter?
    init(from decoder: Decoder) { reciter = try? Reciter(from: decoder) }
  }
  struct File: Decodable { let reciters: [Entry] }
  guard let file = try? JSONDecoder().decode(File.self, from: data) else { throw NotACatalog() }
  let reciters = file.reciters.compactMap(\.reciter).filter { problem($0, surahs: surahs) == nil }
  guard !reciters.isEmpty else { throw NotACatalog() }
  return reciters
}

private func problem(_ reciter: Reciter, surahs: [Surah]) -> String? {
  if !reciter.id.only("abcdefghijklmnopqrstuvwxyz0123456789-") { return "id" }
  if reciter.name.ar.isEmpty || reciter.name.en.isEmpty { return "name" }
  if reciter.surahs.count != surahs.count { return "\(reciter.surahs.count) surahs" }
  for (i, audio) in reciter.surahs.enumerated() {
    if let problem = audioProblem(audio, surah: i + 1, ayat: surahs[i].ayat) { return "surah \(i + 1): \(problem)" }
  }
  return nil
}

private func audioProblem(_ audio: SurahAudio, surah: Int, ayat: Int) -> String? {
  let starts = audio.ayat
  if audio.bytes <= 0 || audio.duration <= 0 { return "no audio" }
  if audio.sha256.count != 64 || !audio.sha256.only("0123456789abcdef") { return "sha256" }
  if starts.contains(where: { $0 < 0 }) || (audio.basmala ?? 0) < 0 { return "a negative time" }
  if starts.count != ayat { return "\(starts.count) ayah starts for \(ayat) ayat" }
  if zip(starts, starts.dropFirst()).contains(where: { $0 >= $1 }) { return "ayah starts out of order" }
  if let basmala = audio.basmala {
    if !hasBasmala(surah) { return "a basmala where the surah has none" }
    if basmala >= starts[0] { return "basmala after ayah 1" }
  }
  if starts[ayat - 1] >= audio.duration { return "an ayah starts after the end" }
  return nil
}

extension String {
  /// Whether the string is made of `characters` alone, and isn't empty.
  fileprivate func only(_ characters: String) -> Bool {
    !isEmpty && unicodeScalars.allSatisfy(characters.unicodeScalars.contains)
  }
}
