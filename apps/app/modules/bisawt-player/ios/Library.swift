import Foundation

/// The catalog the player plays from: the copy the app ships at the first launch, then
/// the one last refreshed from our storage, kept on the phone either way, so the car has
/// everything even with no connection. A downloaded reciter it gives new files
/// plays on from the surahs the phone has until they're on it too
/// (Core/Staying.swift). Its reciters and JSON are read from any thread; a catalog to take, and who stays
/// through it, are worked out and kept on its own queue, and taken on the main thread.
final class Library: @unchecked Sendable {
  /// Where the audio and the catalog are served, as Info.plist says (plugin/index.ts).
  static let base: URL = {
    guard let base = Bundle.main.object(forInfoDictionaryKey: "BisawtAudioBase") as? String, let url = URL(string: base) else {
      fatalError("BisawtAudioBase is missing from Info.plist")
    }
    return url
  }()
  /// The catalog last fetched, or shipped, and the surahs each staying reciter has through it, in one file, so the
  /// next launch never reads one without the other: `catalog` is its JSON as fetched, to tell a fetch with nothing
  /// new, and `staying` the surahs by reciter.
  private static let kept = Files.support.appendingPathComponent("catalog.json")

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
  /// The staying reciters. Read on `queue`, which waits while the main thread changes them.
  private var stayingReciters: Set<String>
  /// Set while the catalog is fetched, and once a fetch has worked: one at a time, and none after.
  private let fetching = Locked(false)
  /// Where a catalog to take is worked out and kept (take), one at a time, each from the one before: the JSON passes
  /// that make the catalog played with a staying reciter held the main thread for a fifth of a second on a simulator.
  private let queue = DispatchQueue(label: "bisawt.catalog")
  /// The names spoken requests are found by, for the reciters they were worked out from.
  private let named = Locked<Names?>(nil)

