import AVFoundation
import MediaPlayer
import UIKit

/// The lock screen, Control Center, headphones, the steering wheel and CarPlay: they show
/// the surah, the ayah and the reciter, and next and previous move by surah.
extension Player {
  func setUpRemoteCommands() {
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.addTarget { [unowned self] _ in
      self.press(true)
      return .success
    }
    center.pauseCommand.addTarget { [unowned self] _ in
      self.press(false)
      return .success
    }
    center.togglePlayPauseCommand.addTarget { [unowned self] _ in
      self.press(!self.state.playing)
      return .success
    }
    center.nextTrackCommand.addTarget { [unowned self] _ in
      self.send(.next)
      return .success
    }
    center.previousTrackCommand.addTarget { [unowned self] _ in
      self.send(.previous)
      return .success
    }
    // No skipping by seconds, and no scrubbing: the rules move by surah and by ayah.
    let skipping = [center.skipForwardCommand, center.skipBackwardCommand, center.seekForwardCommand, center.seekBackwardCommand]
    for command in skipping + [center.changePlaybackPositionCommand] { command.isEnabled = false }
  }

  /// The surah's name and the ayah as the title, the reciter as the artist, in the app's language, and the surah's
  /// picture.
  func updateNowPlaying() {
    let english = language.english
    let reciter = library.reciter(state.reciter)!
    let elapsed = avPlayer.currentTime().seconds
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: nowPlayingTitle(library.surahs[state.surah - 1], ayah: state.ayah, english: english),
      MPMediaItemPropertyArtist: english ? reciter.name.en : reciter.name.ar,
      MPMediaItemPropertyPlaybackDuration: Double(library.audio(state.reciter, state.surah).duration) / 1000,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed.isFinite ? elapsed : 0,
      MPNowPlayingInfoPropertyPlaybackRate: avPlayer.timeControlStatus == .playing ? 1.0 : 0.0,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]
    if let artwork = artwork(state.surah) { info[MPMediaItemPropertyArtwork] = artwork }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    log.debug("now playing: \(info.description, privacy: .public)")
  }

  /// A surah's picture, as the plugin bundles it (withCatalog in plugin/index.ts).
  private func artwork(_ surah: Int) -> MPMediaItemArtwork? {
    if let kept = shownArtwork, kept.surah == surah { return kept.artwork }
    let name = String(format: "%03d", surah)
    guard let path = Bundle.main.path(forResource: name, ofType: "webp", inDirectory: "artwork"), let image = UIImage(contentsOfFile: path) else {
      log.error("no picture for surah \(surah, privacy: .public)")
      return nil
    }
    let made = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    shownArtwork = (surah, made)
    return made
  }
}
