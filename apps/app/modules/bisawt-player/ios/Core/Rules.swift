// Bisawt's playback rules: a port of `step` in packages/player/src/index.ts,
// which the web runs. Every player runs packages/player/src/cases.json, so the
// rules can't drift apart. States, events and commands cross to the screens as
// the same JSON.
import Foundation

enum Sleep: Equatable, Sendable {
  case off
  case surahEnd
  case timer(endsAt: Int)
}

struct State: Equatable, Sendable {
  var reciter: String
  var surah: Int
  /// What is being recited where the player is, as ayahAt says: an ayah, 0 for the basmala, or nil before it.
  var ayah: Int?
  var playing: Bool
  /// The ayah to resume each surah at, kept for any reciter. A surah not yet at ayah 1, or finished, has none.
  var places: [Int: Int]
  var sleep: Sleep
}

/// What a player keeps between launches: where it was, and each surah's place.
struct Kept: Equatable, Sendable {
  var reciter: String
  var surah: Int
  var places: [Int: Int]
}

/// Times are milliseconds: `ms` in the surah's file, `now` since 1970.
enum Event: Equatable, Sendable {
  /// The player took a catalog refreshed from our storage, which may give the surah another file.
  case refreshed
  /// A link opens its surah, paused, at its ayah, or at the surah's place without one.
  case open(surah: Int, ayah: Int?)
  /// Events that can start playback carry the time, as a sleep timer that ran out while paused is turned off then.
  case playSurah(surah: Int, now: Int)
  case toggle(now: Int)
  case next
  case previous
  /// Steps carry where the player is, `ms` in the surah's file, as a reciter may recite an ayah more than once.
  case stepAyah(by: Int, ms: Int)
  case playAyah(ayah: Int, now: Int)
  case switchReciter(String)
  case setSleep(Sleep)
  case position(ms: Int, now: Int)
  /// Playback stopped from outside: a call, another app, unplugged headphones.
  case interrupted
  case ended(now: Int)
}

enum Command: Equatable, Sendable {
  case load(reciter: String, surah: Int, ms: Int, play: Bool)
  case seek(ms: Int)
  case play
  case pause
}

struct Step: Equatable, Sendable {
  var state: State
  var commands: [Command]
}

/// The rules over a catalog: its reciters in the app's order, each recording's timing, and whether a reciter's surah
/// can play now: with a connection, from its file on the phone, or from what the player holds of it.
struct Rules {
  let reciters: () -> [String]
  let timings: (_ reciter: String, _ surah: Int) -> Timing
  let playable: (_ reciter: String, _ surah: Int) -> Bool

  /// The app, the car or the media service starts the player from what it kept, or from nothing the first time: on
  /// that surah, paused, at its place, with no sleep set. With nothing kept, or a surah the Quran doesn't have, it
  /// opens Al-Fatihah; a reciter the catalog no longer has hands the surah to its first.
  func launch(_ kept: Kept?) -> Step {
    let reciters = self.reciters()
    let reciter = kept.flatMap { reciters.contains($0.reciter) ? $0.reciter : nil } ?? reciters[0]
    let surah = kept.flatMap { (1...surahCount).contains($0.surah) ? $0.surah : nil } ?? 1
    let places = kept?.places ?? [:]
    let ms = startOf(timings(reciter, surah), places[surah])
    let state = State(reciter: reciter, surah: surah, ayah: nil, playing: false, places: places, sleep: .off)
    return Step(state: at(state, surah, ms), commands: [.load(reciter: reciter, surah: surah, ms: ms, play: false)])
  }

