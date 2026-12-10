import CryptoKit
import Foundation
import os

let log = Logger(subsystem: "com.bisawt.player", category: "player")

/// Milliseconds since 1970, the `now` the rules take.
func now() -> Int { Int(Date().timeIntervalSince1970 * 1000) }

func onMain(_ work: @escaping () -> Void) {
  if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
}

/// A value read and changed from more than one thread, as the JavaScript thread reads what the player changes.
final class Locked<Value>: @unchecked Sendable {
  private var value: Value
  private let lock = NSLock()

  init(_ value: Value) { self.value = value }

  var wrapped: Value {
    get { lock.withLock { value } }
    set { lock.withLock { value = newValue } }
  }

  func update<T>(_ change: (inout Value) -> T) -> T { lock.withLock { change(&value) } }
}

/// Where the player keeps its files.
enum Files {
  /// The refreshed catalog and downloaded reciters, which stay until removed, and aren't backed up.
  static let support = folder(.applicationSupportDirectory, excludedFromBackup: true)
  static let downloads = folder(.applicationSupportDirectory, "downloads", excludedFromBackup: true)
  /// Surahs kept as they stream, which iOS may clear when the phone is short of space.
  static let cache = folder(.cachesDirectory, "audio")

  static func downloaded(_ sha256: String) -> URL { downloads.appendingPathComponent(name(sha256)) }
  static func cached(_ sha256: String) -> URL { cache.appendingPathComponent(name(sha256)) }
  /// A surah still streaming into the cache, and the byte ranges of it there.
  static func part(_ sha256: String) -> URL { cache.appendingPathComponent("\(sha256).part") }
  static func ranges(_ sha256: String) -> URL { cache.appendingPathComponent("\(sha256).ranges") }
  /// A surah's file name, the same in either folder.
  static func name(_ sha256: String) -> String { "\(sha256).mp3" }
  /// The checksum of the surah a file in either folder is named by, whole or in part.
  static func sha256(named file: URL) -> String { file.deletingPathExtension().lastPathComponent }

  static func isDownloaded(_ audio: SurahAudio) -> Bool { FileManager.default.fileExists(atPath: downloaded(audio.sha256).path) }

  /// The surah's whole file, if it's on the phone.
  static func onPhone(_ audio: SurahAudio) -> URL? {
    [downloaded(audio.sha256), cached(audio.sha256)].first { FileManager.default.fileExists(atPath: $0.path) }
  }

  /// The names of the surah files on the phone, from one look at each folder: asking after each of a
  /// reciter's 114 surahs in turn took long enough to hold up the reciter picker.
  static func names() -> Set<String> {
    Set([downloads, cache].flatMap { (try? FileManager.default.contentsOfDirectory(atPath: $0.path)) ?? [] })
  }

  private static func folder(_ directory: FileManager.SearchPathDirectory, _ name: String? = nil, excludedFromBackup: Bool = false) -> URL {
    var url = FileManager.default.urls(for: directory, in: .userDomainMask)[0].appendingPathComponent("Bisawt")
    if let name { url.appendPathComponent(name) }
    try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    if excludedFromBackup {
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try? url.setResourceValues(values)
    }
    return url
  }
}

/// A file's checksum, read a megabyte at a time.
func sha256(of url: URL) -> String? {
  guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
  defer { try? handle.close() }
  var hasher = SHA256()
  while let chunk = try? handle.read(upToCount: 1 << 20), !chunk.isEmpty { hasher.update(data: chunk) }
  return hasher.finalize().map { String(format: "%02x", $0) }.joined()
}
