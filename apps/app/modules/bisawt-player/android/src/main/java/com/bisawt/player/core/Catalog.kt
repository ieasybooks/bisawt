// The catalog as packages/catalog/src/index.ts reads it: every reciter's audio
// for each surah, with when each ayah starts in it (docs/catalog.md).
package com.bisawt.player.core

import org.json.JSONArray
import org.json.JSONObject

/** The Quran's surahs. surahs.json, which the catalog is checked against, lists each of them. */
const val SURAH_COUNT = 114

data class Surah(val ar: String, val en: String, val ayat: Int)

data class Name(val ar: String, val en: String)

/** When a recording's basmala and ayat start: what the player and the ayat page follow. */
data class Timing(
  /** Null where the surah has none (hasBasmala) and where the reciter doesn't say it. */
  val basmala: Long?,
  /** When each ayah is first recited: ayat[0] is ayah 1. */
  val ayat: List<Long>,
  /** Each time the reciter recites an ayah again, as an imam does in prayer, in time order. */
  val again: List<Pass> = emptyList(),
)

/** A stretch of a recitation: an ayah (0 for the basmala) from `start` until the next pass starts, or the file ends. */
data class Pass(val ayah: Int, val start: Long)

data class SurahAudio(
  /** The file's key under the audio address: <reciter>/<surah>.<hash>.mp3, which never takes other bytes. */
  val file: String,
  val bytes: Long,
  val sha256: String,
  val duration: Long,
  val timing: Timing,
)

data class Reciter(val id: String, val name: Name, val style: String, val surahs: List<SurahAudio>)

data class Catalog(val reciters: List<Reciter>)

/** Whether a surah has a basmala before ayah 1: all but Al-Fatihah, where the basmala is ayah 1, and At-Tawbah, which has none. */
private fun hasBasmala(surah: Int) = surah != 1 && surah != 9

/** Why a surah's audio doesn't fit the surah, or null when it does. */
private fun timingProblem(audio: SurahAudio, surah: Int, surahs: List<Surah>): String? {
  val starts = audio.timing.ayat
  val basmala = audio.timing.basmala
  val again = audio.timing.again
  val ayat = surahs[surah - 1].ayat
  return when {
    starts.size != ayat -> "${starts.size} ayah starts for $ayat ayat"
    starts.zipWithNext().any { (before, at) -> at <= before } -> "ayah starts out of order"
    basmala != null && !hasBasmala(surah) -> "a basmala where the surah has none"
    basmala != null && basmala >= starts[0] -> "basmala after ayah 1"
    starts[ayat - 1] >= audio.duration -> "an ayah starts after the end"
    else ->
      again.withIndex().firstNotNullOfOrNull { (i, pass) ->
        when {
          pass.ayah !in 1..ayat -> "a later pass of ayah ${pass.ayah}, which the surah doesn't have"
          pass.start <= starts[pass.ayah - 1] -> "a later pass of ayah ${pass.ayah} before its first"
          i > 0 && pass.start <= again[i - 1].start -> "later passes out of order"
          pass.start in starts -> "a later pass that starts with another ayah"
          pass.start >= audio.duration -> "a later pass after the end"
          else -> null
        }
      }
  }
}

/** The recitation in time order: the basmala, each ayah's first recitation and every later pass. */
fun passes(timing: Timing): List<Pass> {
  val first = timing.ayat.mapIndexed { i, start -> Pass(i + 1, start) }
  return listOfNotNull(timing.basmala?.let { Pass(0, it) }) + (first + timing.again).sortedBy { it.start }
}

/**
 * What is being recited at `ms`: an ayah's number, 0 for the basmala, or null before either, where a reciter may say
 * the isti'adha. A later pass counts from its start, as an ayah's first does.
 */
fun ayahAt(timing: Timing, ms: Long): Int? {
  val ayat = timing.ayat
  val again = timing.again
  if (ms < ayat[0]) return if (timing.basmala != null && ms >= timing.basmala) 0 else null
  val first = lastAtOrBefore(ayat.size, ms) { ayat[it] }
  val later = lastAtOrBefore(again.size, ms) { again[it].start }
  return if (later >= 0 && again[later].start > ayat[first]) again[later].ayah else first + 1
}

/** The index of the last of `count` starts, in time order, at or before `ms`; -1 if none is. */
private inline fun lastAtOrBefore(count: Int, ms: Long, start: (Int) -> Long): Int {
  var low = -1
  var high = count - 1
  while (low < high) {
    val mid = (low + high + 1) ushr 1
    if (start(mid) <= ms) low = mid else high = mid - 1
  }
  return low
}

fun timingFrom(json: JSONObject) =
  Timing(
    // Given in every surah, null where there is none, as packages/catalog reads it.
    basmala = json.get("basmala").let { if (it == JSONObject.NULL) null else whole(it).also { basmala -> require(basmala >= 0) } },
    ayat = json.getJSONArray("ayat").let { ayat -> List(ayat.length()) { ayat.whole(it).also { start -> require(start >= 0) } } },
    // Only where the reciter goes back, each pass as [ayah, start]: null there is broken, as an ayah past an Int is,
    // which toInt() would wrap round to another.
    again =
      if (!json.has("again")) emptyList()
      else
        json.getJSONArray("again").let { again ->
          List(again.length()) { i ->
            again.getJSONArray(i).also { require(it.length() == 2) }.let { Pass(Math.toIntExact(it.whole(0)), it.whole(1)) }
          }
        },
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
      SurahAudio(
        file = entry.text("file"),
        bytes = entry.whole("bytes").also { require(it > 0) },
        sha256 = entry.text("sha256").also { require(SHA256.matches(it)) },
        duration = entry.whole("duration").also { require(it > 0) },
        timing = timingFrom(entry),
      ).also { require(timingProblem(it, i + 1, surahs) == null) }
    }
  return Reciter(id, name, style, audio)
}

/** A string, not anything org.json would turn into one. */
private fun JSONObject.text(key: String): String = get(key) as? String ?: throw IllegalArgumentException("$key isn't a string")

/** A whole number, as packages/catalog takes it. */
private fun JSONObject.whole(key: String) = whole(get(key))

private fun JSONArray.whole(index: Int) = whole(get(index))

private fun whole(value: Any): Long {
  require(value is Number && value.toDouble() % 1.0 == 0.0) { "$value isn't a whole number" }
  return value.toLong()
}
