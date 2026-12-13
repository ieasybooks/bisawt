package com.bisawt.player.core

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * The search's shared cases, read from packages/quran/src/search.json, with the checks its "about" says every runner
 * makes from the data; and the phones' spoken requests, from apps/app/modules/bisawt-player/voice.json.
 */
class SearchTest {
  private val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
  private val reciters = parseCatalog(File(repo, "packages/catalog/catalog.json").readText(), surahs).reciters
  private val surahSpellings = JSONObject(File(repo, "packages/quran/src/surah-spellings.json").readText())
  private val reciterSpellings = JSONObject(File(repo, "packages/quran/src/reciter-spellings.json").readText()).getJSONObject("reciters")
  private val names =
    Names(surahs, reciters, File(repo, "packages/quran/src/surah-spellings.json").readText(), File(repo, "packages/quran/src/reciter-spellings.json").readText())

  private fun top(query: String) = search(query, names).firstOrNull()

  @Test
  fun `every case in search json`() {
    for (case in JSONObject(File(repo, "packages/quran/src/search.json").readText()).getJSONArray("cases").objects())
      for (check in case.getJSONArray("checks").objects()) {
        val queries = check.getJSONArray("queries").strings()
        val (expected, found) =
          when {
            check.has("first") -> matchFrom(check.getJSONObject("first")) to { q: String -> top(q) }
            check.has("starts") -> check.getJSONArray("starts").objects().map { matchFrom(it) }.let { it to { q: String -> search(q, names).take(it.size) } }
            else -> check.getJSONArray("all").objects().map { matchFrom(it) } to { q: String -> search(q, names) }
          }
        assertEquals(case.getString("name"), queries.map { it to expected }, queries.map { it to found(it) })
      }
  }

  @Test
  fun `every surah is found first by its own Arabic and English names`() {
    val own = surahs.flatMapIndexed { i, s -> listOf(s.ar, s.en).map { it to Match.Surah(i + 1) } }
    assertEquals(own, own.map { (name) -> name to top(name) })
  }

  @Test
  fun `every spelling in the data finds its surah, or a reciter of that name, first`() {
    val bySurah = surahSpellings.keys().asSequence().flatMap { n -> surahSpellings.getJSONArray(n).strings().map { it to Match.Surah(n.toInt()) } }.toList()
    assertEquals(bySurah, bySurah.map { (name) -> name to top(name) })
    val nameOf = { id: String -> reciters.find { it.id == id }?.name?.en }
    val byReciter = reciterSpellings.keys().asSequence().flatMap { id -> reciterSpellings.getJSONArray(id).strings().map { it to nameOf(id) } }.toList()
    assertEquals(byReciter, byReciter.map { (name) -> name to top(name).let { if (it is Match.Reciter) nameOf(it.reciter) else it } })
  }

  @Test
  fun `the spellings are for surahs and reciters that exist`() {
    assertEquals(emptyList<String>(), surahSpellings.keys().asSequence().filter { (it.toIntOrNull() ?: 0) !in 1..SURAH_COUNT }.toList())
    assertEquals(emptyList<String>(), reciterSpellings.keys().asSequence().filter { id -> reciters.none { it.id == id } }.toList())
  }

  @Test
  fun `a spoken request plays what it names, and the one in hand for what it leaves out`() {
    val voice = JSONObject(File(repo, "apps/app/modules/bisawt-player/voice.json").readText())
    val recitation = { json: JSONObject -> Recitation(json.getInt("surah"), json.getString("reciter")) }
    val inHand = recitation(voice.getJSONObject("inHand"))
    val cases = voice.getJSONArray("cases").objects()
    val said = { c: JSONObject -> c.getString("name") to c.getString("query") }
    assertEquals(
      cases.map { said(it) to it.optJSONObject("plays")?.let(recitation) },
      cases.map { said(it) to asked(it.getString("query"), names, inHand) },
    )
  }
}

/** A match as search.json writes it, as search.ts's Match. */
private fun matchFrom(json: JSONObject): Match =
  when (val kind = json.getString("kind")) {
    "pair" -> Match.Pair(json.getInt("surah"), json.getString("reciter"))
    "surah" -> Match.Surah(json.getInt("surah"))
    "reciter" -> Match.Reciter(json.getString("reciter"))
    else -> throw AssertionError("a match of kind $kind")
  }
