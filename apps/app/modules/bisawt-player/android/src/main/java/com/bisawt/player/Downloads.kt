@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadManager
import androidx.media3.exoplayer.offline.DownloadRequest
import androidx.media3.exoplayer.offline.DownloadService
import androidx.media3.exoplayer.scheduler.Requirements
import com.bisawt.player.core.Reciter
import java.util.concurrent.Executors
import org.json.JSONObject

/**
 * Whole reciters fetched ahead of time and kept, outside the 2 GB of surahs played, until
 * they're removed. Each surah is a download keyed by its file. A lost connection only pauses
 * a download; one the server can't give stops, and the surahs that arrived move to the 2 GB
 * of surahs played. Lives on the main thread.
 */
internal class Downloads(
  private val context: Context,
  private val storage: Storage,
  private val catalog: CatalogStore,
  private val changed: (String) -> Unit,
) {
  private val saved = context.getSharedPreferences("bisawt-player", Context.MODE_PRIVATE)
  private val main = Handler(Looper.getMainLooper())
  // DownloadManager doesn't tell of progress, so the bytes are read again each second.
  private val poll = Runnable { refresh() }
  /** Checks the surahs that arrive, and moves those of a stopped download. */
  private val files = Executors.newSingleThreadExecutor()
  /** Surahs that came down as other bytes than the catalog's, by file. */
  private val mismatches = HashMap<String, Int>()
  /** Reciters whose download stopped, while their surahs move. */
  private val stopping = HashSet<String>()

  val manager =
    DownloadManager(context, storage.database, storage.downloaded, storage.downloading, Runnable::run).apply {
      // Media3 starts it paused for its service to resume, which Android may refuse to start from the background.
      resumeDownloads()
      requirements = requirements(saved.getBoolean(WIFI, false))
      addListener(
        object : DownloadManager.Listener {
          override fun onInitialized(downloadManager: DownloadManager) {
            // Downloads left unfinished go on when the player starts again.
            if (currentDownloads.isNotEmpty()) carryOn()
            retry()
            refresh()
          }

          override fun onDownloadChanged(downloadManager: DownloadManager, download: Download, finalException: Exception?) {
            when (download.state) {
              // Media3 has tried it a few times by now. An HTTP error is the server's answer; anything else is the
              // connection, which can drop before Android says so, and the surah waits for it to come back.
              Download.STATE_FAILED -> if (finalException is HttpDataSource.InvalidResponseCodeException) stop(download)
              Download.STATE_COMPLETED -> check(download)
            }
            refresh()
          }

          override fun onDownloadRemoved(downloadManager: DownloadManager, download: Download) = refresh()

          override fun onRequirementsStateChanged(downloadManager: DownloadManager, requirements: Requirements, notMetRequirements: Int) =
            refresh()
        }
      )
    }

  /**
   * On mobile data the screens ask first: "wifi" waits for an unmetered network. DownloadManager
   * has one set of requirements, so the last choice holds for every unfinished download.
   */
  fun start(reciter: Reciter, wifi: Boolean) {
    stopping -= reciter.id
    mismatches.clear()
    saved.edit().putBoolean(WIFI, wifi).apply()
    manager.requirements = requirements(wifi)
    add(reciter)
    // The service downloads on with the app closed, and shows the progress. Media3 brings it to the foreground,
    // where Android lets it stay, only once something downloads, not for downloads waiting for Wi-Fi.
    DownloadService.startForeground(context, DownloadsService::class.java)
  }

  fun remove(reciter: Reciter) = reciter.surahs.forEach { manager.removeDownload(it.file) }

  fun connectionChanged(kind: String) {
    if (kind != "offline") retry()
  }

  /** A refreshed catalog may replace a downloaded reciter's files, or take him out: the files it dropped go, and his new ones download. */
  fun catalogChanged() {
    val files = catalog.catalog.reciters.flatMap { reciter -> reciter.surahs.map { it.file } }.toSet()
    val asked = HashSet<String>()
    manager.downloadIndex.getDownloads().use {
      while (it.moveToNext()) {
        val download = it.download
        if (download.state == Download.STATE_REMOVING) continue
        asked += download.request.data.decodeToString()
        if (download.request.id !in files) manager.removeDownload(download.request.id)
      }
    }
    if (catalog.catalog.reciters.filter { it.id in asked && it.id !in stopping }.map(::add).any { it }) carryOn()
    refresh()
  }

  /** Adds each surah not yet downloaded, named by its file and carrying its reciter for catalogChanged; says whether there was any. */
  private fun add(reciter: Reciter): Boolean {
    val missing = reciter.surahs.filter { manager.downloadIndex.getDownload(it.file)?.state != Download.STATE_COMPLETED }
    for (audio in missing) {
      val uri = Uri.parse("${catalog.base}/${audio.file}")
      manager.addDownload(DownloadRequest.Builder(audio.file, uri).setCustomCacheKey(audio.file).setData(reciter.id.encodeToByteArray()).build())
    }
    return missing.isNotEmpty()
  }

  // The service keeps the downloads going with the app closed; in the background Android may refuse to start it.
  private fun carryOn() = runCatching { DownloadService.start(context, DownloadsService::class.java) }

  /** Surahs a lost connection failed go on once it's back, or when the player starts again. */
  private fun retry() {
    val failed = ArrayList<DownloadRequest>()
    manager.downloadIndex.getDownloads(Download.STATE_FAILED).use { while (it.moveToNext()) failed += it.download.request }
    failed.forEach { manager.addDownload(it) }
    if (failed.isNotEmpty()) carryOn()
  }

  /** A surah may come down as other bytes than the catalog's: it's fetched again, and the third time its reciter's download stops. */
  private fun check(download: Download) {
    val audio = surah(download) ?: return
    files.execute {
      val good = runCatching { storage.downloadedSha256(audio) == audio.sha256 }.getOrDefault(false)
      if (!good)
        main.post {
          val times = (mismatches[audio.file] ?: 0) + 1
          mismatches[audio.file] = times
          if (times >= 3) return@post stop(download)
          // What streamed of it may be the same bytes, which the download would copy again.
          storage.forgetStreamed(audio)
          manager.removeDownload(audio.file)
          // Added while it's being removed, it downloads again once it is.
          manager.addDownload(download.request)
        }
    }
  }

  /** Stops the download of a reciter with a surah the server can't give. The surahs that arrived move to the 2 GB of surahs played. */
  private fun stop(failed: Download) {
    val reciter = failed.request.data.decodeToString()
    if (!stopping.add(reciter)) return
    val arrived = ArrayList<Download>()
    manager.downloadIndex.getDownloads().use {
      while (it.moveToNext()) {
        val download = it.download
        if (download.request.data.decodeToString() != reciter) continue
        if (download.state == Download.STATE_COMPLETED && download.request.id != failed.request.id) arrived += download
        else manager.removeDownload(download.request.id)
      }
    }
    files.execute {
      for (download in arrived) surah(download)?.let { audio -> runCatching { storage.keepDownloaded(audio) } }
      main.post {
        // Unless it was asked for again meanwhile.
        if (stopping.remove(reciter)) arrived.forEach { manager.removeDownload(it.request.id) }
      }
    }
    refresh()
  }

  private fun surah(download: Download) = catalog.reciter(download.request.data.decodeToString())?.surahs?.find { it.file == download.request.id }

  /** Says every reciter with a download, as the screens' Download type has it, in JSON. */
  private fun refresh() {
    val downloads = HashMap<String, Download>()
    manager.downloadIndex.getDownloads().use { while (it.moveToNext()) downloads[it.download.request.id] = it.download }
    manager.currentDownloads.forEach { downloads[it.request.id] = it }
    val waitingForWifi = manager.notMetRequirements and Requirements.NETWORK_UNMETERED != 0
    val json = JSONObject()
    for (reciter in catalog.catalog.reciters) {
      if (reciter.id in stopping) continue
      val surahs = reciter.surahs.mapNotNull { downloads[it.file] }
      // A reciter being removed has none from the first surah removed.
      if (surahs.isEmpty() || surahs.any { it.state == Download.STATE_REMOVING }) continue
      val download =
        when {
          surahs.size == reciter.surahs.size && surahs.all { it.state == Download.STATE_COMPLETED } -> JSONObject().put("kind", "kept")
          waitingForWifi -> JSONObject().put("kind", "waiting")
          else -> JSONObject().put("kind", "downloading").put("bytes", surahs.sumOf { it.bytesDownloaded })
        }
      json.put(reciter.id, download)
    }
    changed(json.toString())
    main.removeCallbacks(poll)
    if (downloads.values.any { it.state == Download.STATE_DOWNLOADING }) main.postDelayed(poll, 1000)
  }

  private fun requirements(wifi: Boolean) = Requirements(if (wifi) Requirements.NETWORK_UNMETERED else Requirements.NETWORK)

  private companion object {
    const val WIFI = "downloadOnWifi"
  }
}
