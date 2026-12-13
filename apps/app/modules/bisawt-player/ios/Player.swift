import AVFoundation
import Foundation
import MediaPlayer

/// What changed, named as the screens' events.
enum Change: String, CaseIterable {
  case state = "onState"
  case catalog = "onCatalog"
  case favourites = "onFavourites"
  case connection = "onConnection"
  case onPhone = "onOnPhone"
  case downloads = "onDownloads"
  case lang = "onLang"
}

/// Bisawt's player: the rules in Core driving an AVPlayer. It starts once per
/// process, from whichever needs it first (the app's module, the downloads iOS
/// wakes the app for, CarPlay's scene and Siri's requests), so the lock screen
/// and the car work with no JavaScript running. It lives on the main thread;
/// what the JavaScript thread reads is kept in `Locked` copies.
final class Player: NSObject {
  static let shared = Player()

  let library = Library()
  let favourites = Favourites()
  let language = Language()
  let cache = AudioCache()
  let connection = Connection()
  let downloads: Downloads

  private let rules: Rules
  private(set) var state: State
  /// The state as JSON, for the screens.
  let stateJSON = Locked("")
  /// Where the player is in the surah's file, for the ring.
  let position = Locked(["ms": 0, "duration": 0])
  /// The sha256 of the surah the player holds, ready to play, whole or in part: with no connection it plays on from
  /// what it has, though the surah isn't whole on the phone.
  let held = Locked<String?>(nil)

  let avPlayer = AVPlayer()
  /// Where a loading file starts, once it's ready; the playhead reads 0 until then.
  private var pendingStart: Int?
  /// Seeks still under way, before which the playhead reads where it was.
  private var seeking = 0
  /// An interruption paused playback, which resumes if iOS says so when it ends, unless the listener chose since (apply).
  private var resumeAfterInterruption = false
  private var itemStatus: NSKeyValueObservation?
  private var timeControlStatus: NSKeyValueObservation?
  private var timeObserver: Any?
  private let listeners = Locked([UUID: (Change) -> Void]())
  /// The last surah's picture on the lock screen, made again only for another surah, as the title changes with every
  /// ayah (NowPlaying.swift).
  var shownArtwork: (surah: Int, artwork: MPMediaItemArtwork)?

  private static let saved = "bisawt.player"

  private override init() {
    rules = Rules(
      reciters: { [library] in library.reciters.map(\.id) },
      timings: { [library] reciter, surah in library.audio(reciter, surah).timing },
      playable: { [library, connection, held] reciter, surah in Self.playable(library.audio(reciter, surah), connection, held) })
    let launched = rules.launch(Self.kept())
    state = launched.state
    downloads = Downloads(library: library, connection: connection, cache: cache)
    super.init()
    cache.onChange = { [weak self] in self?.emit(.onPhone) }
    favourites.onChange = { [weak self] in self?.emit(.favourites) }
    language.onChange = { [weak self] in
      self?.emit(.lang)
      onMain { self?.updateNowPlaying() }
    }
    connection.onChange = { [weak self] in
      guard let self else { return }
      emit(.connection)
      downloads.connectionChanged()
      // A phone that started offline, as in a tunnel or the car, refreshes once it's back.
      if connection.value.wrapped != .offline { refresh() }
    }
    downloads.onChange = { [weak self] onPhone in
      self?.emit(.downloads)
      guard onPhone else { return }
      self?.emit(.onPhone)
      self?.settle()
    }
    // The first state is ready for the screens before the audio is.
    publish()
    cache.start()
    connection.start()
    downloads.start()
    onMain {
      self.setUp()
      launched.commands.forEach(self.run)
      self.settle()
      self.refresh()
    }
  }

  /// Calls `listener` on the main thread with each change, until the returned function is called.
  func listen(_ listener: @escaping (Change) -> Void) -> () -> Void {
    let id = UUID()
    listeners.update { $0[id] = listener }
    return { [listeners] in listeners.update { $0[id] = nil } }
  }

  func emit(_ change: Change) {
    onMain { self.listeners.wrapped.values.forEach { $0(change) } }
  }

  /// Runs an event through the rules and carries out their commands, on the main thread, from any thread.
  func send(_ event: Event) {
    onMain { self.apply(event) }
  }

  private func apply(_ event: Event) {
    switch event {
    case .position, .ended, .interrupted, .refreshed, .setSleep:
      break
    default:
      // The listener's own choice, as to play, pause or open another surah, stands over a call's end that would resume.
      resumeAfterInterruption = false
    }
    let next = rules.step(state, event)
    let changed = next.state != state
    state = next.state
    next.commands.forEach(run)
    guard changed else { return }
    cache.listen(state.playing)
    publish()
    save()
    updateNowPlaying()
    emit(.state)
  }

