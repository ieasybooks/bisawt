package com.bisawt.player.core

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StayingTest {
  private fun audio(file: String) = SurahAudio(file, 1, file, 1000, Timing(null, listOf(0)))

  private fun reciter(id: String, vararg files: String) = Reciter(id, Name(id, id), "murattal", files.map(::audio))

  private val played = Catalog(listOf(reciter("a", "a1", "a2"), reciter("b", "b1", "b2")))
  private val fetched = Catalog(listOf(reciter("a", "a1", "a2-new"), reciter("b", "b1", "b2-new")))

  private fun on(vararg files: String): (SurahAudio) -> Boolean = { it.file in files }

  @Test
  fun `a downloaded reciter whose new files aren't on the phone yet stays on the ones that are`() {
    assertEquals(setOf("a"), staying(setOf("a"), played, fetched, on("a1", "a2")))
  }

  @Test
  fun `once his new files are all on the phone he takes them`() {
    assertEquals(emptySet<String>(), staying(setOf("a"), played, fetched, on("a1", "a2", "a2-new")))
  }

  @Test
  fun `a reciter still downloading takes the new files at once`() {
    assertEquals(emptySet<String>(), staying(setOf("a"), played, fetched, on("a1")))
  }

  @Test
  fun `a reciter not downloaded, or one the fetched catalog no longer has, doesn't stay`() {
    assertEquals(emptySet<String>(), staying(setOf("b"), played, fetched, on("a1", "a2")))
    assertEquals(emptySet<String>(), staying(setOf("a"), played, Catalog(listOf(reciter("b", "b1", "b2-new"))), on("a1", "a2")))
  }

  @Test
  fun `a new file that can't be fetched leaves a staying reciter on his, and any other file stops the download`() {
    // `played` has a staying on a1 and a2 while a2-new comes.
    assertTrue(newWhileStaying(played, "a", "a2-new"))
    assertFalse(newWhileStaying(played, "a", "a2"))
    assertFalse(newWhileStaying(played, "c", "c1"))
  }

  @Test
  fun `a staying reciter keeps his surahs in the catalog the phone plays, and the others take the fetched ones`() {
    val repo = File(System.getProperty("bisawt.repo")!!)
    val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
    val had = File(repo, "packages/catalog/catalog.json").readText()
    val (first, second) = parseCatalog(had, surahs).reciters.take(2).map { it.id }
    // A refresh gives both reciters another Al-Fatihah.
    val next = JSONObject(had)
    for (i in 0..1) next.getJSONArray("reciters").getJSONObject(i).getJSONArray("surahs").getJSONObject(0).put("sha256", "f".repeat(64))
    val fresh = next.toString()

    val playing = parseCatalog(withStaying(fresh, surahsOf(had, setOf(first))), surahs).reciters
    assertEquals(parseCatalog(had, surahs).reciters.find { it.id == first }, playing.find { it.id == first })
    assertEquals(parseCatalog(fresh, surahs).reciters.find { it.id == second }, playing.find { it.id == second })
  }
}
