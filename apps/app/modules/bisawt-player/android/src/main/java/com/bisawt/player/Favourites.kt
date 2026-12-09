package com.bisawt.player

import android.content.Context
import org.json.JSONArray

/** The favourite reciters, in the order they were chosen, kept on the phone where Android Auto can list them too. */
internal class Favourites(context: Context, private val changed: () -> Unit) {
  private val saved = context.getSharedPreferences("bisawt-player", Context.MODE_PRIVATE)

  @Volatile
  var list: List<String> = saved.getString(FAVOURITES, null)?.let { JSONArray(it) }?.let { json -> List(json.length()) { json.getString(it) } } ?: emptyList()
    private set

  @Synchronized
  fun toggle(reciter: String) {
    list = if (reciter in list) list - reciter else list + reciter
    saved.edit().putString(FAVOURITES, JSONArray(list).toString()).apply()
    changed()
  }

  private companion object {
    const val FAVOURITES = "favourites"
  }
}
