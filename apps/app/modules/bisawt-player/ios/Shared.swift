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
  /// The refreshed catalog, which stays until replaced, and isn't backed up.
  static let support = folder(.applicationSupportDirectory, excludedFromBackup: true)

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
