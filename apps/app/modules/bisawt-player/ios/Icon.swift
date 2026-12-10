import UIKit

/// The home screen icon of the listener's theme. Light's and Dark's are alternate icons, which the config
/// plugin adds by these names (plugin/icons.ts); Sky's is the app's own.
enum Icon {
  private static let names = ["light": "AppIconLight", "dark": "AppIconDark"]
  /// A theme asked for while the app wasn't in front, as when iOS starts it in the background for a download,
  /// and the wait for the app to come to the front.
  @MainActor private static var waiting: String?
  @MainActor private static var coming: NSObjectProtocol?

  static func show(theme: String) {
    Task { @MainActor in showNow(theme) }
  }

  @MainActor private static func showNow(_ theme: String) {
    // iOS changes an icon only while the app is in front; one asked for before that waits for it.
    guard UIApplication.shared.applicationState == .active else {
      waiting = theme
      coming = coming ?? NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
        MainActor.assumeIsolated {
          guard let theme = waiting else { return }
          waiting = nil
          set(theme)
        }
      }
      return
    }
    waiting = nil
    set(theme)
  }

  @MainActor private static func set(_ theme: String) {
    let app = UIApplication.shared
    let name = names[theme]
    // iOS tells the listener each time the icon changes, so it changes only when it must.
    guard app.supportsAlternateIcons, app.alternateIconName != name else { return }
    app.setAlternateIconName(name)
  }
}