  /// A play or pause press from outside the app: the lock screen, Control Center, headphones.
  func press(_ play: Bool) {
    if play != state.playing {
      send(.toggle(now: now()))
    } else if !play {
      // Paused already by a call, and now by the listener too, so it stays paused when the call ends.
      resumeAfterInterruption = false
    }
  }

  /// A step back or on by ayah from outside the screens, as the car's buttons, from where the playhead is.
  func stepAyah(by: Int) {
    onMain { self.send(.stepAyah(by: by, ms: self.playhead(at: self.avPlayer.currentTime()) ?? self.position.wrapped["ms"] ?? 0)) }
  }

  /// Whether a reciter's surah can play now, as the rules ask: with a connection, from its file on the phone, or from
  /// what the player holds of it.
  func playable(_ reciter: String, _ surah: Int) -> Bool { Self.playable(library.audio(reciter, surah), connection, held) }

  private static func playable(_ audio: SurahAudio, _ connection: Connection, _ held: Locked<String?>) -> Bool {
    connection.value.wrapped != .offline || Files.onPhone(audio) != nil || held.wrapped == audio.sha256
  }

  /// The surahs of `reciter` that play with no connection.
  func onPhone(_ reciter: String) -> [Int] {
    guard let reciter = library.reciter(reciter) else { return [] }
    let here = Files.names()
    let holding = held.wrapped
    return reciter.surahs.enumerated().compactMap { here.contains(Files.name($1.sha256)) || $1.sha256 == holding ? $0 + 1 : nil }
  }

  // MARK: - Carrying out the rules' commands

  private func run(_ command: Command) {
    switch command {
    case let .load(reciter, surah, ms, _):
      // Whether it plays once loaded is the state's, which may change while it loads.
      load(library.audio(reciter, surah), at: ms)
    case let .seek(ms):
      // The ring shows where the player goes, though a loading file gets there only once it's ready.
      position.update { $0["ms"] = ms }
      if pendingStart != nil {
        pendingStart = ms
      } else if avPlayer.currentItem?.status == .failed {
        // AVPlayer raises an exception on a seek in a file that failed; play loads it again from here.
      } else {
        seek(to: ms)
      }
    case .play:
      // A file that failed to load, as with no connection, loads again where the player is.
      if avPlayer.currentItem?.status == .failed {
        load(library.audio(state.reciter, state.surah), at: position.wrapped["ms"] ?? 0)
      } else if pendingStart == nil {
        play()
      }
    case .pause:
      avPlayer.pause()
    }
  }

  private func load(_ audio: SurahAudio, at ms: Int) {
    let item = AVPlayerItem(asset: cache.asset(for: audio))
    itemStatus = item.observe(\.status) { [weak self] item, _ in onMain { self?.statusChanged(item) } }
    pendingStart = ms
    hold(nil)
    position.wrapped = ["ms": ms, "duration": audio.duration]
    // A playing AVPlayer would start the new file from its beginning before the seek to the ayah;
    // it plays once the file is ready, if the state says so.
    avPlayer.pause()
    avPlayer.replaceCurrentItem(with: item)
  }

  private func statusChanged(_ item: AVPlayerItem) {
    guard item === avPlayer.currentItem else { return }
    switch item.status {
    case .readyToPlay:
      guard let ms = pendingStart else { return }
      pendingStart = nil
      hold(library.audio(state.reciter, state.surah).sha256)
      if ms > 0 { seek(to: ms) }
      if state.playing { play() }
      updateNowPlaying()
    case .failed:
      let url = (item.asset as? AVURLAsset)?.url
      log.error("can't play \(String(describing: url), privacy: .public): \(String(describing: item.error), privacy: .public)")
      pendingStart = nil
      hold(nil)
      if state.playing { send(.interrupted) }
    default:
      break
    }
  }

  /// The surah the player holds plays with no connection, so the screens hear when it changes, before the state that
  /// may follow.
  private func hold(_ sha256: String?) {
    guard held.update({ old in
      defer { old = sha256 }
      return old != sha256
    }) else { return }
    emit(.onPhone)
  }

  private func seek(to ms: Int) {
    seeking += 1
    avPlayer.seek(to: CMTime(value: CMTimeValue(ms), timescale: 1000), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
      onMain {
        self?.seeking -= 1
        self?.updateNowPlaying()
      }
    }
  }

  private func play() {
    do {
      try AVAudioSession.sharedInstance().setActive(true)
    } catch {
      log.error("audio session: \(error, privacy: .public)")
    }
    avPlayer.play()
  }

