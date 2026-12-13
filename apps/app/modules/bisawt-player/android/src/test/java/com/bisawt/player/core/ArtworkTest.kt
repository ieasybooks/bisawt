package com.bisawt.player.core

import java.io.File
import java.util.Locale
import org.junit.Assert.assertTrue
import org.junit.Test

class ArtworkTest {
  // Phones in these languages write numbers in their own digits.
  @Test
  fun everySurahNamesAPictureTheAppHasInAnyLanguage() {
    val default = Locale.getDefault()
    try {
      for (tag in listOf("en-US", "ar-SA", "ar-EG", "fa-IR", "bn-BD")) {
        Locale.setDefault(Locale.forLanguageTag(tag))
        for (surah in 1..SURAH_COUNT) {
          val file = artworkFile(surah)
          assertTrue("$tag: $file", File(repo, "apps/app/modules/bisawt-player/$file").isFile)
        }
      }
    } finally {
      Locale.setDefault(default)
    }
  }
}
