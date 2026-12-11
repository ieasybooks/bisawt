// What the car shows, the same in Android Auto and CarPlay (ios/Core/Car.swift): three
// tabs, Recent, the surahs in groups and the reciters, as lists of rows made from what
// the player keeps. Both cars run modules/bisawt-player/car.json, so the platform's code
// only turns rows into media items or templates.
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
            recitation(played, name(played.surah), current, words.byReciter.replace("{reciter}", nameOf(reciter)), place(played.surah))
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
    id == CarLists.RECITERS -> {
      // Each carries the surah in hand on in his voice, from its place, as the phone's picker does.
      val sorted = shelf.reciters.sortedWith(compareBy(shelf.byName, ::nameOf))
      val row = { reciter: Reciter ->
        val style = if (reciter.style == "mujawwad") words.mujawwad else words.murattal
        recitation(Recitation(state.surah, reciter.id), nameOf(reciter), reciter.id == state.reciter, style)
      }
      val (favoured, others) = sorted.partition { it.id in shelf.favourites }
      if (favoured.isEmpty()) list(null to others.map(row)) else list(words.favourites to favoured.map(row), words.otherReciters to others.map(row))
    }
    else -> null
  }
}

/**
 * The title the lock screen, the notification and the car show: the surah's name and the ayah being recited, as
 * CarPlay shows no ayah's text («الكهف، الآية ١٠», "Al-Kahf, ayah 10"), or the name alone before ayah 1.
 */
fun nowPlayingTitle(surah: Surah, ayah: Int?, english: Boolean): String {
  val name = if (english) surah.en else surah.ar
  if (ayah == null || ayah < 1) return name
  return (if (english) ENGLISH else ARABIC).ayahOfSurah.replace("{surah}", name).replace("{n}", digits(ayah, english))
}

/** A number as the app writes it: in Arabic-Indic digits in Arabic. */
fun digits(n: Int, english: Boolean) = if (english) n.toString() else n.toString().map { '٠' + (it - '0') }.joinToString("")

private fun opens(id: String, title: String, detail: String? = null) = CarRow(id, title, detail, enabled = true, current = false, plays = null)

/** The car's words, from the app's own (apps/app/src/i18n.ts) where it has them. */
private class Words(
  val recent: String,
  val surahs: String,
  val reciters: String,
  val favourites: String,
  val otherReciters: String,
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
    otherReciters = "بقية القرّاء",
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
    otherReciters = "Other reciters",
    byReciter = "{reciter}",
    fromAyah = "from ayah {n}",
    needsNet = "needs a connection",
    murattal = "Murattal",
    mujawwad = "Mujawwad",
    ayahOfSurah = "{surah}, ayah {n}",
  )
