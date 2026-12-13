package com.bisawt.player.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * A downloaded reciter stays downloaded through a refreshed catalog that gives him new files: the phone goes on
 * playing the surahs it has, each with the timing of its own file, until his new ones are on it too. Of the
 * `downloaded` reciters, these stay: those whose fetched surahs aren't all on the phone while the surahs the phone
 * plays (`played`) are.
 */
fun staying(downloaded: Set<String>, played: Catalog, fetched: Catalog, onPhone: (SurahAudio) -> Boolean): Set<String> =
  downloaded.filterTo(HashSet()) { id ->
    val now = fetched.reciters.find { it.id == id }
    val had = played.reciters.find { it.id == id }
    now != null && had != null && !now.surahs.all(onPhone) && had.surahs.all(onPhone)
  }

/**
 * Whether `file`, which `reciter`'s download couldn't fetch, is one of the new files a refreshed catalog gave him while
 * he stays on the surahs he has (`played`): he keeps those, and the new one is fetched later, rather than his download
 * stopping.
 */
fun newWhileStaying(played: Catalog, reciter: String, file: String): Boolean =
  played.reciters.find { it.id == reciter }?.surahs?.none { it.file == file } == true

/**
 * The surahs of the reciters `ids` as a catalog's JSON gives them, by reciter. A catalog may hold entries that aren't
 * reciters, which parseCatalog leaves out, and so does this.
 */
fun surahsOf(json: String, ids: Set<String>): Map<String, JSONArray> {
  val reciters = JSONObject(json).getJSONArray("reciters")
  return (0 until reciters.length())
    .mapNotNull(reciters::optJSONObject)
    .filter { it.optString("id") in ids && it.optJSONArray("surahs") != null }
    .associate { it.optString("id") to it.getJSONArray("surahs") }
}

/**
 * A catalog's JSON with the surahs each staying reciter has, by reciter, in place of the ones it gives him. An entry that
 * isn't a reciter stays as it is, for parseCatalog to leave out.
 */
fun withStaying(json: String, staying: Map<String, JSONArray>): String {
  if (staying.isEmpty()) return json
  val catalog = JSONObject(json)
  val reciters = catalog.getJSONArray("reciters")
  for (i in 0 until reciters.length()) {
    val reciter = reciters.optJSONObject(i) ?: continue
    staying[reciter.optString("id")]?.let { reciter.put("surahs", it) }
  }
  return catalog.toString()
}
