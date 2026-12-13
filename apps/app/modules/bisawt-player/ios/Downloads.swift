import Foundation

/// Whole reciters fetched ahead of time and kept, outside the cache's 2 GB, until
/// removed. They download in background sessions, which go on while the app is
/// suspended. On mobile data the screens ask first; a download asked to wait for
/// Wi-Fi runs in a session that never uses an expensive network. A lost connection
/// only pauses a download; one the server can't give stops, and the surahs that
/// arrived stay in the cache, as if played. A downloaded reciter a refreshed catalog
/// gives new files keeps the ones he has until the new ones are in and checked
/// (Library.settle); a new one the server can't give is asked for again at the next
/// launch.
final class Downloads: NSObject {
  enum When: String { case now, wifi }

  /// JSON Record<reciter, Download>, for the screens.
  let status = Locked("{}")
  /// The reciters asked for, downloaded whole or not.
  let reciters = Locked<Set<String>>([])
  /// Called on the main thread; true when surahs came onto the phone or left it.
  var onChange: (_ onPhone: Bool) -> Void = { _ in }

  private static let key = "bisawt.downloads"
  /// The answers that aren't the catalog's file, or tries that failed other than by the connection, as a file the phone
  /// couldn't write or keep, a surah may have before its reciter's download stops (`failed`).
  private static let tries = 3
  /// How long a download a connection error stopped waits before it goes on, if the network doesn't change first.
  private static let retryAfter: DispatchTimeInterval = .seconds(30)
  /// The errors of a connection that comes back: lost, unreachable, too slow, or not allowed on this network for now.
  /// A download they stop waits for it rather than count a try.
  private static let connectionErrors: Set<URLError.Code> = [
    .timedOut, .networkConnectionLost, .notConnectedToInternet, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed,
    .internationalRoamingOff, .callIsActive, .dataNotAllowed,
  ]
  /// What iOS waits on after waking the app for a session's events, by the session's identifier, and the sessions whose
  /// events were all handled before iOS handed it over.
  private static let finishing = Locked((waiting: [String: () -> Void](), done: Set<String>()))
  private let library: Library
  private let connection: Connection
  private let cache: AudioCache
  private let queue = DispatchQueue(label: "bisawt.downloads")
  // On `queue`:
  private var sessions: [When: URLSession] = [:]
  private var asked: [String: When]
  /// By the file's sha256.
  private var tasks: [String: (task: URLSessionDownloadTask, when: When)] = [:]
  private var written: [String: Int64] = [:]
  /// Answers that weren't the catalog's file, by sha256: an HTTP error, or other bytes, or a try that failed other than
  /// by the connection. The third is the last.
  private var failures: [String: Int] = [:]
  /// Downloads a lost connection stopped, until it comes back or `retryAfter` passes.
  private var stalled: Set<String> = []
  /// Where they stopped, when iOS can carry on from there.
  private var resumeData: [String: Data] = [:]
  private var published = Date.distantPast
  /// Whether the tasks from before a relaunch are known, so none is started twice.
  private var restored = false

  init(library: Library, connection: Connection, cache: AudioCache) {
    self.library = library
    self.connection = connection
    self.cache = cache
    let saved = UserDefaults.standard.dictionary(forKey: Self.key) as? [String: String] ?? [:]
    asked = saved.compactMapValues(When.init(rawValue:))
    reciters.wrapped = Set(asked.keys)
  }

  func start() {
    queue.async { [self] in
      let delegateQueue = OperationQueue()
      delegateQueue.underlyingQueue = queue
      delegateQueue.maxConcurrentOperationCount = 1
      for when in [When.now, .wifi] {
        let config = URLSessionConfiguration.background(withIdentifier: Self.session(when))
        config.allowsExpensiveNetworkAccess = when == .now
        config.isDiscretionary = false
        config.sessionSendsLaunchEvents = true
        sessions[when] = URLSession(configuration: config, delegate: self, delegateQueue: delegateQueue)
      }
      publish()
      // Downloads from before the app was closed carry on.
      let found = DispatchGroup()
      for (when, session) in sessions {
        found.enter()
        session.getAllTasks { tasks in
          self.queue.async {
            for case let task as URLSessionDownloadTask in tasks {
              if let sha = task.taskDescription { self.tasks[sha] = (task, when) }
            }
            found.leave()
          }
        }
      }
      found.notify(queue: queue) {
        self.restored = true
        self.sync()
      }
    }
  }