  func step(_ state: State, _ event: Event) -> Step {
    let timing = { (surah: Int) in timings(state.reciter, surah) }
    let reciters = self.reciters()
    // A sleep timer ends at the end of an ayah: the first ayah to start after it runs out isn't recited.
    let timerDone = { (now: Int) -> Bool in
      if case .timer(let endsAt) = state.sleep { return now >= endsAt }
      return false
    }
    // Starting to play after the timer ran out turns it off, so it never stops playback later.
    let awake = { (now: Int) -> Sleep in timerDone(now) ? .off : state.sleep }

    // A surah that can't play now, as with no connection, opens paused where it would have played, so play picks up
    // there once it can.
    let open = { (surah: Int, play: Bool, ms: Int) -> Step in
      var next = at(state, surah, ms)
      next.playing = play && playable(state.reciter, surah)
      return Step(state: next, commands: [.load(reciter: state.reciter, surah: surah, ms: ms, play: next.playing)])
    }
    let resume = { (surah: Int, play: Bool) in open(surah, play, startOf(timing(surah), state.places[surah])) }
    let seek = { (ms: Int, play: Bool) -> Step in
      var next = at(state, state.surah, ms)
      next.playing = play
      return Step(state: next, commands: [.seek(ms: ms)] + (play && !state.playing ? [.play] : []))
    }
    // The next surah from its beginning, whatever place it had, and the finished one without a place.
    let finish = { (play: Bool) -> Step in
      var next = open(state.surah + 1, play, 0)
      next.state.places[state.surah] = nil
      return next
    }
    let unchanged = Step(state: state, commands: [])

    switch event {
    case .refreshed:
      // The surah loads again at the same ayah; a reciter the catalog no longer has hands it to its first.
      return step(state, .switchReciter(reciters.contains(state.reciter) ? state.reciter : reciters[0]))
    case .open(let surah, let linked):
      // A link opens paused on the phones as in a browser, which won't play a page nobody has touched yet. One to
      // the open surah without an ayah, as opening its ayat writes, leaves the player as it is.
      guard (1...surahCount).contains(surah) else { return unchanged }
      // An ayah the surah doesn't have counts as none.
      let ayah = linked.flatMap { $0 >= 1 && $0 <= timing(surah).ayat.count ? $0 : nil }
      if surah != state.surah { return open(surah, false, startOf(timing(surah), ayah ?? state.places[surah])) }
      guard ayah != nil else { return unchanged }
      var sought = seek(startOf(timing(surah), ayah), false)
      if state.playing { sought.commands.insert(.pause, at: 0) }
      return sought
    case .playSurah(let surah, let now):
      // A surah that can't play now is left alone, as the dial does: playing it would only open it paused.
      guard (1...surahCount).contains(surah), playable(state.reciter, surah) else { return unchanged }
      if surah == state.surah {
        if state.playing { return unchanged }
        var next = state
        next.playing = true
        next.sleep = awake(now)
        return Step(state: next, commands: [.play])
      }
      var opened = resume(surah, true)
      opened.state.sleep = awake(now)
      return opened
    case .toggle(let now):
      var next = state
      next.playing = !state.playing
      if state.playing { return Step(state: next, commands: [.pause]) }
      guard playable(state.reciter, state.surah) else { return unchanged }
      next.sleep = awake(now)
      return Step(state: next, commands: [.play])
    case .next:
      return state.surah < surahCount ? resume(state.surah + 1, state.playing) : unchanged
    case .previous:
      return state.surah > 1 ? resume(state.surah - 1, state.playing) : unchanged
    case .stepAyah(let by, let ms):
      // A step moves by ayah, to the ayah's own first word, so stepping on from the basmala goes forward. Of an ayah
      // recited more than once it takes the pass nearest in the step's direction: on, the first to start after the
      // player; back, the last to start before it. A step on never goes back in time: past an ayah the reciter
      // doesn't say again, it goes to the next he does say, or to the next surah.
      let t = timing(state.surah)
      let ayah = (ayahAt(t, ms) ?? 0) + by
      if ayah < 1 { return seek(0, state.playing) }
      let recited = passes(t)
      if by < 0 {
        let back = recited.last(where: { $0.ayah == ayah && $0.start < ms }) ?? recited.first(where: { $0.ayah == ayah })!
        return seek(back.start, state.playing)
      }
      let ahead = recited.filter { $0.start > ms }
      if let on = ahead.first(where: { $0.ayah == ayah }) ?? ahead.first(where: { $0.ayah > ayah }) {
        return seek(on.start, state.playing)
      }
      return state.surah < surahCount ? finish(state.playing) : unchanged
    case .playAyah(let ayah, let now):
      guard playable(state.reciter, state.surah) else { return unchanged }
      var played = seek(startOf(timing(state.surah), ayah), true)
      played.state.sleep = awake(now)
      return played
    case .switchReciter(let reciter):
      guard reciters.contains(reciter) else { return unchanged }
      let ms = startOf(timings(reciter, state.surah), state.ayah)
      var switched = state
      switched.reciter = reciter
      switched = at(switched, state.surah, ms)
      switched.playing = state.playing && playable(reciter, state.surah)
      return Step(state: switched, commands: [.load(reciter: reciter, surah: state.surah, ms: ms, play: switched.playing)])
    case .interrupted:
      var next = state
      next.playing = false
      return Step(state: next, commands: [])
    case .setSleep(let sleep):
      var next = state
      next.sleep = sleep
      return Step(state: next, commands: [])
    case .position(let ms, let now):
      let moved = at(state, state.surah, ms)
      if moved.ayah == state.ayah { return unchanged }
      if timerDone(now) && state.playing {
        var back = seek(passStart(timing(state.surah), ms), false)
        back.state.sleep = .off
        back.commands.insert(.pause, at: 0)
        return back
      }
      return Step(state: moved, commands: [])
    case .ended(let now):
      // A surah's end is its last ayah's end too.
      let asleep = state.sleep == .surahEnd || timerDone(now)
      let sleep = asleep ? .off : state.sleep
      if state.surah == surahCount {
        var start = seek(0, false)
        start.state.places[state.surah] = nil
        start.state.sleep = sleep
        start.commands.insert(.pause, at: 0)
        return start
      }
      var next = finish(state.playing && !asleep)
      next.state.sleep = sleep
      return next
    }
  }

