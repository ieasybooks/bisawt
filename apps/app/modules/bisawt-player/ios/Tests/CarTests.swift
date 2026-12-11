import Foundation
import Testing

@testable import BisawtCore

private let reciters = try! parseCatalog(Data(contentsOf: repo.appendingPathComponent("packages/catalog/catalog.json")), surahs: surahs)

private func asked(_ text: String) -> VoiceRequest { voiceRequest(text, surahs: surahs, reciters: reciters) }

@Test func hearsASurahAndAReciterInEitherLanguage() {
  let kahf = VoiceRequest(surah: 18, reciter: "alafasy")
  #expect(asked("Surah Al-Kahf by Mishary Alafasy") == kahf)
  #expect(asked("سورة الكهف بصوت مشاري العفاسي") == kahf)
  #expect(asked("Mishary Al Afasy Al Kahf") == kahf)
  #expect(asked("Yaseen by Maher Al-Muaiqly") == VoiceRequest(surah: 36, reciter: "muaiqly"))
  #expect(asked("سورة آل عمران محمود خليل الحصري") == VoiceRequest(surah: 3, reciter: "husary"))
  #expect(asked("Al Imran by Ali Jaber") == VoiceRequest(surah: 3, reciter: "ali-jaber"))
}

@Test func hearsASurahOrAReciterAlone() {
  #expect(asked("Al-Baqarah") == VoiceRequest(surah: 2))
  #expect(asked("سورة يس") == VoiceRequest(surah: 36))
  #expect(asked("18") == VoiceRequest(surah: 18))
  #expect(asked("١٨") == VoiceRequest(surah: 18))
  #expect(asked("Alafasy") == VoiceRequest(reciter: "alafasy"))
  #expect(asked("Ali Jaber") == VoiceRequest(reciter: "ali-jaber"))
  #expect(asked("الشيخ عبد الباسط عبد الصمد") == VoiceRequest(reciter: "abdulbasit"))
}

@Test func hearsNothingItDoesNotKnow() {
  #expect(asked("Bohemian Rhapsody") == VoiceRequest())
  #expect(asked("") == VoiceRequest())
  #expect(asked("115") == VoiceRequest())
}

@Test func titlesTheAyahBeingRecited() {
  let kahf = surahs[17]
  #expect(nowPlayingTitle(kahf, ayah: 10, english: true) == "Al-Kahf · 10")
  #expect(nowPlayingTitle(kahf, ayah: 110, english: false) == "الكهف · ١١٠")
  #expect(nowPlayingTitle(kahf, ayah: 0, english: true) == "Al-Kahf")
  #expect(nowPlayingTitle(kahf, ayah: nil, english: false) == "الكهف")
}
