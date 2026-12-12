import Foundation

/// The interface's language, as the listener chose it in the app: Arabic until they choose English. Kept on the phone
/// for the screens, the lock screen and the car, which show the player's own words (Core/Words.swift) in it.
final class Language {
  private static let key = "bisawt.lang"
  let code = Locked(UserDefaults.standard.string(forKey: key) == "en" ? "en" : "ar")
  var onChange: () -> Void = {}
  /// The app bundles them (plugin/index.ts).
  let words: Words = {
    guard let url = Bundle.main.url(forResource: "words", withExtension: "json"), let words = try? Words(Data(contentsOf: url)) else {
      fatalError("words.json isn't in the app")
    }
    return words
  }()

  var english: Bool { code.wrapped == "en" }

  func set(_ lang: String) {
    guard code.wrapped != lang else { return }
    code.wrapped = lang
    UserDefaults.standard.set(lang, forKey: Self.key)
    onChange()
  }
}
