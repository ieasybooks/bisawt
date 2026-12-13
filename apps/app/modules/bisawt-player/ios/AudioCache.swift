import AVFoundation
import UniformTypeIdentifiers

/// Surahs kept as they stream, up to 2 GB, dropping the least recently played
/// first, so yesterday's listening works in a tunnel.
///
/// A surah that isn't on the phone plays through a resource loader: AVPlayer asks
/// it for byte ranges, and it fetches them from our storage into a sparse file,
/// recording which ranges it has, and answers from that file. While the surah
/// plays, the loader goes on to fetch the rest; once every byte is in and the
/// checksum matches the catalog's, the whole file is kept. A surah on the phone,
/// kept or downloaded, plays from its file.
final class AudioCache: NSObject {
  /// As the phone's storage settings count 2 GB, and as Android keeps.
  static let limit: Int64 = 2_000_000_000
  private static let scheme = "bisawt-stream"
  /// How far ahead of the bytes being fetched a request may start and still wait for them.
  private static let soon = 1 << 20
  /// How far past where it starts AVPlayer may read a surah while paused: enough to start at once when played.
  private static let paused = 1 << 20
  /// The most handed to AVPlayer at once, so a request to the end of a long surah doesn't read it all into memory.
  private static let chunk = 1 << 20

  /// Called on the main thread when a surah is kept or dropped.
  var onChange: () -> Void = {}

  private let queue = DispatchQueue(label: "bisawt.cache")
  private lazy var session: URLSession = {
    let delegateQueue = OperationQueue()
    delegateQueue.underlyingQueue = queue
    delegateQueue.maxConcurrentOperationCount = 1
    return URLSession(configuration: .default, delegate: self, delegateQueue: delegateQueue)
  }()
  // On `queue`:
  private var streams: [String: Stream] = [:]
  /// The sha256 of the player's surah, and whether it plays.
  private var current: String?
  private var listening = false

  /// Drops what's past the limit since the last launch, once `onChange` is set.
  func start() {
    queue.async { self.evict() }
  }

