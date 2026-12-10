import Foundation

/// The interface's language, as the listener chose it in the app: Arabic until they choose English. Kept on the phone
/// for the screens, the lock screen and the car.
final class Language {
  private static let key = "bisawt.lang"
  let code = Locked(UserDefaults.standard.string(forKey: key) == "en" ? "en" : "ar")
  var onChange: () -> Void = {}

  var english: Bool { code.wrapped == "en" }

  func set(_ lang: String) {
    guard code.wrapped != lang else { return }
    code.wrapped = lang
    UserDefaults.standard.set(lang, forKey: Self.key)
    onChange()
  }
}
