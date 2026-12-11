package com.bisawt.player.core

import com.ibm.icu.text.Collator
import com.ibm.icu.util.ULocale
import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

/** What the car lists, read from apps/app/modules/bisawt-player/car.json. How a case runs is in its "about". */
@RunWith(Parameterized::class)
class CarTest(@Suppress("unused") private val name: String, private val case: JSONObject) {
  companion object {
    private val cases = JSONObject(File(repo, "apps/app/modules/bisawt-player/car.json").readText())
    private val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())
    private val reciters =
      cases.getJSONArray("reciters").objects().map {
        val name = it.getJSONObject("name")
        Reciter(it.getString("id"), Name(name.getString("ar"), name.getString("en")), it.getString("style"), emptyList())
      }

    @JvmStatic @Parameterized.Parameters(name = "{0}") fun cases(): List<Array<Any>> = cases.getJSONArray("cases").objects().map { arrayOf(it.getString("name"), it) }
  }

  @Test
  fun lists() {
    val given = JSONObject(cases.getJSONObject("start").toString())
    case.optJSONObject("given")?.let { over -> for (field in over.keys()) given.put(field, over.get(field)) }
    val lang = given.getString("lang")
    val unplayable = given.getJSONObject("unplayable")
    val shelf =
      Shelf(
        english = lang == "en",
        words = words,
        state = State(given.getString("reciter"), given.getInt("surah"), null, false, placesFrom(given.getJSONObject("places")), Sleep.Off, recentFrom(given.getJSONArray("recent"))),
        favourites = given.getJSONArray("favourites").strings(),
        reciters = reciters,
        surahs = surahs,
        playable = { reciter, surah -> unplayable.optJSONArray(reciter)?.let { not -> (0 until not.length()).none { not.getInt(it) == surah } } ?: true },
        // Android's own collation is ICU's, as the picker's is; the JVM's differs.
        byName = Collator.getInstance(ULocale(lang)).let { collator -> Comparator { a, b -> collator.compare(a, b) } },
      )
    val expected = if (case.isNull("expect")) null else case.getJSONArray("expect").objects().map(::sectionFrom)
    assertEquals(expected, carList(case.getString("list"), shelf))
    for (row in expected.orEmpty().flatMap { it.rows }) assertEquals(row.id, row.plays, recitationOf(row.id))
  }

  private fun sectionFrom(json: JSONObject) =
    CarSection(
      if (json.isNull("title")) null else json.getString("title"),
      json.getJSONArray("rows").objects().map { row ->
        CarRow(
          row.getString("id"),
          row.getString("title"),
          if (row.isNull("detail")) null else row.getString("detail"),
          row.getBoolean("enabled"),
          row.getBoolean("current"),
          row.optJSONObject("plays")?.let { Recitation(it.getInt("surah"), it.getString("reciter")) },
        )
      },
    )
}

/** The names car.json gives a surah the player plays, or can't: its titles and refusals. */
class TitleTest {
  private val cases = JSONObject(File(repo, "apps/app/modules/bisawt-player/car.json").readText())
  private val surahs = parseSurahs(File(repo, "packages/catalog/src/surahs.json").readText())

  @Test
  fun `the title carries the ayah being recited`() {
    for (c in cases.getJSONArray("titles").objects()) {
      val ayah = if (c.isNull("ayah")) null else c.getInt("ayah")
      assertEquals(c.toString(), c.getString("title"), nowPlayingTitle(surahs[c.getInt("surah") - 1], ayah, c.getString("lang") == "en", words))
    }
  }

  @Test
  fun `a surah that can't play says why`() {
    for (c in cases.getJSONArray("refusals").objects())
      assertEquals(c.toString(), c.getString("says"), needsConnection(surahs[c.getInt("surah") - 1], c.getString("lang") == "en", words))
  }
}

private val words = Words(File(repo, "apps/app/modules/bisawt-player/words.json").readText())

