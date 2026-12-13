// The search: surahs and reciters, found by number or by name in any common spelling, Arabic or English, while the
// name is still being typed. packages/quran/src/search.ts in Kotlin, step for step, so that the car finds what the
// screens do; every search runs packages/quran/src/search.json (SearchTest), which holds them to the same answers. On
// top of it, `asked`: what a request said to the car's assistant asks to play. See docs/quran.md.
package com.bisawt.player.core

import java.text.Normalizer
import org.json.JSONObject

/** What a search finds: a surah and a reciter together, a surah, or a reciter. */
sealed interface Match {
  data class Pair(val surah: Int, val reciter: String) : Match

  data class Surah(val surah: Int) : Match

  data class Reciter(val reciter: String) : Match
}

/**
 * How well a query fits a name, best first: all of it, some of its words, the start of it, or the start of a later word
 * in it.
 */
private const val ALL = 4
private const val WORDS = 3
private const val START = 2
private const val LATER = 1

/** Words that say a surah's name comes next: «سورة الكهف», "Surah Al-Kahf". */
private val SURAH_WORDS = setOf("surah", "sura", "surat", "soorah", "soora", "سوره")

/** Words a query may carry around a name: «سورة الكهف», "Kahf by Alafasy", «بصوت العفاسي». */
private val NOISE = SURAH_WORDS + setOf("by", "sheikh", "shaikh", "shaykh", "qari", "بصوت", "الشيخ", "شيخ", "القاري", "قاري")
private val ARTICLES = setOf("al", "el", "an", "ar", "as", "ash", "at", "ath", "ad", "adh", "az", "ال")

/** An article written onto its word: Alafasy, Elkahf, الكهف. */
private val GLUED = Regex("^(?:(al|el)([a-z]{3,})|(ال)(\\p{L}{2,}))$")
private val LATIN = Regex("[a-z]")

/**
 * A folded word. `typed` is the same but for the query's last word, which may be half typed: it keeps a final h that
 * `text` drops (Kah, on the way to Kahf). `afterSurah`: it is said right after «سورة» or "surah", or after an article
 * that is, so a surah's name starts with it.
 */
internal data class Word(val text: String, val typed: String, val article: Boolean, val afterSurah: Boolean = false)

/** How well an exact and a prefix match of a key count. */
internal class Fit(var exact: Int, var prefix: Int)

/** The keys a name is found by, each with how well an exact and a prefix match count. */
internal typealias Keys = Map<String, Fit>

private class Scored<T>(val what: T, val quality: Int)

/** `words`: how many of the query's words the match was found by, where it was found by a part of the query. */
private class Ranked(val match: Match, val quality: Int, val words: Int? = null)

private val MARKS = Regex("\\p{M}|[\\u0640\\u06E5\\u06E6\\u0621'`\\u2019\\u2018\\u00B4\\u02BF\\u02BE\\u02BC\\u02BB]")

/** Lower case, without marks, apostrophes, tatweel or hamza. */
private fun unmarked(text: String) = Normalizer.normalize(text, Normalizer.Form.NFKD).lowercase().replace(MARKS, "")

/** Unmarked, with each letter's other forms as one (ا for أ إ آ ٱ, ي for ى, ه for ة) and Latin digits. */
private fun fold(text: String): String =
  unmarked(text)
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

/**
 * Latin vowels as people swap them in Arabic names (Yaseen, Yasin; Hood, Hud; Quraysh, Quraish; Kawthar, Kauthar), q as
 * k, and a final h after a vowel dropped (Baqarah, Baqara). Doubled letters are squeezed after joining.
 */
private fun vowels(word: String) = word.replace('q', 'k').replace('e', 'i').replace('o', 'u').replace('y', 'i').replace('w', 'u')

private val FINAL_H = Regex("([aiu])h$")

private fun latin(word: String) = vowels(word).replace(FINAL_H, "$1")

private val BETWEEN_WORDS = Regex("[^\\p{L}\\p{N}]+")

