// A spoken request, as the car's assistant passes it on ("Surah Al-Kahf by Mishary
// Alafasy", «سورة الكهف بصوت مشاري العفاسي»): the surah and the reciter it names.
// Names are folded as the screens' search folds them (packages/quran/src/search.ts),
// and found by the same spellings; modules/bisawt-player/voice.json holds the cases.
package com.bisawt.player.core

import java.text.Normalizer
import org.json.JSONObject

/** What a request names: a surah, a reciter, both, or neither. */
data class Asked(val surah: Int?, val reciter: String?)

/**
 * The names requests are matched against: each surah's and each reciter's, with the spellings search finds them by
 * (packages/quran/src/surah-spellings.json and reciter-spellings.json, given as their JSON).
 */
class Names(surahs: List<Surah>, reciters: List<Reciter>, surahSpellings: String, reciterSpellings: String) {
  private val bySurah = JSONObject(surahSpellings)
  private val spellings = JSONObject(reciterSpellings)
  private val byReciter = spellings.getJSONObject("reciters")

  /** A surah is named whole, in any of its spellings: its keys by surah number. */
  internal val surahKeys: List<Set<String>> =
    surahs.mapIndexed { i, surah -> (listOf(surah.ar, surah.en) + texts(bySurah, (i + 1).toString())).mapTo(HashSet()) { key(words(it)) } }

  /** A reciter is named by any run of his name's words, "Alafasy" or «مشاري العفاسي». */
  internal val reciterKeys: List<Pair<Reciter, Set<String>>> =
    reciters.map { reciter ->
      val runs = HashSet<String>()
      for (name in listOf(reciter.name.ar, reciter.name.en) + texts(byReciter, reciter.id)) {
        val words = words(name)
        for (i in words.indices) for (j in i until words.size) runs += key(words.subList(i, j + 1))
      }
      reciter to runs
    }

  /** The style a word asks for: «مجود» or murattal. */
  internal val styles: Map<String, String> =
    spellings.getJSONObject("styles").let { all -> all.keys().asSequence().flatMap { style -> texts(all, style).map { key(words(it)) to style } }.toMap() }

  private fun texts(json: JSONObject, key: String) = json.optJSONArray(key)?.let { list -> List(list.length()) { list.getString(it) } } ?: emptyList()
}

/**
 * The surah and the reciter a request names. Of the ways its words can name them, the one that accounts for most of
 * its words wins, then the one with the longest name in it: "Ibrahim Al-Dosari" is the reciter, not Surah Ibrahim by
 * Yasser Al-Dosari. A style word keeps that style's recording where a name has both. A surah's number counts too.
 */
fun asked(query: String, names: Names): Asked {
  val words = words(query)
  val styles = words.mapNotNull { names.styles[key(listOf(it))] }.toSet()
  val surahs = ArrayList<Found<Int>>()
  val reciters = ArrayList<Found<String>>()
  for (i in words.indices)
    for (j in i until words.size) {
      val run = key(words.subList(i, j + 1))
      if (i == j) run.toIntOrNull()?.takeIf { it in 1..SURAH_COUNT }?.let { surahs += Found(it, i, j) }
      names.surahKeys.forEachIndexed { s, keys -> if (run in keys) surahs += Found(s + 1, i, j) }
      for ((reciter, keys) in names.reciterKeys) if (run in keys && (styles.isEmpty() || reciter.style in styles)) reciters += Found(reciter.id, i, j)
    }
  val ways =
    surahs.map { Asked(it.what, null) to listOf(it) } +
      reciters.map { Asked(null, it.what) to listOf(it) } +
      surahs.flatMap { s -> reciters.filter { r -> r.to < s.from || r.from > s.to }.map { r -> Asked(s.what, r.what) to listOf(s, r) } }
  // Of equals, the first: a surah before a reciter, surahs in order and reciters in the catalog's.
  return ways.maxWithOrNull(compareBy({ (_, found) -> found.sumOf { it.size } }, { (_, found) -> found.maxOf { it.size } }))?.first ?: Asked(null, null)
}

/** A name found in a request's words `from` to `to`. */
private data class Found<T>(val what: T, val from: Int, val to: Int) {
  val size
    get() = to - from + 1
}

/** Words a name may come with or without: «الكهف» or «كهف», Al-Kahf or Kahf. */
private val ARTICLES = setOf("al", "el", "an", "ar", "as", "ash", "at", "ath", "ad", "adh", "az", "ال")

/** An article written onto its word: Alafasy, Alkahf, «الكهف». */
private val GLUED = Regex("^(?:(?:al|el)([a-z]{3,})|ال(\\p{L}{2,}))$")

private val MARKS = Regex("\\p{M}|[\\u0640\\u06E5\\u06E6\\u0621'`\\u2019\\u2018\\u00B4\\u02BF\\u02BE\\u02BC\\u02BB]")

/**
 * Lower case, without marks, apostrophes, tatweel or hamza, with each letter's other forms as one (ا for أ إ آ ٱ, ي
 * for ى, ه for ة) and Latin digits: fold in search.ts.
 */
internal fun fold(text: String): String =
  Normalizer.normalize(text, Normalizer.Form.NFKD)
    .lowercase()
    .replace(MARKS, "")
    .map {
      when (it) {
        'ٱ' -> 'ا'
        'ى', 'ی' -> 'ي'
        'ک' -> 'ك'
        'ة', 'ە' -> 'ه'
        in '٠'..'٩' -> '0' + (it - '٠')
        in '۰'..'۹' -> '0' + (it - '۰')
        else -> it
      }
    }
    .joinToString("")

/** A text's words, folded, without their articles, each Latin one with its vowels as people swap them (latin in search.ts). */
internal fun words(text: String): List<String> =
  fold(text).split(Regex("[^\\p{L}\\p{N}]+")).filter { it.isNotEmpty() && it !in ARTICLES }.map { word ->
    val bare = GLUED.matchEntire(word)?.groupValues?.let { it[1].ifEmpty { it[2] } } ?: word
    if (bare.any { it in 'a'..'z' }) latin(bare) else bare
  }

/** Yaseen and Yasin, Hood and Hud, Quraysh and Quraish meet; q is k, and a final h after a vowel goes (Baqarah). */
private fun latin(word: String) =
  word.replace('q', 'k').replace('e', 'i').replace('o', 'u').replace('y', 'i').replace('w', 'u').replace(Regex("([aiu])h$"), "$1")

/** Words joined, so that "Ya Seen" meets Yaseen, with doubled letters as one: squeeze in search.ts. */
internal fun key(words: List<String>) = words.joinToString("").replace(Regex("(sh|th|dh|kh|gh)\\1"), "$1").replace(Regex("(.)\\1+"), "$1")
