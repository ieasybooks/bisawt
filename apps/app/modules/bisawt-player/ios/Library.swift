import Foundation

/// The catalog the player plays from: the copy the app ships, or the one last
/// refreshed from our storage, which is kept for the next launch, so the car has
/// everything even with no connection. Read from any thread.
final class Library: @unchecked Sendable {
  /// Where the audio and the catalog are served, as Info.plist says (plugin/index.ts).
  static let base: URL = {
    guard let base = Bundle.main.object(forInfoDictionaryKey: "BisawtAudioBase") as? String, let url = URL(string: base) else {
      fatalError("BisawtAudioBase is missing from Info.plist")
    }
    return url
  }()
  private static let kept = Files.support.appendingPathComponent("catalog.json")

  /// A catalog's JSON, which the screens read with parseCatalog, and the reciters read from it.
  private struct Read {
    let json: String
    let reciters: [Reciter]
    let byId: [String: Reciter]
  }

  /// The 114 surahs, as packages/catalog/src/surahs.json lists them.
  let surahs: [Surah]
  private let current: Locked<Read>

  init() {
    surahs = try! JSONDecoder().decode([Surah].self, from: Data(contentsOf: Self.bundled("surahs")))
    let kept = (try? Data(contentsOf: Self.kept)).flatMap { [surahs] in Self.read($0, surahs: surahs) }
    guard let read = kept ?? Self.read(try! Data(contentsOf: Self.bundled("catalog")), surahs: surahs) else {
      fatalError("the catalog the app ships has no reciters")
    }
    current = Locked(read)
  }

  var json: String { current.wrapped.json }
  /// In the app's order.
  var reciters: [Reciter] { current.wrapped.reciters }

  /// A reciter the catalog no longer has falls back to its first, as a saved place may name one.
  func reciter(_ id: String) -> Reciter {
    let read = current.wrapped
    return read.byId[id] ?? read.reciters[0]
  }

  func has(_ id: String) -> Bool { current.wrapped.byId[id] != nil }

  func audio(_ reciter: String, _ surah: Int) -> SurahAudio { self.reciter(reciter).surahs[surah - 1] }

  /// Fetches the catalog from our storage, so new reciters and timing fixes need no release. A new one is
  /// taken on the main thread, where the player reads it, and `changed` runs there.
  func refresh(_ changed: @escaping () -> Void) {
    URLSession.shared.dataTask(with: Self.base.appendingPathComponent("catalog.json")) { data, response, error in
      guard let data, (response as? HTTPURLResponse)?.statusCode == 200 else {
        return log.info("catalog not refreshed: \(String(describing: error), privacy: .public)")
      }
      guard String(decoding: data, as: UTF8.self) != self.json, let read = Self.read(data, surahs: self.surahs) else { return }
      try? data.write(to: Self.kept, options: .atomic)
      DispatchQueue.main.async {
        self.current.wrapped = read
        changed()
      }
    }.resume()
  }

  /// A catalog with any reciter, as parseCatalog reads it.
  private static func read(_ data: Data, surahs: [Surah]) -> Read? {
    guard let reciters = try? parseCatalog(data, surahs: surahs), !reciters.isEmpty else { return nil }
    let byId = Dictionary(reciters.map { ($0.id, $0) }) { first, _ in first }
    return Read(json: String(decoding: data, as: UTF8.self), reciters: reciters, byId: byId)
  }

  /// The app bundles packages/catalog's JSON (plugin/index.ts).
  private static func bundled(_ name: String) -> URL {
    guard let url = Bundle.main.url(forResource: name, withExtension: "json") else { fatalError("\(name).json isn't in the app") }
    return url
  }
}