/** A text's words, folded, without the noise, each article a word of its own. `typing`: the text is a query, whose last word may be half typed. */
private fun words(text: String, typing: Boolean = false): List<Word> {
  // Each word, and whether it is said right after «سورة» or "surah", or after an article that is.
  val found = ArrayList<Pair<String, Boolean>>()
  var afterSurah = false
  for (word in fold(text).split(BETWEEN_WORDS).filter { it.isNotEmpty() }) {
    if (word in NOISE) afterSurah = word in SURAH_WORDS
    else {
      found += word to afterSurah
      afterSurah = afterSurah && word in ARTICLES
    }
  }
  return found.flatMapIndexed { i, (word, named) ->
    if (word in ARTICLES) return@flatMapIndexed listOf(Word(word, word, true))
    val glued = GLUED.matchEntire(word)
    val rest = glued?.let { (it.groups[2] ?: it.groups[4])!!.value } ?: word
    val isLatin = LATIN.containsMatchIn(rest)
    val text = if (isLatin) latin(rest) else rest
    val plain = Word(text, if (isLatin && typing && i == found.size - 1) vowels(rest) else text, false, named)
    if (glued == null) return@flatMapIndexed listOf(plain)
    val article = (glued.groups[1] ?: glued.groups[3])!!.value
    listOf(Word(article, article, true), plain)
  }
}

/** Words three ways: their articles as written, each Latin one as "al", and none. */
private fun forms(name: List<Word>): List<List<Word>> =
  listOf(name, name.map { if (it.article && LATIN.containsMatchIn(it.text)) it.copy(text = "al", typed = "al") else it }, name.filter { !it.article })

private val DOUBLED_PAIR = Regex("(sh|th|dh|kh|gh)\\1")
private val DOUBLED = Regex("(.)\\1+")

private fun squeeze(key: String) = key.replace(DOUBLED_PAIR, "$1").replace(DOUBLED, "$1")

private fun join(name: List<Word>, typed: Boolean = false) = squeeze(name.joinToString("") { if (typed) it.typed else it.text })

/** Every run of a name's words that doesn't end on an article, in each form. */
private fun keysOf(names: List<String>): Keys {
  val keys = HashMap<String, Fit>()
  for (name in names)
    for (form in forms(words(name)))
      for (i in form.indices)
        for (j in i until form.size) {
          if (form[j].article) continue
          val fit = keys.getOrPut(join(form.subList(i, j + 1))) { Fit(0, 0) }
          fit.exact = maxOf(fit.exact, if (i == 0 && j == form.size - 1) ALL else WORDS)
          fit.prefix = maxOf(fit.prefix, if (i == 0) START else LATER)
        }
  return keys
}

/** How well the query's keys, whole or as typed so far, fit a name's. */
private fun quality(whole: Collection<String>, typed: Collection<String>, keys: Keys): Int {
  var best = 0
  for ((key, fit) in keys) {
    if (key in whole) best = maxOf(best, fit.exact) else if (typed.any { key.startsWith(it) }) best = maxOf(best, fit.prefix)
  }
  return best
}

/**
 * The names a search finds, worked out once for a catalog: each surah's and each reciter's keys, from their names and
 * the spellings no folding reaches, packages/quran/src/surah-spellings.json and reciter-spellings.json, given as their
 * JSON.
 */
class Names(surahs: List<Surah>, val reciters: List<Reciter>, surahSpellings: String, reciterSpellings: String) {
  internal val surahCount = surahs.size
  private val bySurah = JSONObject(surahSpellings)
  private val spellings = JSONObject(reciterSpellings)
  private val byReciter = spellings.getJSONObject("reciters")

  internal val surahKeys: List<Keys> = surahs.mapIndexed { i, s -> keysOf(listOf(s.ar, s.en) + texts(bySurah, (i + 1).toString())) }
  internal val reciterKeys: List<Keys> = reciters.map { keysOf(listOf(it.name.ar, it.name.en) + texts(byReciter, it.id)) }
  internal val listed: Map<String, Int> = reciters.withIndex().associate { (i, r) -> r.id to i }

  /** The style each of its words asks for: «مجود», murattal. */
  internal val styleWords: Map<String, String> =
    spellings.getJSONObject("styles").let { all ->
      all.keys().asSequence().flatMap { style -> texts(all, style).flatMap { words(it) }.filter { !it.article }.map { squeeze(it.text) to style } }.toMap()
    }

  /** Whether a reciter has the recordings `styles` ask for: any, where they ask for none. */
  internal fun recites(id: String, styles: Set<String>) = styles.isEmpty() || reciters[listed.getValue(id)].style in styles

  private fun texts(json: JSONObject, key: String) = json.optJSONArray(key)?.let { list -> List(list.length()) { list.getString(it) } } ?: emptyList()
}

private class Found(val surahs: List<Scored<Int>>, val reciters: List<Scored<String>>)

