import Foundation
import Testing

@testable import BisawtCore

/// packages/player/src/cases.json. How a case runs is in its "about".
struct Cases: Decodable, Sendable {
  struct Expect: Decodable, Sendable {
    let state: [String: JSON]?
    let commands: [Command]
  }
  struct Launch: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let kept: Kept?
    let expect: Expect
    var testDescription: String { name }
  }
  struct Case: Decodable, Sendable, CustomTestStringConvertible {
    let name: String
    let state: [String: JSON]?
    let unplayable: [String: [Int]]?
    let events: [Event]
    let expect: Expect
    var testDescription: String { name }
  }
  struct Reciter: Decodable, Sendable {
    let id: String
    let timings: [String: Timing]
  }
  let catalog: [Reciter]
  let launches: [Launch]
  let start: [String: JSON]
  let cases: [Case]

  static let shared = try! load(Cases.self, "packages/player/src/cases.json")

  static func rules(unplayable: [String: [Int]] = [:]) -> Rules {
    Rules(
      reciters: { shared.catalog.map(\.id) },
      timings: { reciter, surah in
        guard let timing = shared.catalog.first(where: { $0.id == reciter })?.timings["\(surah)"] else {
          fatalError("no timings for \(reciter) \(surah)")
        }
        return timing
      },
      playable: { reciter, surah in !(unplayable[reciter] ?? []).contains(surah) })
  }
}

private func expect(_ step: Step, _ expected: Cases.Expect) throws {
  let fields = try JSONDecoder().decode([String: JSON].self, from: JSONEncoder().encode(step.state))
  for (field, value) in expected.state ?? [:] { #expect(fields[field] == value, "\(field)") }
  #expect(step.commands == expected.commands)
}

@Test(arguments: Cases.shared.launches)
func launching(_ c: Cases.Launch) throws {
  try expect(Cases.rules().launch(c.kept), c.expect)
}

@Test(arguments: Cases.shared.cases)
func playbackRules(_ c: Cases.Case) throws {
  let start = Cases.shared.start.merging(c.state ?? [:]) { $1 }
  var step = Step(state: try JSONDecoder().decode(State.self, from: JSONEncoder().encode(start)), commands: [])
  let rules = Cases.rules(unplayable: c.unplayable ?? [:])
  for event in c.events { step = rules.step(step.state, event) }
  try expect(step, c.expect)
}

/// The commands a case expects, as packages/player's types write them.
extension Command: Decodable {
  private enum Keys: String, CodingKey { case type, reciter, surah, ms, play }

  // Public, as @testable import shows Command to the tests as public.
  public init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: Keys.self)
    switch try json.decode(String.self, forKey: .type) {
    case "load":
      self = .load(
        reciter: try json.decode(String.self, forKey: .reciter), surah: try json.decode(Int.self, forKey: .surah),
        ms: try json.decode(Int.self, forKey: .ms), play: try json.decode(Bool.self, forKey: .play))
    case "seek": self = .seek(ms: try json.decode(Int.self, forKey: .ms))
    case "play": self = .play
    case "pause": self = .pause
    case let type: throw DecodingError.dataCorruptedError(forKey: .type, in: json, debugDescription: "no command \(type)")
    }
  }
}

/// The states cases start from, as packages/player's types write them; the player itself only writes its state.
extension State: Decodable {
  private enum CaseKeys: String, CodingKey { case reciter, surah, ayah, playing, places, sleep, recent }

  public init(from decoder: Decoder) throws {
    let json = try decoder.container(keyedBy: CaseKeys.self)
    self = State(
      reciter: try json.decode(String.self, forKey: .reciter), surah: try json.decode(Int.self, forKey: .surah),
      ayah: try json.decodeIfPresent(Int.self, forKey: .ayah), playing: try json.decode(Bool.self, forKey: .playing),
      places: try json.places(forKey: .places), sleep: try json.decode(Sleep.self, forKey: .sleep),
      recent: try json.decode([Recitation].self, forKey: .recent))
  }
}