  // MARK: - What AVPlayer and iOS report

  private func setUp() {
    do {
      try AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
    } catch {
      log.error("audio session category: \(error, privacy: .public)")
    }
    setUpRemoteCommands()
    timeControlStatus = avPlayer.observe(\.timeControlStatus) { [weak self] _, _ in onMain { self?.updateNowPlaying() } }

    timeObserver = avPlayer.addPeriodicTimeObserver(forInterval: CMTime(value: 250, timescale: 1000), queue: .main) { [weak self] time in
      self?.moved(to: time)
    }
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(ended), name: AVPlayerItem.didPlayToEndTimeNotification, object: nil)
    center.addObserver(self, selector: #selector(failed), name: AVPlayerItem.failedToPlayToEndTimeNotification, object: nil)
    center.addObserver(self, selector: #selector(interruption), name: AVAudioSession.interruptionNotification, object: nil)
    center.addObserver(self, selector: #selector(routeChange), name: AVAudioSession.routeChangeNotification, object: nil)
  }

  private func moved(to time: CMTime) {
    guard let ms = playhead(at: time) else { return }
    position.update { $0["ms"] = ms }
    send(.position(ms: ms, now: now()))
  }

  /// `time` on the playhead in whole milliseconds, unless a loading file or a seek under way has it read where the
  /// player isn't going to be.
  private func playhead(at time: CMTime) -> Int? {
    guard pendingStart == nil, seeking == 0, avPlayer.currentItem?.status == .readyToPlay, time.isNumeric else { return nil }
    return Int((time.seconds * 1000).rounded())
  }

  @objc private func ended(_ notification: Notification) {
    onMain {
      guard notification.object as? AVPlayerItem === self.avPlayer.currentItem else { return }
      self.send(.ended(now: now()))
    }
  }

  @objc private func failed(_ notification: Notification) {
    onMain {
      guard notification.object as? AVPlayerItem === self.avPlayer.currentItem else { return }
      log.error("stopped: \(String(describing: notification.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey]), privacy: .public)")
      self.hold(nil)
      if self.state.playing { self.send(.interrupted) }
    }
  }

  /// A call, Siri, an alarm or another app. Spoken audio is paused rather than
  /// ducked, so a navigation prompt pauses the recitation too, and it resumes
  /// when iOS says it should.
  @objc private func interruption(_ notification: Notification) {
    guard let info = notification.userInfo, let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
      let type = AVAudioSession.InterruptionType(rawValue: raw)
    else { return }
    let options = AVAudioSession.InterruptionOptions(rawValue: info[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
    onMain {
      switch type {
      case .began:
        guard self.state.playing else { return }
        self.resumeAfterInterruption = true
        self.send(.interrupted)
      case .ended:
        if self.resumeAfterInterruption && options.contains(.shouldResume) && !self.state.playing { self.send(.toggle(now: now())) }
        self.resumeAfterInterruption = false
      @unknown default:
        break
      }
    }
  }

  /// Unplugged headphones, or a Bluetooth device gone: AVPlayer pauses itself.
  @objc private func routeChange(_ notification: Notification) {
    guard let raw = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
      AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable
    else { return }
    onMain {
      self.resumeAfterInterruption = false
      if self.state.playing { self.send(.interrupted) }
    }
  }

  private func refresh() {
    library.refresh(downloaded: { [downloads] in downloads.reciters.wrapped }) { [weak self] in
      self?.send(.refreshed)
      self?.catalogChanged()
    }
  }

  /// A reciter staying on the surahs he had through a refresh takes the new ones once they're all in, or once his
  /// download goes. The surah playing loads again only if it's one of them.
  private func settle() {
    library.settle(downloaded: { [downloads] in downloads.reciters.wrapped }) { [weak self] replaced in
      guard let self else { return }
      if replaced(state.reciter, state.surah) { send(.refreshed) }
      catalogChanged()
    }
  }

  private func catalogChanged() {
    emit(.catalog)
    downloads.catalogChanged()
  }

  // MARK: - The place, kept for the next launch

  private func publish() {
    stateJSON.wrapped = String(decoding: try! JSONEncoder().encode(state), as: UTF8.self)
  }

  private func save() {
    let kept = Kept(reciter: state.reciter, surah: state.surah, places: state.places, recent: state.recent)
    UserDefaults.standard.set(try? JSONEncoder().encode(kept), forKey: Self.saved)
  }

  /// What the last session kept, if anything; launching checks it against the catalog.
  private static func kept() -> Kept? {
    UserDefaults.standard.data(forKey: saved).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) }
  }
}
