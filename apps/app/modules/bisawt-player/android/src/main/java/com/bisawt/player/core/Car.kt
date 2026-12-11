// What the car shows, the same in Android Auto and CarPlay (ios/Core/Car.swift): three
// tabs, Recent, the surahs and the reciters, both in groups, as lists of rows made from
// what the player keeps. Both cars run modules/bisawt-player/car.json, so the platform's
// code only turns rows into media items or templates.
package com.bisawt.player.core

/** What the car's lists are made from, as the player has it. */
class Shelf(
  val english: Boolean,
  /** The reciter and the surah in hand, the places and Recent. */
  val state: State,
  /** In the order they were chosen. */
  val favourites: List<String>,
  /** The catalog's, in its order. */
  val reciters: List<Reciter>,
  val surahs: List<Surah>,
  /** Whether a reciter's surah can play now, as the rules ask. */
  val playable: (reciter: String, surah: Int) -> Boolean,
  /** Names in the order the phone's reciter picker gives them: the platform's collation in the app's language. */
  val byName: Comparator<String>,
)

/** A row of a list: one that plays a surah in a reciter's voice, or opens the list of its `id`. */
data class CarRow(
  val id: String,
  val title: String,
  val detail: String?,
  val enabled: Boolean,
  /** The one in hand. */
  val current: Boolean,
  val plays: Recitation?,
)

data class CarSection(val title: String?, val rows: List<CarRow>)

object CarLists {
  /** Whose rows are the tabs. */
  const val ROOT = "root"
  const val RECENT = "recent"
  const val SURAHS = "surahs"
  const val RECITERS = "reciters"
  /** A group of surahs is named by its first: some cars list only 12 rows while driving. */
  const val GROUP = "surahs:"
  /** A group of reciters by its place among them, from 1, as which reciters it holds depends on the language. */
  const val RECITER_GROUP = "reciters:"
  const val GROUP_SIZE = 10
}

