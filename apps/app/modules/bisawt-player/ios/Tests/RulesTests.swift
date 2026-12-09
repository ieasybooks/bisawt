import Foundation
import Testing

@testable import BisawtCore

/// The repository's root, where the shared cases and the catalog live.
let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../../..").standardized

func load<T: Decodable>(_ type: T.Type, _ path: String) throws -> T {
  try JSONDecoder().decode(type, from: Data(contentsOf: repo.appendingPathComponent(path)))
}

/// Any JSON value, to lay a case's fields over the start and compare the fields it expects.
enum JSON: Codable, Equatable, Sendable {
  case null, bool(Bool), number(Double), string(String), array([JSON]), object([String: JSON])

  init(from decoder: Decoder) throws {
    let json = try decoder.singleValueContainer()
    if json.decodeNil() { self = .null }
    else if let value = try? json.decode(Bool.self) { self = .bool(value) }
    else if let value = try? json.decode(Double.self) { self = .number(value) }
    else if let value = try? json.decode(String.self) { self = .string(value) }
    else if let value = try? json.decode([JSON].self) { self = .array(value) }
    else { self = .object(try json.decode([String: JSON].self)) }
  }

  func encode(to encoder: Encoder) throws {
    var json = encoder.singleValueContainer()
    switch self {
    case .null: try json.encodeNil()
    case .bool(let value): try json.encode(value)
    case .number(let value): try json.encode(value)
    case .string(let value): try json.encode(value)
    case .array(let value): try json.encode(value)
    case .object(let value): try json.encode(value)
    }
  }
}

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
  let surahs = try load([Surah].self, "packages/catalog/src/surahs.json")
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
