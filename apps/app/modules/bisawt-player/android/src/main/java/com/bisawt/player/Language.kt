package com.bisawt.player

import android.content.Context

/**
 * The interface's language, as the listener chose it in the app: Arabic until they choose English. Kept on the phone
 * for the screens, the notification and Android Auto.
 */
internal class Language(context: Context, private val changed: () -> Unit) {
  private val saved = settings(context)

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