  /// The surah's file for AVPlayer, from the phone or through the loader. Main thread.
  func asset(for audio: SurahAudio) -> AVURLAsset {
    let file = Files.onPhone(audio)
    queue.async {
      self.current = audio.sha256
      for stream in self.streams.values where stream.audio.sha256 != audio.sha256 { self.close(stream) }
      if let file {
        // Least recently played goes first.
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: file.path)
      } else if self.streams[audio.sha256] == nil {
        self.streams[audio.sha256] = Stream(audio)
      }
    }
    if let file { return AVURLAsset(url: file) }
    let asset = AVURLAsset(url: URL(string: "\(Self.scheme)://surah/\(audio.sha256).mp3")!)
    asset.resourceLoader.setDelegate(self, queue: queue)
    return asset
  }

  /// Only while the player plays does the loader fetch more of its surah than AVPlayer asks for.
  func listen(_ listening: Bool) {
    queue.async {
      self.listening = listening
      if let stream = self.current.flatMap({ self.streams[$0] }) { self.fetch(stream) }
    }
  }

  /// Moves a kept surah out of the cache, into a reciter's download. Any thread.
  func take(_ sha256: String, to destination: URL) -> Bool {
    queue.sync { (try? FileManager.default.moveItem(at: Files.cached(sha256), to: destination)) != nil }
  }

  /// Moves the surahs of a download that stopped into the cache, where they go in their turn. Any thread.
  func give(_ surahs: [SurahAudio]) {
    queue.sync {
      for audio in surahs { try? FileManager.default.moveItem(at: Files.downloaded(audio.sha256), to: Files.cached(audio.sha256)) }
      evict()
    }
  }

  // MARK: - Answering AVPlayer

  private func serve(_ stream: Stream) {
    var more = false
    stream.requests.removeAll { request in
      if request.isCancelled { return true }
      if let info = request.contentInformationRequest {
        info.contentType = UTType.mp3.identifier
        info.contentLength = Int64(stream.audio.bytes)
        info.isByteRangeAccessSupported = true
      }
      guard let data = request.dataRequest else {
        request.finishLoading()
        return true
      }
      let end = stream.end(of: data)
      let from = Int(data.currentOffset)
      let to = min(stream.have.end(of: from), end, from + Self.chunk)
      if to > from {
        guard let bytes = stream.read(from..<to) else {
          request.finishLoading(with: CocoaError(.fileReadUnknown))
          return true
        }
        data.respond(with: bytes)
      }
      if to >= end {
        request.finishLoading()
        return true
      }
      more = more || to == from + Self.chunk
      return false
    }
    if more { queue.async { self.serve(stream) } }
    fetch(stream)
  }

  /// Fetches what AVPlayer waits for, or, while the surah plays and AVPlayer has
  /// what it needs, the rest of the file.
  private func fetch(_ stream: Stream) {
    let filling = listening && current == stream.audio.sha256
    let wanted = stream.requests.compactMap(\.dataRequest).compactMap { request in
      // AVPlayer asks for the rest of the file even while paused.
      let end = filling ? stream.end(of: request) : min(stream.end(of: request), Int(request.requestedOffset) + Self.paused)
      return stream.have.missing(from: Int(request.currentOffset), to: end)
    }.min()
    if let task = stream.task {
      if let wanted {
        if (stream.fetched...stream.fetched + Self.soon).contains(wanted) { return }
      } else if filling {
        return
      }
      task.cancel()
      stream.task = nil
      stream.save()
    }
    guard let start = wanted ?? (filling ? stream.have.missing(from: 0, to: stream.audio.bytes) : nil) else {
      if stream.have.covers(stream.audio.bytes) && !stream.checking && !stream.kept { keep(stream) }
      return
    }
    let end = stream.have.start(after: start) ?? stream.audio.bytes
    var request = URLRequest(url: Library.base.appendingPathComponent(stream.audio.file))
    request.setValue("bytes=\(start)-\(end - 1)", forHTTPHeaderField: "Range")
    let task = session.dataTask(with: request)
    task.taskDescription = stream.audio.sha256
    stream.task = task
    stream.fetched = start
    task.resume()
  }

  /// Every byte is in: kept if it's the catalog's file, else fetched again.
  private func keep(_ stream: Stream) {
    stream.checking = true
    stream.save()
    let part = stream.part
    DispatchQueue.global(qos: .utility).async {
      let good = sha256(of: part) == stream.audio.sha256
      self.queue.async {
        stream.checking = false
        guard good else {
          log.error("\(stream.audio.file, privacy: .public) doesn't match its checksum; fetching it again")
          stream.reset()
          if self.streams[stream.audio.sha256] === stream { self.fetch(stream) }
          return
        }
        // The open file moves with its name, so AVPlayer goes on reading it.
        try? FileManager.default.moveItem(at: part, to: Files.cached(stream.audio.sha256))
        try? FileManager.default.removeItem(at: stream.rangesFile)
        stream.kept = true
        log.info("kept \(stream.audio.file, privacy: .public)")
        self.evict()
        onMain(self.onChange)
      }
    }
  }

  private func close(_ stream: Stream) {
    stream.task?.cancel()
    stream.task = nil
    stream.save()
    streams[stream.audio.sha256] = nil
    // What came of a surah left part way counts toward the limit too, now that no stream holds it.
    evict()
  }

  /// Drops the least recently played surahs, whole or in part, until the cache fits in its limit.
  private func evict() {
    let keys: Set<URLResourceKey> = [.totalFileAllocatedSizeKey, .contentModificationDateKey]
    let files = (try? FileManager.default.contentsOfDirectory(at: Files.cache, includingPropertiesForKeys: Array(keys))) ?? []
    var surahs: [String: (bytes: Int64, played: Date, files: [URL])] = [:]
    for file in files {
      let values = try? file.resourceValues(forKeys: keys)
      let sha = Files.sha256(named: file)
      let entry = surahs[sha] ?? (0, .distantPast, [])
      let played = values?.contentModificationDate ?? .distantPast
      surahs[sha] = (entry.bytes + Int64(values?.totalFileAllocatedSize ?? 0), max(entry.played, played), entry.files + [file])
    }
    var total = surahs.values.reduce(0) { $0 + $1.bytes }
    var dropped = false
    for (sha, surah) in surahs.sorted(by: { $0.value.played < $1.value.played }) where total > Self.limit && sha != current {
      surah.files.forEach { try? FileManager.default.removeItem(at: $0) }
      total -= surah.bytes
      dropped = true
    }
    if dropped { onMain(onChange) }
  }
}

extension AudioCache: AVAssetResourceLoaderDelegate {
  func resourceLoader(
    _ loader: AVAssetResourceLoader, shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest
  ) -> Bool {
    guard let url = request.request.url, url.scheme == Self.scheme, let stream = streams[url.deletingPathExtension().lastPathComponent]
    else { return false }
    stream.requests.append(request)
    serve(stream)
    return true
  }

  func resourceLoader(_ loader: AVAssetResourceLoader, didCancel request: AVAssetResourceLoadingRequest) {
    for stream in streams.values { stream.requests.removeAll { $0 === request } }
  }
}

