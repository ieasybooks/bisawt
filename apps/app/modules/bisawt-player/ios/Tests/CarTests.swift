import Foundation
import Testing

@testable import BisawtCore

@Test func titlesTheAyahBeingRecited() {
  let kahf = surahs[17]
  #expect(nowPlayingTitle(kahf, ayah: 10, english: true) == "Al-Kahf · 10")
  #expect(nowPlayingTitle(kahf, ayah: 110, english: false) == "الكهف · ١١٠")
  #expect(nowPlayingTitle(kahf, ayah: 0, english: true) == "Al-Kahf")
  #expect(nowPlayingTitle(kahf, ayah: nil, english: false) == "الكهف")
}
