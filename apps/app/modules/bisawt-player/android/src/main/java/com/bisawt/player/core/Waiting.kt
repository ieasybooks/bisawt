package com.bisawt.player.core

/**
 * How downloads wait for Wi-Fi, each reciter as he was asked for, when Media3's DownloadManager
 * takes one network requirement for all of them: any network while a reciter asked for now is
 * unfinished, with those asked to wait for Wi-Fi held off it until it's there; an unmetered one
 * when only those are left, so Media3's service stays to start them once it's there, even with
 * the app closed.
 */
data class Waiting(val unmeteredOnly: Boolean, val held: Set<String>)

fun waiting(unfinished: Set<String>, forWifi: Set<String>, onWifi: Boolean): Waiting {
  val waiting = unfinished.filterTo(HashSet()) { it in forWifi }
  return when {
    waiting.size == unfinished.size -> Waiting(unmeteredOnly = true, held = emptySet())
    onWifi -> Waiting(unmeteredOnly = false, held = emptySet())
    else -> Waiting(unmeteredOnly = false, held = waiting)
  }
}
