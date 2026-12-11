import Intents

/// Siri's requests to play: "Play Surah Al-Kahf by Mishary Alafasy in Bisawt", «شغّل سورة الكهف بصوت مشاري العفاسي».
/// iOS hands them to the app, starting it in the background if it isn't running, so they play with no JavaScript, as
/// from the car: the older media intent through the app delegate (plugin/siri.ts), and iOS 27's App Intent
/// through ios/App/PlayAudio.swift, both with what this finds and plays.
public enum Siri {
  /// What handles `intent`, for the app delegate's application(_:handlerFor:).
  public static func handler(for intent: INIntent) -> Any? { intent is INPlayMediaIntent ? PlayMedia() : nil }

  /// A surah in a reciter's voice, as Siri shows it.
  public struct Item: Sendable {
    /// Its media ID (Core/Car.swift).
    public let id: String
    public let title: String
    public let reciter: String
    public let reciterId: String
  }

  /// The recitation `text` asks for, the playing surah or reciter standing in for one it leaves out; nil if it names
  /// neither. With no text, what the player has. `via` names the intent in the log, to tell which of the two Siri used.
  public static func item(for text: String, via intent: String) async -> Item? {
    log.info("Siri, by \(intent, privacy: .public): \(text, privacy: .public)")
    return await MainActor.run {
      let player = Player.shared
      let asked = spoken(text, in: player.library.names)
      if !text.isEmpty && asked == Spoken() { return nil }
      return item(Recitation(surah: asked.surah ?? player.state.surah, reciter: asked.reciter ?? player.state.reciter))
    }
  }

  /// The recitation `id` names, if the catalog has it.
  public static func item(id: String) async -> Item? {
    guard let recitation = Recitation(id: id) else { return nil }
    return await MainActor.run { item(recitation) }
  }

  /// What asking to play a recitation came to.
  public enum Played: Sendable, Equatable {
    case playing
    /// The catalog has no such recitation.
    case unknown
    /// The surah can't play now, with no connection and not on the phone: why, in the app's language.
    case cantPlay(String)
  }

  /// Plays the recitation `id` names, from the surah's place. One that can't play now is refused saying why, as
  /// Android Auto does: the rules would leave it alone, and Siri would say it plays while nothing does.
  public static func play(_ id: String) async -> Played {
    guard let recitation = Recitation(id: id) else { return .unknown }
    return await MainActor.run {
      let player = Player.shared
      guard player.library.reciter(recitation.reciter) != nil else { return .unknown }
      guard player.playable(recitation.reciter, recitation.surah) else {
        let surah = player.library.surahs[recitation.surah - 1]
        return .cantPlay(needsConnection(surah, english: player.language.english, words: player.language.words))
      }
      player.send(.playSurah(surah: recitation.surah, reciter: recitation.reciter, now: now()))
      return .playing
    }
  }

  @MainActor private static func item(_ recitation: Recitation) -> Item? {
    let player = Player.shared
    guard let reciter = player.library.reciter(recitation.reciter) else { return nil }
    let english = player.language.english
    let surah = player.library.surahs[recitation.surah - 1]
    return Item(
      id: recitation.id, title: english ? surah.en : surah.ar, reciter: english ? reciter.name.en : reciter.name.ar, reciterId: reciter.id)
  }
}

/// The older media intent, which iOS 14 on hand to the app itself.
private final class PlayMedia: NSObject, INPlayMediaIntentHandling {
  func resolveMediaItems(for intent: INPlayMediaIntent, with completion: @escaping ([INPlayMediaMediaItemResolutionResult]) -> Void) {
    let search = intent.mediaSearch
    let text = [search?.mediaName, search?.artistName, search?.albumName].compactMap { $0 }.joined(separator: " ")
    Task {
      guard let found = await Siri.item(for: text, via: "INPlayMediaIntent") else { return completion([.unsupported()]) }
      let item = INMediaItem(identifier: found.id, title: found.title, type: .unknown, artwork: nil, artist: found.reciter)
      completion(INPlayMediaMediaItemResolutionResult.successes(with: [item]))
    }
  }

  func handle(intent: INPlayMediaIntent, completion: @escaping (INPlayMediaIntentResponse) -> Void) {
    Task {
      let played = await Siri.play(intent.mediaItems?.first?.identifier ?? "")
      // The older intent has no words of the app's own for a failure.
      completion(INPlayMediaIntentResponse(code: played == .playing ? .success : .failure, userActivity: nil))
    }
  }
}