extension AudioCache: URLSessionDataDelegate {
  private func stream(of task: URLSessionTask) -> Stream? {
    guard let stream = streams[task.taskDescription ?? ""], stream.task === task else { return nil }
    return stream
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard let stream = stream(of: dataTask), let http = response as? HTTPURLResponse else { return completionHandler(.cancel) }
    // The size the server gives must be the catalog's, or it's another file.
    let total: Int?
    switch http.statusCode {
    case 206: total = (http.value(forHTTPHeaderField: "Content-Range")?.split(separator: "/").last).flatMap { Int($0) }
    case 200:
      // A server that ignores the range sends the whole file.
      stream.fetched = 0
      total = Int(http.expectedContentLength)
    default: total = nil
    }
    guard total == stream.audio.bytes else {
      log.error("\(stream.audio.file, privacy: .public): HTTP \(http.statusCode), \(String(describing: total)) bytes")
      stream.fail(URLError(.badServerResponse))
      return completionHandler(.cancel)
    }
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard let stream = stream(of: dataTask) else { return }
    guard stream.write(data) else {
      // As with a full disk: what AVPlayer waits for fails, which reaches the player as an interruption.
      log.error("\(stream.audio.file, privacy: .public): can't write to the cache")
      dataTask.cancel()
      stream.task = nil
      return stream.fail(CocoaError(.fileWriteUnknown))
    }
    serve(stream)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let stream = stream(of: task) else { return }
    stream.task = nil
    stream.save()
    if let error {
      log.error("\(stream.audio.file, privacy: .public): \(error, privacy: .public)")
      stream.fail(error)
    } else {
      fetch(stream)
    }
  }
}

/// A surah not yet on the phone: what AVPlayer asks of it, and the ranges of it
/// fetched so far, which are kept with it between launches.
private final class Stream {
  let audio: SurahAudio
  let part: URL
  let rangesFile: URL
  var have: Ranges
  var requests: [AVAssetResourceLoadingRequest] = []
  var task: URLSessionDataTask?
  /// The next byte the running task writes.
  var fetched = 0
  var checking = false
  /// The whole file is in the cache, checked; the stream reads it from there.
  var kept = false
  private var handle: FileHandle?
  private var unsaved = 0

  init(_ audio: SurahAudio) {
    self.audio = audio
    part = Files.part(audio.sha256)
    rangesFile = Files.ranges(audio.sha256)
    let saved = (try? Data(contentsOf: rangesFile)).flatMap { try? JSONDecoder().decode(Ranges.self, from: $0) }
    if let saved, FileManager.default.fileExists(atPath: part.path) {
      have = saved
    } else {
      have = Ranges()
      FileManager.default.createFile(atPath: part.path, contents: nil)
    }
    handle = try? FileHandle(forUpdating: part)
  }

  /// Where a request of AVPlayer's ends.
  func end(of request: AVAssetResourceLoadingDataRequest) -> Int {
    request.requestsAllDataToEndOfResource ? audio.bytes : min(audio.bytes, Int(request.requestedOffset) + request.requestedLength)
  }

  func read(_ range: Range<Int>) -> Data? {
    try? handle?.seek(toOffset: UInt64(range.lowerBound))
    return try? handle?.read(upToCount: range.count)
  }

  /// Whether the bytes went into the file.
  func write(_ data: Data) -> Bool {
    guard let handle, (try? handle.seek(toOffset: UInt64(fetched))) != nil, (try? handle.write(contentsOf: data)) != nil else { return false }
    have.add(fetched..<fetched + data.count)
    fetched += data.count
    unsaved += data.count
    if unsaved > 4 << 20 { save() }
    return true
  }

  /// Saves the ranges after the bytes, so they never claim bytes the file doesn't have.
  func save() {
    guard !kept else { return }
    try? handle?.synchronize()
    try? JSONEncoder().encode(have).write(to: rangesFile, options: .atomic)
    unsaved = 0
  }

  func fail(_ error: Error) {
    requests.forEach { $0.finishLoading(with: error) }
    requests = []
  }

  func reset() {
    have = Ranges()
    try? handle?.truncate(atOffset: 0)
    save()
  }
}

/// Byte ranges, in order and apart.
struct Ranges: Codable {
  private var ranges: [Range<Int>] = []

  mutating func add(_ range: Range<Int>) {
    var merged = range
    ranges.removeAll { other in
      guard other.overlaps(merged) || other.upperBound == merged.lowerBound || merged.upperBound == other.lowerBound else { return false }
      merged = min(merged.lowerBound, other.lowerBound)..<max(merged.upperBound, other.upperBound)
      return true
    }
    ranges.append(merged)
    ranges.sort { $0.lowerBound < $1.lowerBound }
  }

  /// Where the range holding `offset` ends; `offset` itself if none does.
  func end(of offset: Int) -> Int { ranges.first { $0.contains(offset) }?.upperBound ?? offset }

  /// The first byte from `offset` that isn't in, if there's one before `end`.
  func missing(from offset: Int, to end: Int) -> Int? {
    let at = self.end(of: offset)
    return at < end ? at : nil
  }

  /// Where the first range after `offset` starts.
  func start(after offset: Int) -> Int? { ranges.first { $0.lowerBound > offset }?.lowerBound }

  func covers(_ bytes: Int) -> Bool { ranges.count == 1 && ranges[0] == 0..<bytes }
}