/** The surahs and reciters some of the query's words name. */
private fun find(query: List<Word>, names: Names): Found {
  val surahs = ArrayList<Scored<Int>>()
  val named = ArrayList<Scored<String>>()
  val text = if (query.size == 1) query[0].text else ""
  if (text.isNotEmpty() && text.all { it in '0'..'9' }) {
    val surah = text.toIntOrNull()
    if (surah != null && surah >= 1 && surah <= names.surahCount) surahs += Scored(surah, ALL)
    return Found(surahs, named)
  }
  val forms = forms(query)
  val whole = forms.map { join(it) }.filter { it.isNotEmpty() }.toSet()
  val typed = forms.map { join(it, typed = true) }.filter { it.isNotEmpty() }.toSet()
  if (whole.isEmpty()) return Found(surahs, named)
  names.surahKeys.forEachIndexed { i, keys -> quality(whole, typed, keys).let { if (it > 0) surahs += Scored(i + 1, it) } }
  names.reciterKeys.forEachIndexed { i, keys -> quality(whole, typed, keys).let { if (it > 0) named += Scored(names.reciters[i].id, it) } }
  return Found(surahs, named)
}

/** A query's words apart from its style words and their articles, and the styles those ask for. */
private data class Styled(val words: List<Word>, val styles: Set<String>)

/** A style («مجود», murattal) keeps that style's reciters, so «الحصري مجود» is the mujawwad recording. */
private fun styled(given: List<Word>, names: Names): Styled {
  val styleAt = { i: Int -> names.styleWords[squeeze(given.getOrNull(i)?.text ?: "")] }
  return Styled(given.filterIndexed { i, w -> styleAt(i) == null && !(w.article && styleAt(i + 1) != null) }, given.indices.mapNotNull(styleAt).toSet())
}

/** Best match first. An empty query gives no matches. */
fun search(query: String, names: Names): List<Match> {
  val (all, styles) = styled(words(query, typing = true), names)
  if (all.isEmpty()) return names.reciters.filter { it.style in styles }.map { Match.Reciter(it.id) }
  val listed = names.listed
  val inStyle = { match: Match ->
    when (match) {
      is Match.Surah -> true
      is Match.Pair -> names.recites(match.reciter, styles)
      is Match.Reciter -> names.recites(match.reciter, styles)
    }
  }
  // Equally good matches: surahs in order, each with its reciters in the list's order, then the reciters.
  val place = { m: Match ->
    when (m) {
      is Match.Reciter -> names.surahCount + 1 to listed.getValue(m.reciter)
      is Match.Surah -> m.surah to -1
      is Match.Pair -> m.surah to listed.getValue(m.reciter)
    }
  }
  // Of two names that parts of a query fit as well, the one the longer part fits comes first: "Abdul Rashid" of "Abdul
  // Rashid Ali Sufi" names Sufi, where "Abdul" alone is a word of Abdul Basit's name too.
  val longer = { a: Ranked, b: Ranked -> if (a.match.javaClass == b.match.javaClass) (b.words ?: 0) - (a.words ?: 0) else 0 }
  val best = Comparator<Ranked> { a, b ->
    val (pa, pb) = place(a.match) to place(b.match)
    sequenceOf(b.quality - a.quality, longer(a, b), pa.first - pb.first, pa.second - pb.second).firstOrNull { it != 0 } ?: 0
  }
  val singles = { found: Found, words: Int? ->
    found.surahs.map { Ranked(Match.Surah(it.what), it.quality, words) } + found.reciters.map { Ranked(Match.Reciter(it.what), it.quality, words) }
  }
  val pair = { s: Scored<Int>, r: Scored<String> -> Ranked(Match.Pair(s.what, r.what), s.quality + r.quality) }

  val whole = singles(find(all, names), null).sortedWith(best)
  // The query split in two, either way round, keeping each article with its word. One side must name its surah or
  // reciter in whole words; the other may still be being typed.
  val pairs = ArrayList<Ranked>()
  val parts = ArrayList<Ranked>()
  for (k in 1 until all.size) {
    if (all[k - 1].article || all.subList(k, all.size).all { it.article }) continue
    val first = find(all.subList(0, k), names)
    val last = find(all.subList(k, all.size), names)
    parts += singles(first, k) + singles(last, all.size - k)
    for (s in first.surahs) if (s.quality >= WORDS) pairs += last.reciters.map { pair(s, it) }
    for (r in first.reciters) if (r.quality >= WORDS) pairs += last.surahs.map { pair(it, r) }
  }
  // A query that is a whole name stays first; then the pairs, the rest of what the whole query matches, and what each
  // side matches on its own.
  val ranked = whole.filter { it.quality == ALL } + pairs.sortedWith(best) + whole.filter { it.quality < ALL } + parts.sortedWith(best)
  return ranked.map { it.match }.distinct().filter(inStyle)
}