  /// `state` with the player at `ms` in `surah`: the ayah there, and the surah's place with it.
  private func at(_ state: State, _ surah: Int, _ ms: Int) -> State {
    var next = state
    next.surah = surah
    next.ayah = ayahAt(timings(state.reciter, surah), ms)
    next.places[surah] = next.ayah.flatMap { $0 >= 1 ? $0 : nil }
    return next
  }
}

/// Where playing from an ayah, or resuming at it, starts: its first recitation. Ayah 1 starts with the file, so its
/// basmala plays too.
private func startOf(_ timing: Timing, _ ayah: Int?) -> Int {
  guard let ayah, ayah > 1, ayah <= timing.ayat.count else { return 0 }
  return timing.ayat[ayah - 1]
}

/// Where playing the pass recited at `ms` starts: as startOf for an ayah's first recitation, and at its own start for
/// a later one.
private func passStart(_ timing: Timing, _ ms: Int) -> Int {
  guard let pass = passes(timing).last(where: { $0.start <= ms }), pass.start > timing.ayat[0] else { return 0 }
  return pass.start
}

// MARK: - JSON, as packages/player's types write it

extension Sleep: Codable {
  private enum Keys: String, CodingKey { case kind, endsAt }

  init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Keys.self)
    switch try json.decode(String.self, forKey: .kind) {
    case "off": self = .off
    case "surahEnd": self = .surahEnd
    case "timer": self = .timer(endsAt: try json.decode(Int.self, forKey: .endsAt))
    case let kind: throw DecodingError.dataCorruptedError(forKey: .kind, in: json, debugDescription: "no sleep \(kind)")
    }
  }

  func encode(to encoder: Encoder) throws {
    var json = encoder.container(keyedBy: Keys.self)
    switch self {
    case .off: try json.encode("off", forKey: .kind)
    case .surahEnd: try json.encode("surahEnd", forKey: .kind)
    case .timer(let endsAt):
      try json.encode("timer", forKey: .kind)
      try json.encode(endsAt, forKey: .endsAt)
    }
  }
}

