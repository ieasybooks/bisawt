@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadManager
import androidx.media3.exoplayer.offline.DownloadRequest
import androidx.media3.exoplayer.offline.DownloadService
import androidx.media3.exoplayer.scheduler.Requirements
import com.bisawt.player.core.Reciter
import org.json.JSONObject

/**
 * Whole reciters fetched ahead of time and kept, outside the 2 GB of surahs played, until
 * they're removed. Each surah is a download keyed by its file. Lives on the main thread.
 */
internal class Downloads(private val context: Context, storage: Storage, private val catalog: CatalogStore, private val changed: (String) -> Unit) {
  private val saved = context.getSharedPreferences("bisawt-player", Context.MODE_PRIVATE)
  private val main = Handler(Looper.getMainLooper())
  // DownloadManager doesn't tell of progress, so the bytes are read again each second.
  private val poll = Runnable { refresh() }

  val manager =
    DownloadManager(context, storage.database, storage.downloaded, storage.downloading, Runnable::run).apply {
      requirements = requirements(saved.getBoolean(WIFI, false))
      addListener(
        object : DownloadManager.Listener {
          override fun onInitialized(downloadManager: DownloadManager) {
            // Downloads left unfinished go on when the player starts again.
            if (currentDownloads.isNotEmpty()) runCatching { DownloadService.start(context, DownloadsService::class.java) }
            refresh()
          }

          override fun onDownloadChanged(downloadManager: DownloadManager, download: Download, finalException: Exception?) = refresh()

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
    saved.edit().putBoolean(WIFI, wifi).apply()
    manager.requirements = requirements(wifi)
    for (audio in reciter.surahs) {
      if (manager.downloadIndex.getDownload(audio.file)?.state == Download.STATE_COMPLETED) continue
      val uri = Uri.parse("${BuildConfig.AUDIO_BASE}/${audio.file}")
      manager.addDownload(DownloadRequest.Builder(audio.file, uri).setCustomCacheKey(audio.file).build())
    }
    // The service downloads on with the app closed, and shows the progress.
    DownloadService.start(context, DownloadsService::class.java)
  }

  fun remove(reciter: Reciter) = reciter.surahs.forEach { manager.removeDownload(it.file) }

  /** Says every reciter with a download, as the screens' Download type has it, in JSON. */
  private fun refresh() {
    val downloads = HashMap<String, Download>()
    manager.downloadIndex.getDownloads().use { while (it.moveToNext()) downloads[it.download.request.id] = it.download }
    manager.currentDownloads.forEach { downloads[it.request.id] = it }
    val waitingForWifi = manager.notMetRequirements and Requirements.NETWORK_UNMETERED != 0
    val json = JSONObject()
    for (reciter in catalog.catalog.reciters) {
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
