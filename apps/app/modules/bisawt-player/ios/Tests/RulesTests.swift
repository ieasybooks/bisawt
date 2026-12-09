import Foundation
import Testing

@testable import BisawtCore

/// packages/player/src/cases.json. How a case runs is in its "about".
struct Cases: Decodable, Sendable {
  struct Case: Decodable, Sendable, CustomTestStringConvertible {
    struct Expect: Decodable, Sendable {
      let state: [String: JSON]?
      let commands: [Command]
    }
    let name: String
    let state: [String: JSON]?
    let events: [Event]
    let expect: Expect
    var testDescription: String { name }
  }
  struct Reciter: Decodable, Sendable {
    let id: String
    let timings: [String: Timing]
  }
  let catalog: [Reciter]
  let start: [String: JSON]
  let cases: [Case]

  static let shared = try! load(Cases.self, "packages/player/src/cases.json")
}

@Test(arguments: Cases.shared.cases)
func playbackRules(_ c: Cases.Case) throws {
  let cases = Cases.shared
  let rules = Rules(surahs: surahs.count, reciters: { cases.catalog.map(\.id) }) { reciter, surah in
    guard let timing = cases.catalog.first(where: { $0.id == reciter })?.timings["\(surah)"] else {
      fatalError("no timings for \(reciter) \(surah)")
    }
    return timing
  }
  let start = cases.start.merging(c.state ?? [:]) { $1 }
  var state = try JSONDecoder().decode(State.self, from: JSONEncoder().encode(start))
  var commands: [Command] = []
  for event in c.events {
    let next = rules.step(state, event)
    state = next.state
    commands = next.commands
  }
  let fields = try JSONDecoder().decode([String: JSON].self, from: JSONEncoder().encode(state))
  for (field, value) in c.expect.state ?? [:] { #expect(fields[field] == value, "\(field)") }
  #expect(commands == c.expect.commands)
}
