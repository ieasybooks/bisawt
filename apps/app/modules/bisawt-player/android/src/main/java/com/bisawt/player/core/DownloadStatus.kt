package com.bisawt.player.core

import org.json.JSONObject

/**
 * A surah's download as the screens hear of it: whether it came down whole, whether its bytes were checked against the
 * catalog's checksum, whether it's being removed, and its bytes so far.
 */
data class SurahDownload(val whole: Boolean, val checked: Boolean, val removing: Boolean, val bytes: Long)

/**
 * A reciter's download as the screens' Download type has it, in JSON, from each of his surahs' (null for one with
 * none); null for none. He is kept once every surah came down whole and checked: Media3 says a surah came down before
 * Downloads.check has read it, and one that came down as other bytes is fetched again.
 */
fun downloadStatus(surahs: List<SurahDownload?>, waitingForWifi: Boolean): JSONObject? {
  val started = surahs.filterNotNull()
  // A reciter being removed has none from the first surah removed.
  if (started.isEmpty() || started.any { it.removing }) return null
  return when {
    surahs.all { it != null && it.whole && it.checked } -> JSONObject().put("kind", "kept")
    waitingForWifi -> JSONObject().put("kind", "waiting")
    else -> JSONObject().put("kind", "downloading").put("bytes", started.sumOf { it.bytes })
  }
}
