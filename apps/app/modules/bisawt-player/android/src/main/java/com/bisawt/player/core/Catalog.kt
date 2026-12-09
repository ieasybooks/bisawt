// The catalog as packages/catalog/src/index.ts reads it: every reciter's audio
// for each surah, with when each ayah starts in it (docs/catalog.md).
package com.bisawt.player.core

/** The Quran's surahs. surahs.json, which the catalog is checked against, lists each of them. */
const val SURAH_COUNT = 114

data class Surah(val ar: String, val en: String, val ayat: Int)

data class Name(val ar: String, val en: String)

/** When a recording's basmala and ayat start: what the player and the ayat page follow. */
data class Timing(
  /** Null where the surah has none (hasBasmala) and where the reciter doesn't say it. */
  val basmala: Long?,
  /** ayat[0] is ayah 1. */
  val ayat: List<Long>,
)

data class SurahAudio(
  /** The file's key under the audio address: <reciter>/<surah>.<hash>.mp3, which never takes other bytes. */
  val file: String,
  val bytes: Long,
  val duration: Long,
  val timing: Timing,
)

data class Reciter(val id: String, val name: Name, val style: String, val surahs: List<SurahAudio>)

data class Catalog(val reciters: List<Reciter>)

/** Whether a surah has a basmala before ayah 1: all but Al-Fatihah, where the basmala is ayah 1, and At-Tawbah, which has none. */
fun hasBasmala(surah: Int) = surah != 1 && surah != 9

/** Why a surah's audio doesn't fit the surah, or null when it does. */
fun timingProblem(audio: SurahAudio, surah: Int, surahs: List<Surah>): String? {
  val starts = audio.timing.ayat
  val basmala = audio.timing.basmala
  val ayat = surahs[surah - 1].ayat
  return when {
    starts.size != ayat -> "${starts.size} ayah starts for $ayat ayat"
    starts.zipWithNext().any { (before, at) -> at <= before } -> "ayah starts out of order"
    basmala != null && !hasBasmala(surah) -> "a basmala where the surah has none"
    basmala != null && basmala >= starts[0] -> "basmala after ayah 1"
    starts[ayat - 1] >= audio.duration -> "an ayah starts after the end"
    else -> null
  }
}

/** What is being recited at `ms`: an ayah's number, 0 for the basmala, or null before either, where a reciter may say the isti'adha. */
fun ayahAt(timing: Timing, ms: Long): Int? {
  val ayat = timing.ayat
  if (ms < ayat[0]) return if (timing.basmala != null && ms >= timing.basmala) 0 else null
  var low = 0
  var high = ayat.size - 1
  while (low < high) {
    val mid = (low + high + 1) ushr 1
    if (ayat[mid] <= ms) low = mid else high = mid - 1
  }
  return low + 1
}
