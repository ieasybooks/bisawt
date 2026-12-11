package com.bisawt.player.core

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** The phones' shared cases for spoken requests, read from apps/app/modules/bisawt-player/voice.json. How they run is in its "about". */
class VoiceTest {
  private val cases = JSONObject(File(repo, "apps/app/modules/bisawt-player/voice.json").readText())
  private val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
  private val names =
    Names(
      surahs,
      parseCatalog(File(repo, "packages/catalog/catalog.json").readText(), surahs).reciters,
      File(repo, "packages/quran/src/surah-spellings.json").readText(),
      File(repo, "packages/quran/src/reciter-spellings.json").readText(),
    )

  @Test
  fun `a request names the surah and the reciter it says`() {
    for (c in cases.getJSONArray("cases").objects()) {
      val expected = Asked(if (c.isNull("surah")) null else c.getInt("surah"), if (c.isNull("reciter")) null else c.getString("reciter"))
      assertEquals(c.getString("name"), expected, asked(c.getString("query"), names))
    }
  }
}
