package com.bisawt.player.core

import org.json.JSONObject

/**
 * The words the player shows itself, in Arabic and English: modules/bisawt-player/words.json, given as its JSON, which
 * the screens share (apps/app/src/i18n.ts). How each is filled in is in its "about".
 */
class Words(json: String) {
  private val tables = JSONObject(json).let { mapOf(false to it.getJSONObject("ar"), true to it.getJSONObject("en")) }

  /** The word `key` in a language, filled in from `values` as the app's t() fills it. */
  fun say(key: String, english: Boolean, vararg values: Pair<String, Any>): String {
    val given = values.toMap()
    return SLOT.replace(tables.getValue(english).getString(key)) { slot ->
      val (name, case) = slot.destructured
      when (val value = given[name]) {
        is Int -> digits(value, english)
        is String -> if (case.isEmpty()) value else inCase(value, case)
        else -> ""
      }
    }
  }

  private companion object {
    /** {name}, or {name:case}. */
    val SLOT = Regex("""\{(\w+)(?::(acc|gen))?\}""")
  }
}

/**
 * A name in the case the word before it puts it in: accusative after a verb, genitive after a preposition or a noun it
 * completes. Unvowelled, only a name that starts with «أبو», one of the five nouns, shows it: «نزّل أبا بكر الشاطري»,
 * «بصوت أبي بكر الشاطري». The name alone, in a row or as the artist, stays «أبو بكر الشاطري».
 */
private fun inCase(name: String, governed: String) =
  if (name.startsWith("أبو ")) (if (governed == "acc") "أبا " else "أبي ") + name.removePrefix("أبو ") else name

/** A number as the app writes it: in Arabic-Indic digits in Arabic. */
fun digits(n: Int, english: Boolean) = if (english) n.toString() else n.toString().map { '٠' + (it - '0') }.joinToString("")
