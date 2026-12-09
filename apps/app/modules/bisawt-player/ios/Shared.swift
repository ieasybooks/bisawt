import CryptoKit
import Foundation
import os

let log = Logger(subsystem: "com.bisawt.player", category: "player")

/// Milliseconds since 1970, the `now` the rules take.
func now() -> Int { Int(Date().timeIntervalSince1970 * 1000) }

func onMain(_ work: @escaping () -> Void) {
  if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
}

/// A value that the JavaScript thread reads while the player changes it.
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

  static func downloaded(_ sha256: String) -> URL { downloads.appendingPathComponent("\(sha256).mp3") }
  static func cached(_ sha256: String) -> URL { cache.appendingPathComponent("\(sha256).mp3") }

  /// The surah's whole file, if it's on the phone.
  static func onPhone(_ audio: SurahAudio) -> URL? {
    [downloaded(audio.sha256), cached(audio.sha256)].first { FileManager.default.fileExists(atPath: $0.path) }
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
