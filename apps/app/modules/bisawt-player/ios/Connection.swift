import Network

/// Offline, Wi-Fi or mobile data, for the dial's dimmed surahs and for downloads
/// that wait for Wi-Fi. An expensive network (mobile data, or a phone's hotspot)
/// counts as mobile data.
final class Connection {
  enum Kind: String { case offline, wifi, cellular }

  let value = Locked(Kind.wifi)
  /// Called on the main thread.
  var onChange: () -> Void = {}
  private let monitor = NWPathMonitor()

  /// Starts watching, and returns once the monitor has said what the phone has, a moment after it starts: until then the
  /// player would take a phone with no connection for online, and Siri's request just after a cold start would play a
  /// surah that can't load, where it should say why.
  func start() {
    let first = DispatchSemaphore(value: 0)
    monitor.pathUpdateHandler = { [weak self] path in
      defer { first.signal() }
      guard let self else { return }
      let kind: Kind = path.status != .satisfied ? .offline : path.isExpensive ? .cellular : .wifi
      guard value.update({ old in
        defer { old = kind }
        return old != kind
      }) else { return }
      log.info("connection: \(kind.rawValue)")
      onMain(onChange)
    }
    monitor.start(queue: DispatchQueue(label: "bisawt.connection"))
    // A millisecond or so; the wait is bounded so a monitor that never says leaves the player as it was.
    _ = first.wait(timeout: .now() + 1)
  }
}
