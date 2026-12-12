import Foundation

@testable import BisawtCore

/// The repository's root, where the shared cases and the catalog live.
let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../../..").standardized

func load<T: Decodable>(_ type: T.Type, _ path: String) throws -> T {
  try JSONDecoder().decode(type, from: Data(contentsOf: repo.appendingPathComponent(path)))
}

let surahs = try! load([Surah].self, "packages/catalog/src/surahs.json")

/// Any JSON value: a case's fields, and the catalog that cases patch.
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

extension JSON {
  /// A JSON Patch operation, with paths that need no escapes: an add or a replace puts its value at the path, JSON's
  /// null too, and a remove takes out what's there.
  struct Operation: Decodable, Sendable {
    let op: String
    let path: String
    /// Nil for a remove, which has none.
    let value: JSON?

    private enum Keys: String, CodingKey { case op, path, value }

    init(from decoder: Decoder) throws {
      let json = try decoder.container(keyedBy: Keys.self)
      op = try json.decode(String.self, forKey: .op)
      path = try json.decode(String.self, forKey: .path)
      value = json.contains(.value) ? try json.decode(JSON.self, forKey: .value) : nil
    }
  }

  func applying(_ operation: Operation) -> JSON {
    patched(operation.path.split(separator: "/"), operation.op == "remove" ? nil : operation.value)
  }

  /// The value with `value` put at `path`, or what's there taken out for nil.
  private func patched(_ path: some Collection<Substring>, _ value: JSON?) -> JSON {
    guard let key = path.first.map(String.init) else { fatalError("an empty path") }
    let rest = path.dropFirst()
    switch self {
    case .object(var object):
      object[key] = rest.isEmpty ? value : object[key]!.patched(rest, value)
      return .object(object)
    case .array(var array):
      let index = Int(key)!
      if !rest.isEmpty {
        array[index] = array[index].patched(rest, value)
      } else if let value {
        array[index] = value
      } else {
        array.remove(at: index)
      }
      return .array(array)
    default:
      fatalError("nothing at \(key)")
    }
  }
}
