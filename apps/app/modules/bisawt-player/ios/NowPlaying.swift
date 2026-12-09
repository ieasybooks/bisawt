import AVFoundation
import MediaPlayer

/// The lock screen, Control Center, headphones and the steering wheel: they show
/// the surah and the reciter, and next and previous move by surah.
extension Player {
  func setUpRemoteCommands() {
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.addTarget { [unowned self] _ in
      if !self.state.playing { self.send(.toggle(now: now())) }
      return .success
    }
    center.pauseCommand.addTarget { [unowned self] _ in
      if self.state.playing { self.send(.toggle(now: now())) }
      return .success
    }
    center.togglePlayPauseCommand.addTarget { [unowned self] _ in
      self.send(.toggle(now: now()))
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

  /// The surah's name as the title and the reciter as the artist, in the phone's language.
  func updateNowPlaying() {
    let english = !(Locale.preferredLanguages.first ?? "ar").hasPrefix("ar")
    let surah = library.surahs[state.surah - 1]
    let reciter = library.reciter(state.reciter)!
    let elapsed = avPlayer.currentTime().seconds
    let info: [String: Any] = [
      MPMediaItemPropertyTitle: english ? surah.en : surah.ar,
      MPMediaItemPropertyArtist: english ? reciter.name.en : reciter.name.ar,
      MPMediaItemPropertyPlaybackDuration: Double(library.audio(state.reciter, state.surah).duration) / 1000,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed.isFinite ? elapsed : 0,
      MPNowPlayingInfoPropertyPlaybackRate: avPlayer.timeControlStatus == .playing ? 1.0 : 0.0,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    log.debug("now playing: \(info.description, privacy: .public)")
  }
}
