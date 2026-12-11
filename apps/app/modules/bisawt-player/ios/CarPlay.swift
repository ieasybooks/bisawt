import CarPlay

/// CarPlay's screen: the playing reciter's surahs, and Now Playing with a step back and on by ayah beside next and
/// previous by surah (NowPlaying.swift). CarPlay starts the app in this scene alone when the phone's app isn't
/// open, and only the phone's scene starts React Native (Expo's SceneDelegate), so this talks to the player itself,
/// which it starts if nothing has. Info.plist names it (plugin/carplay.ts).
@objc(BisawtCarPlayScene)
final class CarPlayScene: UIResponder, CPTemplateApplicationSceneDelegate {
  private var interface: CPInterfaceController?

  func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect interface: CPInterfaceController) {
    log.info("CarPlay connected")
    self.interface = interface
    interface.setRootTemplate(surahs(), animated: false, completion: nil)
    CPNowPlayingTemplate.shared.updateNowPlayingButtons([step(-1, "gobackward"), step(1, "goforward")])
  }

  func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnectInterfaceController interface: CPInterfaceController) {
    log.info("CarPlay disconnected")
    self.interface = nil
  }

  /// The playing reciter's surahs, as many as CarPlay lists, in the app's language. A surah picked plays from its
  /// place and opens Now Playing.
  private func surahs() -> CPListTemplate {
    let player = Player.shared
    let english = player.language.english
    let reciter = player.library.reciter(player.state.reciter)!
    let items = player.library.surahs.prefix(CPListTemplate.maximumItemCount).enumerated().map { index, surah in
      let item = CPListItem(text: english ? surah.en : surah.ar, detailText: nil)
      item.handler = { [weak self] _, done in
        player.send(.playSurah(surah: index + 1, now: now()))
        self?.interface?.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
        done()
      }
      return item
    }
    return CPListTemplate(title: english ? reciter.name.en : reciter.name.ar, sections: [CPListSection(items: items)])
  }

  /// A button that steps back or on by ayah from where the player is.
  private func step(_ by: Int, _ symbol: String) -> CPNowPlayingImageButton {
    CPNowPlayingImageButton(image: UIImage(systemName: symbol)!) { _ in Player.shared.stepAyah(by: by) }
  }
}