  init() {
    surahs = try! JSONDecoder().decode([Surah].self, from: Data(contentsOf: Self.bundled("surahs")))
    precondition(surahs.count == surahCount, "surahs.json has \(surahs.count) surahs")
    let kept = (try? Data(contentsOf: Self.kept)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    let catalog = (kept?["catalog"] as? String).flatMap { [surahs] in Self.read(Data($0.utf8), surahs: surahs) }
    guard let read = catalog ?? Self.read(try! Data(contentsOf: Self.bundled("catalog")), surahs: surahs) else {
      fatalError("the catalog the app ships has no reciters")
    }
    // Kept from the first launch on, so an app update that ships another catalog plays this one until our storage is
    // reached: a downloaded reciter it gives new files then stays on the ones he has, rather than losing them.
    if catalog == nil, !Self.keep(read.json, staying: nil) { log.error("catalog not kept: the phone may be full") }
    fetched = Locked(read)
    let stay: [String: Any] = catalog == nil ? [:] : kept?["staying"] as? [String: Any] ?? [:]
    let played = stay.isEmpty ? nil : (try? JSONSerialization.data(withJSONObject: stay))
      .flatMap { [surahs] in withStaying(Data(read.json.utf8), $0, surahs: surahs) }
      .flatMap { [surahs] in Self.read($0, surahs: surahs) }
    current = Locked(played ?? read)
    stayingReciters = played == nil ? [] : Set(stay.keys)
  }

  var json: String { current.wrapped.json }
  /// In the app's order.
  var reciters: [Reciter] { current.wrapped.reciters }

  func reciter(_ id: String) -> Reciter? { current.wrapped.byId[id] }

  /// The names spoken requests are found by (Core/Search.swift), for the catalog played: worked out once for each, from
  /// the spellings the app bundles from packages/quran (plugin/index.ts).
  var names: Names {
    let reciters = reciters
    return named.update { named in
      if let named, named.reciters == reciters { return named }
      let names = try! Names(
        surahs: surahs, reciters: reciters, surahSpellings: Data(contentsOf: Self.bundled("surah-spellings")),
        reciterSpellings: Data(contentsOf: Self.bundled("reciter-spellings")))
      named = names
      return names
    }
  }

  /// A reciter as the fetched catalog has him, which may differ from the one the player plays while he stays.
  func fetchedReciter(_ id: String) -> Reciter? { fetched.wrapped.byId[id] }

  /// A reciter's surahs as the player plays them and as the fetched catalog has them: what his download keeps.
  func recordings(of id: String) -> [SurahAudio] { (reciter(id)?.surahs ?? []) + (fetchedReciter(id)?.surahs ?? []) }

  /// A surah of the player's reciter, whom the rules keep in the catalog.
  func audio(_ reciter: String, _ surah: Int) -> SurahAudio { self.reciter(reciter)!.surahs[surah - 1] }

  /// Fetches the catalog from our storage, so new reciters and timing fixes need no release. A new one is
  /// taken with the reciters `downloaded` says are (take), and `changed` runs on the main thread once it is. A fetch
  /// that fails, or a catalog the phone can't keep, is tried again at the next call, which the player makes when the
  /// connection comes back.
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
      self.queue.async {
        guard String(decoding: data, as: UTF8.self) != self.fetched.wrapped.json, let read = Self.read(data, surahs: self.surahs) else { return }
        if !self.take(read, downloaded: downloaded(), { _ in changed() }) { self.fetching.wrapped = false }
      }
    }.resume()
  }

  /// A staying reciter takes the fetched surahs once they're all on the phone, or once he isn't downloaded any
  /// more (take). If the reciters staying change, `changed` runs on the main thread once they have, told whether a
  /// reciter's surah is another recording now.
  func settle(downloaded: @escaping () -> Set<String>, _ changed: @escaping (_ replaced: (_ reciter: String, _ surah: Int) -> Bool) -> Void) {
    queue.async {
      if !self.stayingReciters.isEmpty { self.take(self.fetched.wrapped, downloaded: downloaded(), changed) }
    }
  }

  /// Takes `next` as the fetched catalog, where each of the `downloaded` reciters it gives files that aren't on the
  /// phone stays on the surahs he has, once both are kept for the next launch: a launch that read a catalog other than
  /// the one played, or nobody staying through it, would have the downloads' tidy-up remove the files the player came
  /// to rely on. Worked out and kept on `queue`, then taken on the main thread, where the player reads it, and
  /// `changed` runs there, told whether a reciter's surah is another recording now. Says whether it took anything new.
  @discardableResult
  private func take(_ next: Read, downloaded: Set<String>, _ changed: (_ replaced: (String, Int) -> Bool) -> Void) -> Bool {
    let played = current.wrapped
    let ids = staying(downloaded, played: played.reciters, fetched: next.reciters, onPhone: Files.isDownloaded)
    if next.json == fetched.wrapped.json && ids == stayingReciters { return false }
    // A reciter staying already has the surahs the player plays.
    let stay = ids.isEmpty ? nil : surahsOf(Data(played.json.utf8), ids, surahs: surahs)
    let playing = stay.flatMap { withStaying(Data(next.json.utf8), $0, surahs: surahs) }.flatMap { Self.read($0, surahs: surahs) } ?? next
    guard Self.keep(next.json, staying: stay) else {
      log.error("catalog not kept: the phone may be full")
      return false
    }
    // Between the player's own steps. The next take waits for this one, so it starts from it.
    DispatchQueue.main.sync {
      fetched.wrapped = next
      stayingReciters = stay == nil ? [] : ids
      current.wrapped = playing
      changed { reciter, surah in played.byId[reciter]?.surahs[surah - 1] != playing.byId[reciter]?.surahs[surah - 1] }
    }
    return true
  }

  /// Writes the kept file whole or not at all; says which.
  private static func keep(_ catalog: String, staying: Data?) -> Bool {
    var kept: [String: Any] = ["catalog": catalog]
    if let staying { kept["staying"] = try? JSONSerialization.jsonObject(with: staying) }
    guard let data = try? JSONSerialization.data(withJSONObject: kept) else { return false }
    return (try? data.write(to: Self.kept, options: .atomic)) != nil
  }

  private static func read(_ data: Data, surahs: [Surah]) -> Read? {
    guard let reciters = try? parseCatalog(data, surahs: surahs) else { return nil }
    let byId = Dictionary(reciters.map { ($0.id, $0) }) { first, _ in first }
    return Read(json: String(decoding: data, as: UTF8.self), reciters: reciters, byId: byId)
  }

  /// The app bundles packages/catalog's JSON, and packages/quran's spellings (plugin/index.ts).
  private static func bundled(_ name: String) -> URL {
    guard let url = Bundle.main.url(forResource: name, withExtension: "json") else { fatalError("\(name).json isn't in the app") }
    return url
  }
}
