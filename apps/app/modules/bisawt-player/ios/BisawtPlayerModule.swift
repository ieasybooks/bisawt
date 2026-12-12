import ExpoModulesCore

/// The thin module between the screens and the player (NativePlayer in
/// apps/app/src/player/index.ts). It runs on the JavaScript thread: the player
/// takes events on its own thread, and reads come from its locked copies.
public class BisawtPlayerModule: Module {
  private var stopListening: (() -> Void)?

  public func definition() -> ModuleDefinition {
    Name("BisawtPlayer")

    Events(Change.allCases.map(\.rawValue))

    OnCreate { [weak self] in
      self?.stopListening = Player.shared.listen { [weak self] change in self?.sendEvent(change.rawValue) }
    }

    OnDestroy {
      stopListening?()
    }

    Function("send") { (json: String) in
      let event = try JSONDecoder().decode(Event.self, from: Data(json.utf8))
      Player.shared.send(event)
    }

    Function("getState") { Player.shared.stateJSON.wrapped }

    Function("getPosition") { Player.shared.position.wrapped }

    Function("getCatalog") { Player.shared.library.json }

    Function("getFavourites") { Player.shared.favourites.list.wrapped }

    Function("toggleFavourite") { (reciter: String) in Player.shared.favourites.toggle(reciter) }

    Function("getConnection") { Player.shared.connection.value.wrapped.rawValue }

    Function("getOnPhone") { (reciter: String) in Player.shared.onPhone(reciter) }

    Function("getDownloads") { Player.shared.downloads.status.wrapped }

    Function("startDownload") { (reciter: String, when: String) in
      guard let when = Downloads.When(rawValue: when) else {
        throw Exception(name: "BadWhen", description: "a download starts now or on Wi-Fi, not \(when)")
      }
      Player.shared.downloads.start(reciter, when)
    }

    Function("removeDownload") { (reciter: String) in Player.shared.downloads.remove(reciter) }

    Function("getLang") { Player.shared.language.code.wrapped }

    Function("setLang") { (lang: String) in
      guard lang == "ar" || lang == "en" else {
        throw Exception(name: "BadLang", description: "the app speaks Arabic or English, not \(lang)")
      }
      Player.shared.language.set(lang)
    }

  }
}
