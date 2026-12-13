package com.bisawt.player.core

/**
 * A line of the car's lists as Android Auto shows it when the phone's language runs the other way: on a phone set to
 * English, Android Auto sets some lines by their own direction and others by the phone's, so an Arabic row's detail sat
 * on the right under a title on the left. Isolated (U+2067 or U+2066 … U+2069) in its own direction, a line still reads
 * as before, and sits where the phone's own lines do. Arabic-Indic digits run right to left with the Arabic around them.
 */
fun isolated(text: String, phoneRtl: Boolean): String {
  val rtl = text.any { it in '؀'..'ۿ' }
  return if (rtl == phoneRtl) text else (if (rtl) "⁧" else "⁦") + text + "⁩"
}
