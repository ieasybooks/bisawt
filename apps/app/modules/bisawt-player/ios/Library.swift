import Foundation

/// The catalog the player plays from: the copy the app ships, or the one last
/// refreshed from our storage, which is kept for the next launch, so the car has
/// everything even with no connection. Read from any thread.
final class Library: @unchecked Sendable {
  /// Where the audio and the catalog are served: EXPO_PUBLIC_AUDIO_BASE when the app was built (app.config.ts).
  static let base: URL = {
    guard let base = Bundle.main.object(forInfoDictionaryKey: "BisawtAudioBase") as? String, let url = URL(string: base) else {
      fatalError("BisawtAudioBase is missing from Info.plist")
    }
    return url
  }()
  private static let kept = Files.support.appendingPathComponent("catalog.json")

  /// The 114 surahs, as packages/catalog/src/surahs.json lists them.
  let surahs: [Surah]
  private let read = Locked<(json: String, reciters: [Reciter], byId: [String: Reciter])>(("", [], [:]))

  init() {
    surahs = try! JSONDecoder().decode([Surah].self, from: Data(contentsOf: Self.bundled("surahs")))
    if !((try? Data(contentsOf: Self.kept)).map(use) ?? false) {
      precondition(use(try! Data(contentsOf: Self.bundled("catalog"))), "the catalog the app ships has no reciters")
    }
  }

  /// The JSON the reciters are read from, which the screens read with parseCatalog.
  var json: String { read.wrapped.json }
  /// In the app's order.
  var reciters: [Reciter] { read.wrapped.reciters }

  /// A reciter the catalog no longer has falls back to its first, as a saved place may name one.
  func reciter(_ id: String) -> Reciter {
    let read = read.wrapped
    return read.byId[id] ?? read.reciters[0]
  }

  func has(_ id: String) -> Bool { read.wrapped.byId[id] != nil }

  func audio(_ reciter: String, _ surah: Int) -> SurahAudio { self.reciter(reciter).surahs[surah - 1] }

  /// Fetches the catalog from our storage, so new reciters and timing fixes need no release.
  /// `changed` runs on the main thread if it did change.
  func refresh(_ changed: @escaping () -> Void) {
    URLSession.shared.dataTask(with: Self.base.appendingPathComponent("catalog.json")) { data, response, error in
      guard let data, (response as? HTTPURLResponse)?.statusCode == 200 else {
        return log.info("catalog not refreshed: \(String(describing: error), privacy: .public)")
      }
      guard String(decoding: data, as: UTF8.self) != self.json, self.use(data) else { return }
      try? data.write(to: Self.kept, options: .atomic)
      DispatchQueue.main.async(execute: changed)
    }.resume()
  }

  /// Takes a catalog if it has any reciter, as parseCatalog reads it.
  private func use(_ data: Data) -> Bool {
    guard let reciters = try? parseCatalog(data, surahs: surahs), !reciters.isEmpty else { return false }
    read.wrapped = (String(decoding: data, as: UTF8.self), reciters, Dictionary(reciters.map { ($0.id, $0) }) { first, _ in first })
    return true
  }

  /// The app bundles packages/catalog's JSON (plugin/ios.ts).
  private static func bundled(_ name: String) -> URL {
    guard let url = Bundle.main.url(forResource: name, withExtension: "json") else { fatalError("\(name).json isn't in the app") }
    return url
  }
}
