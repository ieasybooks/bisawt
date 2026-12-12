import Foundation

/// The words the player shows itself, in Arabic and English: modules/bisawt-player/words.json, which the screens share
/// (apps/app/src/i18n.ts). How each is filled in is in its "about".
struct Words: Sendable {
  private let ar: [String: String]
  private let en: [String: String]

  init(_ json: Data) throws {
    struct File: Decodable {
      let ar: [String: String]
      let en: [String: String]
    }
    let file = try JSONDecoder().decode(File.self, from: json)
    ar = file.ar
    en = file.en
  }

  /// The word `key` in a language, filled in from `values` as the app's t() fills it.
  func say(_ key: String, english: Bool, _ values: [String: Any] = [:]) -> String {
    guard let word = (english ? en : ar)[key] else { fatalError("words.json has no \(key)") }
    return word.replacing(Self.slot) { slot in
      switch values[String(slot.output.1)] {
      case let n as Int: digits(n, english: english)
      case let name as String: slot.output.2.map { inCase(name, $0) } ?? name
      default: ""
      }
    }
  }

  /// {name}, or {name:case}.
  nonisolated(unsafe) private static let slot = try! Regex(#"\{(\w+)(?::(acc|gen))?\}"#, as: (Substring, Substring, Substring?).self)
}

/// A name in the case the word before it puts it in: accusative after a verb, genitive after a preposition or a noun it
/// completes. Unvowelled, only a name that starts with «أبو», one of the five nouns, shows it: «نزّل أبا بكر الشاطري»,
/// «بصوت أبي بكر الشاطري». The name alone, in a row or as the artist, stays «أبو بكر الشاطري».
private func inCase(_ name: String, _ governed: Substring) -> String {
  name.hasPrefix("أبو ") ? (governed == "acc" ? "أبا " : "أبي ") + name.dropFirst("أبو ".count) : name
}

/// A number as the app writes it: in Arabic-Indic digits in Arabic.
func digits(_ n: Int, english: Bool) -> String {
  english ? String(n) : String(String(n).unicodeScalars.map { Character(Unicode.Scalar($0.value - 0x30 + 0x660)!) })
}
