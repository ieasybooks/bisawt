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

  func start() {
    monitor.pathUpdateHandler = { [weak self] path in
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
  }
}
