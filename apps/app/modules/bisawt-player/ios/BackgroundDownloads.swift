import ExpoModulesCore

/// When downloads finish while the app is suspended or closed, iOS launches it in the background with their
/// session's events, which the player's downloads then take: each surah is kept as it arrives, not when
/// the app is next opened.
public class BackgroundDownloads: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication, handleEventsForBackgroundURLSession identifier: String, completionHandler: @escaping () -> Void
  ) {
    // Expo answers iOS once every subscriber has, so another module's session is answered for at once.
    guard Downloads.owns(identifier) else { return completionHandler() }
    Downloads.handleEvents(of: identifier, then: completionHandler)
    // The player makes the sessions, which hand their events to the downloads, if the app's module hasn't already.
    _ = Player.shared
  }
}
