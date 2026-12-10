import Foundation

/// The catalog the player plays from: the copy the app ships, or the one last
/// refreshed from our storage, which is kept for the next launch, so the car has
/// everything even with no connection. A downloaded reciter it gives new files
/// plays on from the surahs the phone has until they're on it too
/// (Core/Staying.swift). Its reciters and JSON are read from any thread; it takes a catalog, and
/// settles who stays, on the main thread.
final class Library: @unchecked Sendable {
  /// Where the audio and the catalog are served, as Info.plist says (plugin/index.ts).
  static let base: URL = {
    guard let base = Bundle.main.object(forInfoDictionaryKey: "BisawtAudioBase") as? String, let url = URL(string: base) else {
      fatalError("BisawtAudioBase is missing from Info.plist")
    }
    return url
  }()
  private static let kept = Files.support.appendingPathComponent("catalog.json")
  /// The surahs each staying reciter has, by reciter, as JSON.
  private static let keptStaying = Files.support.appendingPathComponent("staying.json")

  /// A catalog's JSON, which the screens read with parseCatalog, and the reciters read from it.
  private struct Read {
    let json: String
    let reciters: [Reciter]
    let byId: [String: Reciter]
  }

  /// The 114 surahs, as packages/catalog/src/surahs.json lists them.
  let surahs: [Surah]
  /// The catalog last fetched, which downloads fetch from.
  private let fetched: Locked<Read>
  /// What the player plays: the fetched catalog, with the surahs each staying reciter has.
  private let current: Locked<Read>
  /// The staying reciters. Main thread.
  private var stayingReciters: Set<String>
  /// The catalog the next launch starts from: the one kept on the phone, or the one the app ships. Main thread.
  private var keptJson: String
  /// Set while the catalog is fetched, and once a fetch has worked: one at a time, and none after.
  private let fetching = Locked(false)

  init() {
    surahs = try! JSONDecoder().decode([Surah].self, from: Data(contentsOf: Self.bundled("surahs")))
    precondition(surahs.count == surahCount, "surahs.json has \(surahs.count) surahs")
    let kept = (try? Data(contentsOf: Self.kept)).flatMap { [surahs] in Self.read($0, surahs: surahs) }
    guard let read = kept ?? Self.read(try! Data(contentsOf: Self.bundled("catalog")), surahs: surahs) else {
      fatalError("the catalog the app ships has no reciters")
    }
    fetched = Locked(read)
    keptJson = read.json
    let stay = try? Data(contentsOf: Self.keptStaying)
    let played = stay.flatMap { withStaying(Data(read.json.utf8), $0) }.flatMap { [surahs] in Self.read($0, surahs: surahs) }
    current = Locked(played ?? read)
    stayingReciters = played == nil ? [] : Set((stay.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]).keys)
  }

  var json: String { current.wrapped.json }
  /// In the app's order.
  var reciters: [Reciter] { current.wrapped.reciters }

  func reciter(_ id: String) -> Reciter? { current.wrapped.byId[id] }

  /// A reciter as the fetched catalog has him, which may differ from the one the player plays while he stays.
  func fetchedReciter(_ id: String) -> Reciter? { fetched.wrapped.byId[id] }

  /// A surah of the player's reciter, whom the rules keep in the catalog.
  func audio(_ reciter: String, _ surah: Int) -> SurahAudio { self.reciter(reciter)!.surahs[surah - 1] }

  /// Fetches the catalog from our storage, so new reciters and timing fixes need no release. A new one is
  /// taken on the main thread, where the player reads it, with the reciters `downloaded` says are, and
  /// `changed` runs there. A fetch that fails is tried again at the next call, which the player makes when
  /// the connection comes back.
  func refresh(downloaded: @escaping () -> Set<String>, _ changed: @escaping () -> Void) {
    guard fetching.update({ busy in
      defer { busy = true }
      return !busy
    }) else { return }
    URLSession.shared.dataTask(with: Self.base.appendingPathComponent("catalog.json")) { data, response, error in
      guard let data, (response as? HTTPURLResponse)?.statusCode == 200 else {
        self.fetching.wrapped = false
        return log.info("catalog not refreshed: \(String(describing: error), privacy: .public)")
      }
      guard String(decoding: data, as: UTF8.self) != self.fetched.wrapped.json, let read = Self.read(data, surahs: self.surahs) else { return }
      DispatchQueue.main.async {
        self.take(read, downloaded: downloaded())
        changed()
      }
    }.resume()
  }

  /// A staying reciter takes the fetched surahs once they're all on the phone, or once he isn't downloaded any
  /// more. Says whether what the player plays changed. Main thread.
  func settle(downloaded: Set<String>) -> Bool {
    !stayingReciters.isEmpty && take(fetched.wrapped, downloaded: downloaded)
  }

  /// Takes `next` as the fetched catalog, kept for the next launch, where each of the `downloaded` reciters it gives
  /// files that aren't on the phone stays on the surahs he has. Says whether what the player plays changed. Main
  /// thread.
  @discardableResult
  private func take(_ next: Read, downloaded: Set<String>) -> Bool {
    let onPhone = { (audio: SurahAudio) in FileManager.default.fileExists(atPath: Files.downloaded(audio.sha256).path) }
    let ids = staying(downloaded, played: reciters, fetched: next.reciters, onPhone: onPhone)
    if next.json == fetched.wrapped.json && ids == stayingReciters { return false }
    // A reciter staying already has the surahs the player plays.
    let stay = ids.isEmpty ? nil : surahsOf(Data(json.utf8), ids)
    let played = stay.flatMap { withStaying(Data(next.json.utf8), $0) }.flatMap { Self.read($0, surahs: surahs) } ?? next
    let changed = played.json != json
    // What stays is kept before the catalog it stays through: ended in between, the phone plays the catalog before
    // with the surahs these reciters stay on, which is what it played.
    let stayKept = stay.map { (try? $0.write(to: Self.keptStaying, options: .atomic)) != nil } ?? Self.forget(Self.keptStaying)
    // Without it, the catalog isn't kept either: the next launch plays the one before and fetches this one again.
    // One that couldn't be kept is kept when the reciters staying change, as this session plays it.
    if stayKept && next.json != keptJson, (try? Data(next.json.utf8).write(to: Self.kept, options: .atomic)) != nil { keptJson = next.json }
    fetched.wrapped = next
    stayingReciters = stay == nil ? [] : ids
    current.wrapped = played
    return changed
  }

  /// Removes a file, if it's there; says whether it's gone.
  private static func forget(_ file: URL) -> Bool {
    (try? FileManager.default.removeItem(at: file)) != nil || !FileManager.default.fileExists(atPath: file.path)
  }

  private static func read(_ data: Data, surahs: [Surah]) -> Read? {
    guard let reciters = try? parseCatalog(data, surahs: surahs) else { return nil }
    let byId = Dictionary(reciters.map { ($0.id, $0) }) { first, _ in first }
    return Read(json: String(decoding: data, as: UTF8.self), reciters: reciters, byId: byId)
  }

  /// The app bundles packages/catalog's JSON (plugin/index.ts).
  private static func bundled(_ name: String) -> URL {
    guard let url = Bundle.main.url(forResource: name, withExtension: "json") else { fatalError("\(name).json isn't in the app") }
    return url
  }
}
