// The rules' and the catalog's JSON, in the shapes the TypeScript uses: what
// crosses to the screens, what is kept on the phone, and what cases.json holds.
package com.bisawt.player.core

import org.json.JSONArray
import org.json.JSONObject

fun stateFrom(json: JSONObject) =
  State(
    reciter = json.getString("reciter"),
    surah = json.getInt("surah"),
    ayah = if (json.isNull("ayah")) null else json.getInt("ayah"),
    playing = json.getBoolean("playing"),
    places = placesFrom(json.getJSONObject("places")),
    sleep = sleepFrom(json.getJSONObject("sleep")),
  )

fun State.toJson(): JSONObject =
  JSONObject()
    .put("reciter", reciter)
    .put("surah", surah)
    .put("ayah", ayah ?: JSONObject.NULL)
    .put("playing", playing)
    .put("places", places.toJson())
    .put("sleep", sleep.toJson())

fun keptFrom(json: JSONObject) = Kept(json.getString("reciter"), json.getInt("surah"), placesFrom(json.getJSONObject("places")))

fun Kept.toJson(): JSONObject = JSONObject().put("reciter", reciter).put("surah", surah).put("places", places.toJson())

// JSON keys are strings; a surah is a number everywhere else.
private fun placesFrom(json: JSONObject) = json.keys().asSequence().associate { it.toInt() to json.getInt(it) }

private fun Map<Int, Int>.toJson() = JSONObject().also { json -> forEach { (surah, ayah) -> json.put(surah.toString(), ayah) } }

fun sleepFrom(json: JSONObject): Sleep =
  when (val kind = json.getString("kind")) {
    "off" -> Sleep.Off
    "surahEnd" -> Sleep.SurahEnd
    "timer" -> Sleep.Timer(json.getLong("endsAt"))
    else -> throw IllegalArgumentException("no sleep $kind")
  }

fun Sleep.toJson(): JSONObject =
  when (this) {
    Sleep.Off -> JSONObject().put("kind", "off")
    Sleep.SurahEnd -> JSONObject().put("kind", "surahEnd")
    is Sleep.Timer -> JSONObject().put("kind", "timer").put("endsAt", endsAt)
  }

fun eventFrom(json: JSONObject): Event =
  when (val type = json.getString("type")) {
    "refreshed" -> Event.Refreshed
    "playSurah" -> Event.PlaySurah(json.getInt("surah"), json.getLong("now"))
    "toggle" -> Event.Toggle(json.getLong("now"))
    "next" -> Event.Next
    "previous" -> Event.Previous
    "stepAyah" -> Event.StepAyah(json.getInt("by"))
    "playAyah" -> Event.PlayAyah(json.getInt("ayah"), json.getLong("now"))
    "switchReciter" -> Event.SwitchReciter(json.getString("reciter"))
    "setSleep" -> Event.SetSleep(sleepFrom(json.getJSONObject("sleep")))
    "position" -> Event.Position(json.getLong("ms"), json.getLong("now"))
    "interrupted" -> Event.Interrupted
    "ended" -> Event.Ended(json.getLong("now"))
    else -> throw IllegalArgumentException("no event $type")
  }

fun timingFrom(json: JSONObject) =
  Timing(
    basmala = if (json.isNull("basmala")) null else json.whole("basmala").also { require(it >= 0) },
    ayat = json.getJSONArray("ayat").let { ayat -> List(ayat.length()) { ayat.whole(it).also { start -> require(start >= 0) } } },
  )

/** surahs.json: the 114 surahs in order, with their names and how many ayat each has. */
fun parseSurahs(text: String): List<Surah> {
  val surahs = JSONArray(text)
  require(surahs.length() == SURAH_COUNT) { "${surahs.length()} surahs" }
  return List(SURAH_COUNT) { i -> surahs.getJSONObject(i).let { Surah(it.text("ar"), it.text("en"), it.getInt("ayat")) } }
}

/** Reads a catalog as downloaded, like parseCatalog in TypeScript. A reciter whose entry is broken is left
 *  out rather than failing the rest; a file that isn't a catalog at all, or has no reciter left to play, throws. */
fun parseCatalog(text: String, surahs: List<Surah>): Catalog {
  val reciters = JSONObject(text).getJSONArray("reciters")
  val playable = List(reciters.length()) { reciters.opt(it) }.mapNotNull { runCatching { reciterFrom(it as JSONObject, surahs) }.getOrNull() }
  require(playable.isNotEmpty()) { "no reciter in the catalog can play" }
  return Catalog(playable)
}

private val ID = Regex("^[a-z0-9-]+$")
private val SHA256 = Regex("^[0-9a-f]{64}$")
private val STYLES = setOf("murattal", "mujawwad")

private fun reciterFrom(json: JSONObject, surahs: List<Surah>): Reciter {
  val id = json.text("id").also { require(ID.matches(it)) }
  val name = json.getJSONObject("name").let { Name(it.text("ar"), it.text("en")) }.also { require(it.ar.isNotEmpty() && it.en.isNotEmpty()) }
  val style = json.text("style").also { require(it in STYLES) }
  val entries = json.getJSONArray("surahs").also { require(it.length() == SURAH_COUNT) }
  val audio =
    List(SURAH_COUNT) { i ->
      val entry = entries.getJSONObject(i)
      require(SHA256.matches(entry.text("sha256")))
      SurahAudio(
        file = entry.text("file"),
        bytes = entry.whole("bytes").also { require(it > 0) },
        duration = entry.whole("duration").also { require(it > 0) },
        timing = timingFrom(entry),
      ).also { require(timingProblem(it, i + 1, surahs) == null) }
    }
  return Reciter(id, name, style, audio)
}

/** A string, not anything org.json would turn into one. */
private fun JSONObject.text(key: String): String = get(key) as? String ?: throw IllegalArgumentException("$key isn't a string")

/** A whole number, as zod's int() takes it. */
private fun JSONObject.whole(key: String) = whole(get(key))

private fun JSONArray.whole(index: Int) = whole(get(index))

private fun whole(value: Any): Long {
  require(value is Number && value.toDouble() % 1.0 == 0.0) { "$value isn't a whole number" }
  return value.toLong()
}