/** The list the car browses by `id`, in sections, or null where `id` names none. */
fun carList(id: String, shelf: Shelf): List<CarSection>? {
  val words = if (shelf.english) ENGLISH else ARABIC
  val state = shelf.state
  val byId = shelf.reciters.associateBy { it.id }
  fun number(n: Int) = digits(n, shelf.english)
  fun name(surah: Int) = shelf.surahs[surah - 1].let { if (shelf.english) it.en else it.ar }
  fun nameOf(reciter: Reciter) = if (shelf.english) reciter.name.en else reciter.name.ar
  // A line starts with a capital, as the app's do; its parts are the app's own strings.
  fun line(vararg parts: String?) =
    parts.filterNotNull().joinToString(" · ").ifEmpty { null }?.replaceFirstChar { if (shelf.english) it.uppercaseChar() else it }
  // The surah in hand's place is the ayah being recited, which Now Playing shows; in a row it would change the list
  // with every ayah while the car is driven.
  fun place(surah: Int) = state.places[surah]?.takeIf { surah != state.surah }?.let { words.fromAyah.replace("{n}", number(it)) }
  /** A surah in a voice; one that can't play now says so in place of its last part, as the phone dims it. */
  fun recitation(recitation: Recitation, title: String, current: Boolean, vararg parts: String?): CarRow {
    val playable = shelf.playable(recitation.reciter, recitation.surah)
    val detail = if (playable) line(*parts) else line(*parts.dropLast(1).toTypedArray(), words.needsNet)
    return CarRow("${recitation.reciter}/${recitation.surah}", title, detail, playable, current, recitation)
  }
  fun list(vararg sections: Pair<String?, List<CarRow>>) = sections.filter { it.second.isNotEmpty() }.map { CarSection(it.first, it.second) }

  return when {
    id == CarLists.ROOT ->
      list(null to listOf(CarLists.RECENT to words.recent, CarLists.SURAHS to words.surahs, CarLists.RECITERS to words.reciters).map { (tab, title) -> opens(tab, title) })
    id == CarLists.RECENT ->
      list(
        null to
          state.recent.mapNotNull { played ->
            val reciter = byId[played.reciter] ?: return@mapNotNull null
            val current = played.surah == state.surah && played.reciter == state.reciter
            recitation(played, name(played.surah), current, words.byReciter.replace("{reciter}", genitive(nameOf(reciter))), place(played.surah))
          }
      )
    id == CarLists.SURAHS ->
      list(
        null to
          (1..SURAH_COUNT step CarLists.GROUP_SIZE).map { first ->
            val last = minOf(first + CarLists.GROUP_SIZE - 1, SURAH_COUNT)
            opens(CarLists.GROUP + first, "${name(first)} – ${name(last)}", "${number(first)}–${number(last)}")
          }
      )
    id.startsWith(CarLists.GROUP) -> {
      val first = id.removePrefix(CarLists.GROUP).toIntOrNull()?.takeIf { it in 1..SURAH_COUNT && (it - 1) % CarLists.GROUP_SIZE == 0 } ?: return null
      list(
        null to
          (first..minOf(first + CarLists.GROUP_SIZE - 1, SURAH_COUNT)).map { surah ->
            recitation(Recitation(surah, state.reciter), name(surah), surah == state.surah, place(surah))
          }
      )
    }
    id == CarLists.RECITERS || id.startsWith(CarLists.RECITER_GROUP) -> {
      // Each carries the surah in hand on in his voice, from its place, as the phone's picker does.
      val sorted = shelf.reciters.sortedWith(compareBy(shelf.byName, ::nameOf))
      val row = { reciter: Reciter ->
        val style = if (reciter.style == "mujawwad") words.mujawwad else words.murattal
        recitation(Recitation(state.surah, reciter.id), nameOf(reciter), reciter.id == state.reciter, style)
      }
      val groups = reciterGroups(sorted.map(::nameOf))
      if (id == CarLists.RECITERS) {
        // Every reciter has his group, favourites too, as the picker lists them again under all the reciters.
        val rows = groups.mapIndexed { i, group -> opens(CarLists.RECITER_GROUP + (i + 1), group.title) }
        val favoured = sorted.filter { it.id in shelf.favourites }
        if (favoured.isEmpty()) list(null to rows) else list(words.favourites to favoured.map(row), words.allReciters to rows)
      } else {
        val group = id.removePrefix(CarLists.RECITER_GROUP).toIntOrNull()?.let { groups.getOrNull(it - 1) } ?: return null
        list(null to sorted.subList(group.first, group.last + 1).map(row))
      }
    }
    else -> null
  }
}

/** A group of the reciters: where it starts and ends among them, and its name. */
private class ReciterGroup(val first: Int, val last: Int, val title: String)

/** What a grouping costs: more groups first, then groups of under five, then longer names, then uneven sizes. */
private data class Grouping(val groups: Int, val short: Int, val words: Int, val squares: Int) : Comparable<Grouping> {
  override fun compareTo(other: Grouping) = compareValuesBy(this, other, Grouping::groups, Grouping::short, Grouping::words, Grouping::squares)
}

/**
 * The reciters' names, in the order the car lists them, in groups of up to ten, as few as can be: some cars list only
 * 12 rows while driving. A group is named by the first letters of its first and last reciters («أ – ب», "S – Z"), or,
 * where one letter has more than ten, by as many of their words as tell them from their neighbours in the next group
 * («ص – عبد الرحمن», "A – Abdullah"). Of the fewest groups, it takes those with none under five, then the shortest
 * names, then the most even sizes.
 */
private fun reciterGroups(names: List<String>): List<ReciterGroup> {
  val count = names.size
  // How much of each name tells it from the one before: 0 for its first letter, n for its first n words.
  val apart = List(count) { i -> if (i == 0) 0 else apart(names[i - 1], names[i]) }
  // The best grouping of the first i names, and where its last group starts.
  val best = arrayOfNulls<Pair<Grouping, Int>>(count + 1)
  best[0] = Grouping(0, 0, 0, 0) to 0
  for (end in 1..count) {
    for (start in maxOf(0, end - CarLists.GROUP_SIZE) until end) {
      val (before, _) = best[start] ?: continue
      val size = end - start
      val cost =
        Grouping(before.groups + 1, before.short + maxOf(0, SMALL_GROUP - size), before.words + apart[start], before.squares + size * size)
      if (best[end].let { it == null || cost < it.first }) best[end] = cost to start
    }
  }
  val groups = mutableListOf<ReciterGroup>()
  var end = count
  while (end > 0) {
    val start = best[end]!!.second
    val from = mark(names[start], apart[start])
    val to = mark(names[end - 1], if (end == count) 0 else apart[end])
    groups.add(0, ReciterGroup(start, end - 1, if (from == to) from else "$from – $to"))
    end = start
  }
  return groups
}

