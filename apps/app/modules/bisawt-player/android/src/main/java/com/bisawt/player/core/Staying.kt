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
 * The surahs of the reciters `ids` as a catalog's JSON gives them, by reciter, each from the entry the player reads
 * for him (entries).
 */
fun surahsOf(json: String, ids: Set<String>, surahs: List<Surah>): Map<String, JSONArray> =
  entries(JSONObject(json).getJSONArray("reciters"), ids, surahs).mapValues { it.value.getJSONArray("surahs") }

/**
 * A catalog's JSON with the surahs each staying reciter has, by reciter, in place of the ones it gives him in the entry
 * the player reads for him (entries). Every other entry stays as it is, for parseCatalog to read or leave out.
 */
fun withStaying(json: String, staying: Map<String, JSONArray>, surahs: List<Surah>): String {
  if (staying.isEmpty()) return json
  val catalog = JSONObject(json)
  for ((id, entry) in entries(catalog.getJSONArray("reciters"), staying.keys, surahs)) entry.put("surahs", staying.getValue(id))
  return catalog.toString()
}

/**
 * The entry the player reads for each of the reciters `ids`, by id: the first that parseCatalog reads as a reciter,
 * checked against `surahs`, never a broken one beside it, or an entry that isn't a reciter at all.
 */
private fun entries(reciters: JSONArray, ids: Set<String>, surahs: List<Surah>): Map<String, JSONObject> {
  val read = HashMap<String, JSONObject>()
  for (i in 0 until reciters.length()) {
    val entry = reciters.optJSONObject(i) ?: continue
    val id = entry.optString("id")
    if (id in ids && id !in read && runCatching { parseCatalog(JSONObject().put("reciters", JSONArray().put(entry)).toString(), surahs) }.isSuccess)
      read[id] = entry
  }
  return read
}
