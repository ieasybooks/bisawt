package com.bisawt.player.core

import java.io.File
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

/** The shared cases every player runs, read from packages/player/src/cases.json. How a case runs is in its "about". */
@RunWith(Parameterized::class)
class CasesTest(@Suppress("unused") private val name: String, private val case: JSONObject) {
  companion object {
    private val cases = JSONObject(File(repo, "packages/player/src/cases.json").readText())

    @JvmStatic
    @Parameterized.Parameters(name = "{0}")
    fun cases(): List<Array<Any>> =
      listOf("launches", "cases")
        .flatMap { list -> cases.getJSONArray(list).objects() }
        .map { arrayOf(it.getString("name"), it) }
  }

  private val recordings =
    object : Recordings {
      private val catalog = cases.getJSONArray("catalog").objects()
      private val unplayable = case.optJSONObject("unplayable") ?: JSONObject()

      override val reciters = catalog.map { it.getString("id") }

      override fun timing(reciter: String, surah: Int): Timing {
        val timing = catalog.find { it.getString("id") == reciter }?.getJSONObject("timings")?.optJSONObject(surah.toString())
        return timingFrom(timing ?: throw AssertionError("no timings for $reciter $surah"))
      }

      override fun playable(reciter: String, surah: Int): Boolean {
        val not = unplayable.optJSONArray(reciter) ?: return true
        return (0 until not.length()).none { not.getInt(it) == surah }
      }
    }

  @Test
  fun runs() {
    val result = if (case.has("kept")) launch(case.optJSONObject("kept")?.let(::keptFrom), recordings) else events()

    val expect = case.getJSONObject("expect")
    val state = result.state.toJson()
    val expected = expect.optJSONObject("state") ?: JSONObject()
    for (field in expected.keys()) assertEquals(field, plain(expected.get(field)), plain(state.get(field)))
    assertEquals(plain(expect.getJSONArray("commands")), result.commands.map(::plain))
  }

  private fun events(): Step {
    val start = JSONObject(cases.getJSONObject("start").toString())
    val given = case.optJSONObject("state") ?: JSONObject()
    for (field in given.keys()) start.put(field, given.get(field))
    var result = Step(stateFrom(start), emptyList())
    val events = case.getJSONArray("events")
    for (i in 0 until events.length()) result = step(result.state, eventFrom(events.getJSONObject(i)), recordings)
    return result
  }

  /** JSON as Kotlin values, so equal JSON compares equal whatever org.json parsed its numbers as. */
  private fun plain(value: Any?): Any? =
    when (value) {
      JSONObject.NULL, null -> null
      is JSONObject -> value.keys().asSequence().associateWith { plain(value.get(it)) }
      is JSONArray -> List(value.length()) { plain(value.get(it)) }
      is Number -> value.toLong()
      is Command -> plain(commandJson(value))
      else -> value
    }

  private fun commandJson(command: Command): JSONObject =
    when (command) {
      is Command.Load ->
        JSONObject().put("type", "load").put("reciter", command.reciter).put("surah", command.surah).put("ms", command.ms).put("play", command.play)
      is Command.Seek -> JSONObject().put("type", "seek").put("ms", command.ms)
      Command.Play -> JSONObject().put("type", "play")
      Command.Pause -> JSONObject().put("type", "pause")
    }
}

/** The states cases start from, as packages/player's types write them; the player itself only writes its state. */
private fun stateFrom(json: JSONObject) =
  State(
    reciter = json.getString("reciter"),
    surah = json.getInt("surah"),
    ayah = if (json.isNull("ayah")) null else json.getInt("ayah"),
    playing = json.getBoolean("playing"),
    places = placesFrom(json.getJSONObject("places")),
    sleep = sleepFrom(json.getJSONObject("sleep")),
    recent = recentFrom(json.getJSONArray("recent")),
  )
