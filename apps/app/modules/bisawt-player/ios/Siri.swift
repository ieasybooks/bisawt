import Intents

/// Siri's requests to play: "Play Surah Al-Kahf by Mishary Alafasy in Bisawt", «شغّل سورة الكهف بصوت مشاري العفاسي».
/// iOS hands them to the app, starting it in the background if it isn't running, so they play with no JavaScript, as
/// from the car: the older media intent through the app delegate (plugin/carplay.ts), and iOS 27's App Intent
/// through ios/App/PlayAudio.swift, both with what this finds and plays.
public enum Siri {
  /// What handles `intent`, for the app delegate's application(_:handlerFor:).
  public static func handler(for intent: INIntent) -> Any? { intent is INPlayMediaIntent ? PlayMedia() : nil }

  /// A surah in a reciter's voice, as Siri shows it: `id` is "<reciter>/<surah>".
  public struct Recitation: Sendable {
    public let id: String
    public let title: String
    public let reciter: String
  }

  /// The recitation `text` asks for, the playing surah or reciter standing in for one it leaves out; nil if it names
  /// neither. With no text, what the player has. `via` names the intent in the log, to tell which of the two Siri used.
  public static func recitation(for text: String, via intent: String) async -> Recitation? {
    log.info("Siri, by \(intent, privacy: .public): \(text, privacy: .public)")
    return await MainActor.run {
      let player = Player.shared
      let asked = voiceRequest(text, surahs: player.library.surahs, reciters: player.library.reciters)
      if !text.isEmpty && asked == VoiceRequest() { return nil }
      return recitation(asked.reciter ?? player.state.reciter, asked.surah ?? player.state.surah)
    }
  }

  /// The recitation `id` names, if the catalog has it.
  public static func recitation(id: String) async -> Recitation? {
    let parts = id.split(separator: "/")
    guard parts.count == 2, let surah = Int(parts[1]), (1...surahCount).contains(surah) else { return nil }
    return await MainActor.run { recitation(String(parts[0]), surah) }
  }

  /// Plays the recitation `id` names, from the surah's place.
  public static func play(_ id: String) async -> Bool {
    let parts = id.split(separator: "/")
    guard parts.count == 2, let surah = Int(parts[1]) else { return false }
    return await MainActor.run {
      let player = Player.shared
      guard player.library.reciter(String(parts[0])) != nil else { return false }
      if player.state.reciter != parts[0] { player.send(.switchReciter(String(parts[0]))) }
      player.send(.playSurah(surah: surah, now: now()))
      return true
    }
  }

  @MainActor private static func recitation(_ reciter: String, _ surah: Int) -> Recitation? {
    let player = Player.shared
    guard let found = player.library.reciter(reciter) else { return nil }
    let english = player.language.english
    let name = player.library.surahs[surah - 1]
    return Recitation(id: "\(reciter)/\(surah)", title: english ? name.en : name.ar, reciter: english ? found.name.en : found.name.ar)
  }
}

/// The older media intent, which iOS 14 on hand to the app itself.
private final class PlayMedia: NSObject, INPlayMediaIntentHandling {
  func resolveMediaItems(for intent: INPlayMediaIntent, with completion: @escaping ([INPlayMediaMediaItemResolutionResult]) -> Void) {
    let search = intent.mediaSearch
    let text = [search?.mediaName, search?.artistName, search?.albumName].compactMap { $0 }.joined(separator: " ")
    Task {
      guard let found = await Siri.recitation(for: text, via: "INPlayMediaIntent") else { return completion([.unsupported()]) }
      let item = INMediaItem(identifier: found.id, title: found.title, type: .unknown, artwork: nil, artist: found.reciter)
      completion(INPlayMediaMediaItemResolutionResult.successes(with: [item]))
    }
  }

  func handle(intent: INPlayMediaIntent, completion: @escaping (INPlayMediaIntentResponse) -> Void) {
    Task {
      let played = await Siri.play(intent.mediaItems?.first?.identifier ?? "")
      completion(INPlayMediaIntentResponse(code: played ? .success : .failure, userActivity: nil))
    }
  }
}
