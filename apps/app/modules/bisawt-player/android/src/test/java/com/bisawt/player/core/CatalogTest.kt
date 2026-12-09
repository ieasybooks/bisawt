package com.bisawt.player.core

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class CatalogTest {
  private val repo = File(System.getProperty("bisawt.repo")!!)
  private val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
  private val bundled = File(repo, "packages/catalog/catalog.json").readText()

  @Test
  fun `reads every reciter of the catalog the app ships`() {
    val ids = JSONObject(bundled).getJSONArray("reciters").let { all -> List(all.length()) { all.getJSONObject(it).getString("id") } }
    assertEquals(ids, parseCatalog(bundled, surahs).reciters.map { it.id })
  }

  @Test
  fun `leaves out a broken reciter and keeps the rest`() {
    val json = JSONObject(bundled)
    val reciters = json.getJSONArray("reciters")
    val broken = JSONObject(reciters.getJSONObject(0).toString()).put("id", "broken")
    broken.getJSONArray("surahs").getJSONObject(1).getJSONArray("ayat").remove(0)
    reciters.put(0, broken)
    val ids = parseCatalog(json.toString(), surahs).reciters.map { it.id }
    assertEquals(List(reciters.length() - 1) { reciters.getJSONObject(it + 1).getString("id") }, ids)
  }

  @Test
  fun `refuses what isn't a catalog`() {
    assertThrows(Exception::class.java) { parseCatalog("""{ "reciter": [] }""", surahs) }
    assertThrows(Exception::class.java) { parseCatalog("<html>", surahs) }
  }
}