/** A group of fewer is one a reciter is hard to look for in. */
private const val SMALL_GROUP = 5

/** How much of `name` tells it from `before`: 0 when its first letter does, n when its first n words do. */
private fun apart(before: String, name: String): Int {
  if (letter(before) != letter(name)) return 0
  val a = before.split(' ')
  val b = name.split(' ')
  // A reciter's two recordings share a name no word tells apart: parting them costs more than any name that one does.
  return (0 until maxOf(a.size, b.size)).firstOrNull { a.getOrNull(it) != b.getOrNull(it) }?.plus(1) ?: (b.size + 1)
}

/** A name's first letter, as the order has it: Arabic's alif in any of its forms is one letter, shown «أ». */
private fun letter(name: String) = name.first().let { if (it in "اأإآٱ") "أ" else it.uppercase() }

/** The part of `name` a group's title shows: its first letter for 0, or its first `words` words. */
private fun mark(name: String, words: Int) = if (words == 0) letter(name) else name.split(' ').take(words).joinToString(" ")

/**
 * The title the lock screen, the notification and the car show: the surah's name and the ayah being recited, as
 * CarPlay shows no ayah's text («الكهف، الآية ١٠», "Al-Kahf, ayah 10"), or the name alone before ayah 1.
 */
fun nowPlayingTitle(surah: Surah, ayah: Int?, english: Boolean): String {
  val name = if (english) surah.en else surah.ar
  if (ayah == null || ayah < 1) return name
  return (if (english) ENGLISH else ARABIC).ayahOfSurah.replace("{surah}", name).replace("{n}", digits(ayah, english))
}

/**
 * A reciter's name after «بصوت», in the genitive: a name that starts with «أبو», one of the five nouns, is «أبي» there
 * («بصوت أبي بكر الشاطري»), as the app writes it (apps/app/src/i18n.ts). The name alone stays «أبو بكر الشاطري».
 */
private fun genitive(name: String) = if (name.startsWith("أبو ")) "أبي " + name.removePrefix("أبو ") else name

/** A number as the app writes it: in Arabic-Indic digits in Arabic. */
fun digits(n: Int, english: Boolean) = if (english) n.toString() else n.toString().map { '٠' + (it - '0') }.joinToString("")

private fun opens(id: String, title: String, detail: String? = null) = CarRow(id, title, detail, enabled = true, current = false, plays = null)

/** The car's words, from the app's own (apps/app/src/i18n.ts) where it has them. */
private class Words(
  val recent: String,
  val surahs: String,
  val reciters: String,
  val favourites: String,
  val allReciters: String,
  val byReciter: String,
  val fromAyah: String,
  val needsNet: String,
  val murattal: String,
  val mujawwad: String,
  val ayahOfSurah: String,
)

private val ARABIC =
  Words(
    recent = "ما سمعته حديثًا",
    surahs = "السور",
    reciters = "القرّاء",
    favourites = "المفضّلة",
    allReciters = "كل القرّاء",
    byReciter = "بصوت {reciter}",
    fromAyah = "من الآية {n}",
    needsNet = "تحتاج إلى اتصال",
    murattal = "مرتّل",
    mujawwad = "مجوّد",
    ayahOfSurah = "{surah}، الآية {n}",
  )

private val ENGLISH =
  Words(
    recent = "Recent",
    surahs = "Surahs",
    reciters = "Reciters",
    favourites = "Favourites",
    allReciters = "All reciters",
    byReciter = "{reciter}",
    fromAyah = "from ayah {n}",
    needsNet = "needs a connection",
    murattal = "Murattal",
    mujawwad = "Mujawwad",
    ayahOfSurah = "{surah}, ayah {n}",
  )
