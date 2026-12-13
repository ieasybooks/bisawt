package com.bisawt.player.core

import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** The phones' shared cases for staying, read from apps/app/modules/bisawt-player/staying.json. How they run is in its "about". */
class StayingTest {
  private val cases = JSONObject(File(repo, "apps/app/modules/bisawt-player/staying.json").readText())
  private val played = catalog(cases.getJSONObject("played"))

  /** A case's catalog: each reciter's surahs by their files, each file's checksum its name after a #. */
  private fun catalog(json: JSONObject) =
    Catalog(
      json.keys().asSequence().sorted().toList().map { id ->
        Reciter(id, Name(id, id), "murattal", json.getJSONArray(id).strings().map { SurahAudio(it, 1, "#$it", 1000, Timing(null, listOf(0))) })
      }
    )

  @Test
  fun `a downloaded reciter stays on his surahs until his new ones are on the phone`() {
    for (c in cases.getJSONArray("staying").objects()) {
      val fetched = catalog(c.optJSONObject("fetched") ?: cases.getJSONObject("fetched"))
      val onPhone = c.getJSONArray("onPhone").strings().toSet()
      val downloaded = c.getJSONArray("downloaded").strings().toSet()
      assertEquals(c.getString("name"), c.getJSONArray("stay").strings().toSet(), staying(downloaded, played, fetched) { it.file in onPhone })
    }
  }

  @Test
  fun `a file a download couldn't fetch is one he stays for, or stops it`() {
    for (c in cases.getJSONArray("newWhileStaying").objects()) {
      assertEquals(c.getString("name"), c.getBoolean("new"), newWhileStaying(played, c.getString("reciter"), c.getString("file")))
    }
  }

  @Test
  fun `the catalog the phone plays has the staying reciters' surahs and the fetched ones of the rest`() {
    val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
    val catalog = File(repo, "packages/catalog/catalog.json").readText()
    for (c in cases.getJSONArray("overlay").objects()) {
      val had = JSONObject(catalog).also { patch(it, c.optJSONArray("played") ?: JSONArray()) }.toString()
      val fresh = JSONObject(catalog).also { patch(it, c.getJSONArray("patch")) }.toString()
      val before = parseCatalog(had, surahs).reciters
      val ids = List(c.getJSONArray("stay").length()) { before[c.getJSONArray("stay").getInt(it)].id }.toSet()
      val played = withStaying(fresh, surahsOf(had, ids, surahs), surahs)
      val after = parseCatalog(fresh, surahs).reciters
      val expected = after.map { reciter -> if (reciter.id in ids) before.first { it.id == reciter.id } else reciter }
      for (playing in listOf(played, withStaying(fresh, surahsOf(played, ids, surahs), surahs))) {
        assertEquals(c.getString("name"), expected, parseCatalog(playing, surahs).reciters)
      }
    }
  }
}