  func start(_ reciter: String, _ when: When) {
    queue.async { [self] in
      asked[reciter] = when
      failures = [:]
      stalled = []
      save()
      sync()
    }
  }

  /// Stops a download, or removes a kept one.
  func remove(_ reciter: String) {
    queue.async { [self] in
      asked[reciter] = nil
      save()
      sync()
    }
  }

  func connectionChanged() {
    queue.async { [self] in
      guard connection.value.wrapped != .offline else { return publish() }
      stalled = []
      sync()
    }
  }

  /// Whether a background session's identifier is one of the downloads'.
  static func owns(_ session: String) -> Bool { [When.now, .wifi].contains { Self.session($0) == session } }

  /// Holds `done`, which tells iOS the events of a session it woke the app for are handled, until they are, or calls it
  /// at once if they are already: the player may have started, and made its sessions, before iOS hands it over.
  static func handleEvents(of session: String, then done: @escaping () -> Void) {
    let handled = finishing.update { finishing -> Bool in
      if finishing.done.remove(session) != nil { return true }
      finishing.waiting[session] = done
      return false
    }
    if handled { DispatchQueue.main.async(execute: done) }
  }

  private static func session(_ when: When) -> String { "\(Bundle.main.bundleIdentifier ?? "bisawt").downloads.\(when.rawValue)" }

  func catalogChanged() { queue.async { self.sync() } }

  // MARK: - On `queue`

  /// The files the downloads asked for, as the fetched catalog has them, by sha256.
  private func wanted() -> [String: (reciter: String, audio: SurahAudio, when: When)] {
    var files: [String: (reciter: String, audio: SurahAudio, when: When)] = [:]
    for (id, when) in asked {
      for audio in library.fetchedReciter(id)?.surahs ?? [] { files[audio.sha256] = (id, audio, when) }
    }
    return files
  }

  /// Starts what's asked for and isn't on the phone, and stops and deletes what isn't asked for any more.
  private func sync() {
    guard restored else { return publish() }
    let wanted = wanted()
    var onPhone = false
    for (sha, running) in tasks where wanted[sha]?.when != running.when {
      running.task.cancel()
      tasks[sha] = nil
      written[sha] = nil
    }
    for (sha, file) in wanted where tasks[sha] == nil && failures[sha, default: 0] < Self.tries && !Files.isDownloaded(file.audio) {
      // A surah kept as it streamed needn't be fetched again.
      if cache.take(sha, to: Files.downloaded(sha)) {
        onPhone = true
        continue
      }
      guard !stalled.contains(sha), let session = sessions[file.when] else { continue }
      let task =
        resumeData.removeValue(forKey: sha).map(session.downloadTask(withResumeData:))
        ?? session.downloadTask(with: Library.base.appendingPathComponent(file.audio.file))
      task.taskDescription = sha
      tasks[sha] = (task, file.when)
      task.resume()
    }
    // A removed reciter's files, and files a refreshed catalog replaced once the reciter no longer stays on them.
    let kept = Set(asked.keys.flatMap { library.recordings(of: $0).map(\.sha256) })
    for file in (try? FileManager.default.contentsOfDirectory(at: Files.downloads, includingPropertiesForKeys: nil)) ?? []
    where !kept.contains(Files.sha256(named: file)) {
      try? FileManager.default.removeItem(at: file)
      onPhone = true
    }
    publish(onPhone: onPhone)
  }

  private func publish(onPhone: Bool = false) {
    published = Date()
    var downloads: [String: [String: Any]] = [:]
    for (reciter, when) in asked {
      guard let surahs = library.reciter(reciter)?.surahs else { continue }
      let kept = surahs.filter(Files.isDownloaded)
      if kept.count == surahs.count {
        downloads[reciter] = ["kind": "kept"]
      } else if when == .wifi && connection.value.wrapped != .wifi {
        downloads[reciter] = ["kind": "waiting"]
      } else {
        let bytes = kept.reduce(0) { $0 + $1.bytes } + surahs.reduce(0) { $0 + Int(written[$1.sha256] ?? 0) }
        downloads[reciter] = ["kind": "downloading", "bytes": bytes]
      }
    }
    let json = String(decoding: try! JSONSerialization.data(withJSONObject: downloads, options: .sortedKeys), as: UTF8.self)
    let changed = status.update { status in
      defer { status = json }
      return status != json
    }
    if changed || onPhone { onMain { self.onChange(onPhone) } }
  }

