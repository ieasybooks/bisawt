package com.bisawt.player

import android.content.Context
import com.bisawt.player.core.Words

/**
 * The interface's language, as the listener chose it in the app: Arabic until they choose English. Kept on the phone
 * for the screens, the notification and Android Auto, which show the player's own words (core/Words.kt) in it.
 */
internal class Language(context: Context, private val changed: () -> Unit) {
  private val saved = settings(context)

  /** The module bundles them (android/build.gradle). */
  val words = Words(context.assets.open("words.json").use { it.readBytes().decodeToString() })

  @Volatile
  var code: String = if (saved.getString(LANG, null) == "en") "en" else "ar"
    private set

  val english
    get() = code == "en"

  @Synchronized
  fun set(lang: String) {
    require(lang == "ar" || lang == "en") { "the app speaks Arabic or English, not $lang" }
    if (lang == code) return
    code = lang
    saved.edit().putString(LANG, lang).apply()
    changed()
  }

  private companion object {
    const val LANG = "lang"
  }
}