extension State: Codable {
  private enum Keys: String, CodingKey { case reciter, surah, ayah, playing, places, sleep }

  init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Keys.self)
    reciter = try json.decode(String.self, forKey: .reciter)
    surah = try json.decode(Int.self, forKey: .surah)
    ayah = try json.decodeIfPresent(Int.self, forKey: .ayah)
    playing = try json.decode(Bool.self, forKey: .playing)
    places = try json.places(forKey: .places)
    sleep = try json.decode(Sleep.self, forKey: .sleep)
  }

  func encode(to encoder: Encoder) throws {
    var json = encoder.container(keyedBy: Keys.self)
    try json.encode(reciter, forKey: .reciter)
    try json.encode(surah, forKey: .surah)
    // The screens tell "before the basmala" by null.
    try json.encode(ayah, forKey: .ayah)
    try json.encode(playing, forKey: .playing)
    try json.encode(places: places, forKey: .places)
    try json.encode(sleep, forKey: .sleep)
  }
}

extension Kept: Codable {
  private enum Keys: String, CodingKey { case reciter, surah, places }

  init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Keys.self)
    reciter = try json.decode(String.self, forKey: .reciter)
    surah = try json.decode(Int.self, forKey: .surah)
    places = try json.places(forKey: .places)
  }

  func encode(to encoder: Encoder) throws {
    var json = encoder.container(keyedBy: Keys.self)
    try json.encode(reciter, forKey: .reciter)
    try json.encode(surah, forKey: .surah)
    try json.encode(places: places, forKey: .places)
  }
}

// JSON keys are strings; a surah is a number everywhere else.
extension KeyedDecodingContainer {
  fileprivate func places(forKey key: Key) throws -> [Int: Int] {
    try Dictionary(
      decode([String: Int].self, forKey: key).map { surah, ayah in
        guard let number = Int(surah) else {
          throw DecodingError.dataCorruptedError(forKey: key, in: self, debugDescription: "no surah \(surah)")
        }
        return (number, ayah)
      }, uniquingKeysWith: { $1 })
  }
}

extension KeyedEncodingContainer {
  fileprivate mutating func encode(places: [Int: Int], forKey key: Key) throws {
    try encode(Dictionary(uniqueKeysWithValues: places.map { (String($0), $1) }), forKey: key)
  }
}

extension Event: Decodable {
  private enum Keys: String, CodingKey { case type, surah, now, by, ayah, reciter, sleep, ms }

  init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Keys.self)
    let int = { (key: Keys) in try json.decode(Int.self, forKey: key) }
    switch try json.decode(String.self, forKey: .type) {
    case "refreshed": self = .refreshed
    case "open": self = .open(surah: try int(.surah), ayah: try json.decodeIfPresent(Int.self, forKey: .ayah))
    case "playSurah": self = .playSurah(surah: try int(.surah), now: try int(.now))
    case "toggle": self = .toggle(now: try int(.now))
    case "next": self = .next
    case "previous": self = .previous
    case "stepAyah": self = .stepAyah(by: try int(.by), ms: try int(.ms))
    case "playAyah": self = .playAyah(ayah: try int(.ayah), now: try int(.now))
    case "switchReciter": self = .switchReciter(try json.decode(String.self, forKey: .reciter))
    case "setSleep": self = .setSleep(try json.decode(Sleep.self, forKey: .sleep))
    case "position": self = .position(ms: try int(.ms), now: try int(.now))
    case "interrupted": self = .interrupted
    case "ended": self = .ended(now: try int(.now))
    case let type: throw DecodingError.dataCorruptedError(forKey: .type, in: json, debugDescription: "no event \(type)")
    }
  }
}
