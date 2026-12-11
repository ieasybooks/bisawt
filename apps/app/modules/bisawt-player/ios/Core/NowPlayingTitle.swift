// The title the lock screen and the car show. CarPlay shows no ayah text, so the title carries the ayah's number;
// the lock screen shares Now Playing and gets the same.
import Foundation

/// The surah's name, in the app's language, with the ayah being recited: «الكهف · ١٠», "Al-Kahf · 10". Before
/// ayah 1, during an isti'adha or the basmala, the name alone.
func nowPlayingTitle(_ surah: Surah, ayah: Int?, english: Bool) -> String {
  let name = english ? surah.en : surah.ar
  guard let ayah, ayah >= 1 else { return name }
  let number = english ? String(ayah) : String(String(ayah).unicodeScalars.map { Character(Unicode.Scalar($0.value - 0x30 + 0x660)!) })
  return "\(name) · \(number)"
}
