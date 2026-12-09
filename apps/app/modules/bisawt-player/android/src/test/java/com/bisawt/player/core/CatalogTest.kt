package com.bisawt.player.core

import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

/** The catalog's shared cases, read from packages/catalog/src/cases.json. How they run is in its "about". */
class CatalogTest {
  private val repo = File(System.getProperty("bisawt.repo")!!)
  private val cases = JSONObject(File(repo, "packages/catalog/src/cases.json").readText())
  private val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
  private val bundled = File(repo, "packages/catalog/catalog.json").readText()
  private val ids = JSONObject(bundled).getJSONArray("reciters").let { all -> List(all.length()) { all.getJSONObject(it).getString("id") } }

  @Test
  fun `ayahAt tells what is recited`() {
    for (c in cases.getJSONArray("ayahAt").objects()) {
      val timing = timingFrom(c.getJSONObject("timing"))
      for (pair in c.getJSONArray("at").arrays()) {
        val ayah = if (pair.isNull(1)) null else pair.getInt(1)
        assertEquals("${c.getString("name")} at ${pair.getLong(0)}", ayah, ayahAt(timing, pair.getLong(0)))
      }
    }
  }

  @Test
  fun `passes lists the recitation in time order`() {
    for (c in cases.getJSONArray("passes").objects()) {
      val expected = c.getJSONArray("passes").arrays().map { Pass(it.getInt(0), it.getLong(1)) }
      assertEquals(c.getString("name"), expected, passes(timingFrom(c.getJSONObject("timing"))))
    }
  }

  @Test
  fun `keeps every reciter of the catalog the app ships`() {
    assertEquals(ids, parseCatalog(bundled, surahs).reciters.map { it.id })
  }

  @Test
  fun `leaves out a broken reciter and keeps the rest`() {
    for (c in cases.getJSONArray("broken").objects()) {
      assertEquals(c.getString("name"), ids.drop(1), parseCatalog(patched(c), surahs).reciters.map { it.id })
    }
  }

  @Test
  fun `keeps a valid reciter`() {
    for (c in cases.getJSONArray("valid").objects()) {
      assertEquals(c.getString("name"), ids, parseCatalog(patched(c), surahs).reciters.map { it.id })
    }
  }

  @Test
  fun `refuses what isn't a catalog`() {
    val texts = cases.getJSONArray("notCatalogs").let { all -> List(all.length()) { all.getString(it) } }
    for (text in texts) assertThrows(text, Exception::class.java) { parseCatalog(text, surahs) }
  }

  /** catalog.json with a case's patch done on its first reciter. */
  private fun patched(case: JSONObject): String {
    val catalog = JSONObject(bundled)
    val reciter = catalog.getJSONArray("reciters").getJSONObject(0)
    for (operation in case.getJSONArray("patch").objects()) {
      val keys = operation.getString("path").split("/").drop(1)
      val parent = keys.dropLast(1).fold<String, Any>(reciter) { node, key -> if (node is JSONArray) node.get(key.toInt()) else (node as JSONObject).get(key) }
      val last = keys.last()
      val remove = operation.getString("op") == "remove"
      when {
        parent is JSONArray && !remove -> parent.put(last.toInt(), operation.get("value"))
        parent is JSONArray -> parent.remove(last.toInt())
        !remove -> (parent as JSONObject).put(last, operation.get("value"))
        else -> (parent as JSONObject).remove(last)
      }
    }
    return catalog.toString()
  }

  private fun JSONArray.objects() = List(length()) { getJSONObject(it) }

  private fun JSONArray.arrays() = List(length()) { getJSONArray(it) }
}
