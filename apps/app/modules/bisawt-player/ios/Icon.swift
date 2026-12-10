import UIKit

/// The home screen icon of the listener's theme. Light's and Dark's are alternate icons, which the config
/// plugin adds by these names (plugin/icons.ts); Sky's is the app's own.
enum Icon {
  private static let names = ["light": "AppIconLight", "dark": "AppIconDark"]

  static func show(theme: String) {
    let name = names[theme]
    DispatchQueue.main.async {
      let app = UIApplication.shared
      // iOS tells the listener each time the icon changes, so it changes only when it must.
      guard app.supportsAlternateIcons, app.alternateIconName != name else { return }
      app.setAlternateIconName(name)
    }
  }
}