/**
 * What a request said to the car's assistant or to Siri asks to play, as it passes it on: the surah and the reciter it
 * names, the one in hand (`inHand`) standing in for the one it leaves out. A request with nothing said ("Play Bisawt")
 * plays the one in hand; one whose words name neither asks for nothing (null). modules/bisawt-player/voice.json holds the
 * cases.
 */
fun asked(request: String, names: Names, inHand: Recitation): Recitation? {
  val (surah, reciter) = spoken(request, names)
  if (surah == null && reciter == null && request.isNotBlank()) return null
  return Recitation(surah ?: inHand.surah, reciter ?: inHand.reciter)
}

/** What a spoken request names: a surah, a reciter, both, or neither (null). */
private data class Spoken(val surah: Int? = null, val reciter: String? = null)

/**
 * A request's own words, which name nothing: those naming the app it is made in («على بصوت», «في تطبيق بصوت», "on
 * Bisawt", "in the Bisawt app"), «على» among them wherever it is («سورة الكهف على الهاتف»). They are left out before
 * the request is folded, which would make «على» «علي», a word of several reciters' names, and so can't join a name's
 * words either: "Nuh on" is Nun.
 */
private val ASKING = setOf("على", "في", "تطبيق", "on", "in", "the", "app", "bisawt")

/** «لِ» before an article writes «لل»: «للدوسري», Al-Dosari's, is «الدوسري» to the names. */
private val LI = Regex("^لل(?=\\p{L}{2,}$)")

/**
 * What a request said to the car's assistant or to Siri names, as it passes it on: "Play Surah Al-Kahf by Mishary
 * Alafasy on Bisawt", «شغّل سورة الكهف بصوت مشاري العفاسي», "Alafasy reciting Yaseen". Its words are found as the search
 * finds them, but whole, as speech has no half-said word, and a surah only by its whole name or its number: the words of
 * its other names («أم القرآن», «هل أتى») are everyday words in a request. Words that name nothing are left out. Of the
 * ways to read the request (a surah, a reciter, or one of each on words apart), the one that accounts for most of its
 * words wins; then the one with the longest name in it, so where two names overlap the longer one wins ("Ibrahim
 * Al-Dosari" is the reciter, not Surah Ibrahim by Yasser Al-Dosari); then the one named best; then the first, a surah
 * before a reciter, each where the request says it first, of reciters named alike the first in the catalog. But a word
 * said right after «سورة» or "surah" is the surah's, so a reciter is found in the rest: "Surah Ibrahim by Al-Dosari" is
 * Ibrahim by Al-Dosari. A style word keeps that style's recording, as in the search.
 */
private fun spoken(request: String, names: Names): Spoken {
  val kept = unmarked(request).split(BETWEEN_WORDS).filter { it !in ASKING }.joinToString(" ") { it.replace(LI, "ال") }
  val (all, styles) = styled(words(kept), names)
  class Named(val match: Match, val from: Int, val to: Int, val quality: Int) {
    val size
      get() = to - from + 1
  }
  val surahs = ArrayList<Named>()
  val reciters = ArrayList<Named>()
  // Every run of the words that keeps each article with its word.
  for (i in all.indices) {
    if (i > 0 && all[i - 1].article) continue
    for (j in i until all.size) {
      if (all[j].article) continue
      val found = find(all.subList(i, j + 1), names)
      for (s in found.surahs) if (s.quality == ALL) surahs += Named(Match.Surah(s.what), i, j, s.quality)
      if ((i..j).any { all[it].afterSurah }) continue
      for (r in found.reciters)
        if (r.quality >= WORDS && names.recites(r.what, styles))
          reciters += Named(Match.Reciter(r.what), i, j, r.quality)
    }
  }
  val readings =
    surahs.map { listOf(it) } +
      reciters.map { listOf(it) } +
      surahs.flatMap { s -> reciters.filter { it.to < s.from || it.from > s.to }.map { listOf(s, it) } }
  val best = readings.maxWithOrNull(compareBy<List<Named>>({ it.sumOf { n -> n.size } }, { it.maxOf { n -> n.size } }, { it.sumOf { n -> n.quality } })) ?: return Spoken()
  return Spoken(best.firstNotNullOfOrNull { (it.match as? Match.Surah)?.surah }, best.firstNotNullOfOrNull { (it.match as? Match.Reciter)?.reciter })
}
