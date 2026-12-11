// iOS 27's App Intent for Siri's requests to play audio. Its schema (.audio.playAudio) fixes every parameter and
// property below, as Xcode's App Intents metadata check says, though a recitation has no album, composer or queue:
// Siri finds what the listener asked for by the song's string query, and the intent plays it. Built into the app's
// own target rather than the module's, where Xcode reads App Intents (plugin/carplay.ts), and only with an SDK that
// has it, as iOS 27's.
#if canImport(MediaIntents)
import AppIntents
internal import BisawtPlayer
import MediaIntents

/// A surah in a reciter's voice.
@available(iOS 27.0, *)
@AppEntity(schema: .audio.song)
struct RecitationEntity: AppEntity {
  static let defaultQuery = RecitationQuery()
  let id: String
  var title: String
  var artistName: String
  var composerName: String?
  var albumTitle: String?
  var artists: [ReciterEntity]
  var album: CollectionEntity?
  var composers: [ReciterEntity]
  var internationalStandardRecordingCode: String?

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)", subtitle: "\(artistName)") }

  init(_ recitation: Siri.Recitation) {
    id = recitation.id
    title = recitation.title
    artistName = recitation.reciter
    artists = [ReciterEntity(id: String(recitation.id.split(separator: "/")[0]), name: recitation.reciter)]
    composers = []
  }

}

/// What the listener said, as a recitation.
@available(iOS 27.0, *)
struct RecitationQuery: EntityStringQuery {
  func entities(matching text: String) async throws -> [RecitationEntity] {
    await Siri.recitation(for: text, via: "PlayAudioIntent").map { [RecitationEntity($0)] } ?? []
  }

  func entities(for identifiers: [String]) async throws -> [RecitationEntity] {
    var found: [RecitationEntity] = []
    for id in identifiers { if let recitation = await Siri.recitation(id: id) { found.append(RecitationEntity(recitation)) } }
    return found
  }
}

/// A reciter, as the song's artist.
@available(iOS 27.0, *)
@AppEntity(schema: .audio.artist)
struct ReciterEntity: AppEntity {
  static let defaultQuery = ReciterQuery()
  let id: String
  var name: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

  init(id: String, name: String) {
    self.id = id
    self.name = name
  }
}

@available(iOS 27.0, *)
struct ReciterQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [ReciterEntity] { [] }
}

/// The song's album, which a recitation never has.
@available(iOS 27.0, *)
@AppEntity(schema: .audio.album)
struct CollectionEntity: AppEntity {
  static let defaultQuery = CollectionQuery()
  let id: String
  var title: String
  var artistName: String
  var artists: [ReciterEntity]
  var universalProductCode: String?

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
}

@available(iOS 27.0, *)
struct CollectionQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [CollectionEntity] { [] }
}

/// A queue made ready ahead of a request, which the player doesn't make.
@available(iOS 27.0, *)
@AppEntity(schema: .audio.warmupAudioQueueResult)
struct WarmupEntity: TransientAppEntity {
  var displayRepresentation: DisplayRepresentation { "Queue" }
}

@available(iOS 27.0, *)
@AppEnum(schema: .audio.queueInsertionLocation)
enum QueueLocation: String, AppEnum {
  case next, tail

  static let caseDisplayRepresentations: [QueueLocation: DisplayRepresentation] = [.next: "Play Next", .tail: "Play Last"]
}

@available(iOS 27.0, *)
@AppEnum(schema: .audio.playbackAttributes)
enum PlaybackAttribute: String, AppEnum {
  case shuffle, `repeat`

  static let caseDisplayRepresentations: [PlaybackAttribute: DisplayRepresentation] = [.shuffle: "Shuffle", .repeat: "Repeat"]
}

@available(iOS 27.0, *)
@UnionValue
enum AudioItem {
  case song(RecitationEntity)
}

/// Plays the recitation Siri found, from the surah's place. The rest of the request (where in a queue, shuffled or
/// repeated) has no meaning here.
@available(iOS 27.0, *)
@AppIntent(schema: .audio.playAudio)
struct PlayAudioIntent: AppIntent {
  var audioEntity: AudioItem
  var playbackAttributes: Set<PlaybackAttribute>
  var warmupAudioQueueResult: WarmupEntity?
  var queueLocation: QueueLocation?

  func perform() async throws -> some IntentResult {
    guard case .song(let recitation) = audioEntity else { throw PlayError.notFound }
    switch await Siri.play(recitation.id) {
    case .playing: return .result()
    case .unknown: throw PlayError.notFound
    case .cantPlay(let why): throw CantPlay(why: why)
    }
  }

  enum PlayError: Error { case notFound }

  /// A surah that can't play now, and why, which Siri says.
  struct CantPlay: Error, CustomLocalizedStringResourceConvertible {
    let why: String
    var localizedStringResource: LocalizedStringResource { "\(why)" }
  }
}
#endif