  private func save() {
    UserDefaults.standard.set(asked.mapValues(\.rawValue), forKey: Self.key)
    reciters.wrapped = Set(asked.keys)
  }

  /// The server didn't give the catalog's file, or the phone couldn't keep it, which may yet change: `tries` times, and
  /// the reciter's download stops. A reciter a refreshed catalog gave the file to, who stays on the surahs he has
  /// meanwhile (Library.settle), keeps them, and the file is asked for again at the next launch.
  private func failed(_ sha: String) {
    failures[sha, default: 0] += 1
    guard failures[sha]! >= Self.tries, let reciter = wanted()[sha]?.reciter else { return }
    if newWhileStaying(library.reciters, reciter: reciter, sha256: sha) {
      return log.error("\(sha, privacy: .public) can't be fetched: \(reciter, privacy: .public) stays on the surahs he has")
    }
    log.error("download of \(reciter, privacy: .public) stopped: \(sha, privacy: .public) can't be fetched")
    asked[reciter] = nil
    save()
    cache.give(library.recordings(of: reciter))
    sync()
  }
}

extension Downloads: URLSessionDownloadDelegate {
  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    guard let id = session.configuration.identifier else { return }
    let done = Self.finishing.update { finishing -> (() -> Void)? in
      if let done = finishing.waiting.removeValue(forKey: id) { return done }
      finishing.done.insert(id)
      return nil
    }
    // As Apple asks: on the main thread, once the events are handled.
    if let done { DispatchQueue.main.async(execute: done) }
  }

  func urlSession(
    _ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData _: Int64, totalBytesWritten: Int64,
    totalBytesExpectedToWrite _: Int64
  ) {
    guard let sha = downloadTask.taskDescription else { return }
    written[sha] = totalBytesWritten
    // Twice a second is enough for a progress figure.
    if Date().timeIntervalSince(published) > 0.5 { publish() }
  }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    guard let sha = downloadTask.taskDescription else { return }
    let status = (downloadTask.response as? HTTPURLResponse)?.statusCode
    guard status == 200, sha256(of: location) == sha else {
      log.error("download \(sha, privacy: .public): HTTP \(String(describing: status)), or not the catalog's file")
      return failed(sha)
    }
    try? FileManager.default.removeItem(at: Files.downloaded(sha))
    do {
      try FileManager.default.moveItem(at: location, to: Files.downloaded(sha))
    } catch {
      // As with a full phone: it counts as a try, so it isn't fetched again for ever.
      log.error("download \(sha, privacy: .public): \(error, privacy: .public)")
      return failed(sha)
    }
    // Said as it lands, also when iOS woke the app for it before the tasks running are known: the last of a staying
    // reciter's new files lets him take them (Player.settle).
    written[sha] = nil
    publish(onPhone: true)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let sha = task.taskDescription, tasks[sha]?.task === task else { return }
    tasks[sha] = nil
    written[sha] = nil
    if let error, (error as? URLError)?.code != .cancelled {
      log.error("download \(sha, privacy: .public): \(error, privacy: .public)")
      if let lost = error as? URLError, Self.connectionErrors.contains(lost.code) {
        stalled.insert(sha)
        resumeData[sha] = lost.downloadTaskResumeData
        // A lost connection goes on when the phone's network changes (connectionChanged); one that timed out on a
        // network that stays may see no change, so it goes on after a while either way, or once the app is back if
        // iOS suspends it first.
        queue.asyncAfter(deadline: .now() + Self.retryAfter) { [self] in
          if stalled.remove(sha) != nil { sync() }
        }
      } else {
        // Any other, as a file iOS couldn't write before handing it over, counts as a try, so it isn't fetched again for
        // ever.
        failed(sha)
      }
    }
    sync()
  }
}
