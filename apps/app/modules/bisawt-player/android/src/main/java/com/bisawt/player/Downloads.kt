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
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.SurahDownload
import com.bisawt.player.core.downloadStatus
import com.bisawt.player.core.newWhileStaying
import com.bisawt.player.core.waiting
import java.util.concurrent.Executors
import org.json.JSONObject

/**
 * Whole reciters fetched ahead of time and kept, outside the 2 GB of surahs played, until
 * they're removed. Each surah is a download keyed by its file. On mobile data the screens ask
 * first, and a reciter asked to wait for Wi-Fi does. A lost connection only pauses a download;
 * one the server can't give stops, and the surahs that arrived move to the 2 GB of surahs
 * played. A downloaded reciter a refreshed catalog gives new files keeps the ones he has
 * until the new ones are in and checked (CatalogStore.take); a new one the server can't give
 * is asked for again when the player next starts. Lives on the main thread, but for `asked`
 * and `has`, which the catalog's own thread asks too (CatalogStore.take): they read Media3's
 * index of downloads, which any thread may.
 */
internal class Downloads(
  private val context: Context,
  private val storage: Storage,
  private val catalog: CatalogStore,
  private val connection: Connection,
  private val changed: (String) -> Unit,
  /** A surah came in and was checked, or a reciter's download went. */
  private val settled: () -> Unit,
) {
  private val saved = settings(context)
  private val main = Handler(Looper.getMainLooper())
  // DownloadManager doesn't tell of progress, so the bytes are read again each second.
  private val poll = Runnable { refresh() }
  /** Checks the surahs that arrive, and moves those of a stopped download. */
  private val files = Executors.newSingleThreadExecutor()
  /** Surahs that came down as other bytes than the catalog's, by file. */
  private val mismatches = HashMap<String, Int>()
  /** New surahs of reciters staying on the ones they have that the server couldn't give, by file, until a download next starts or the player does. */
  private val later = HashSet<String>()

  val manager =
    DownloadManager(context, storage.database, storage.downloaded, storage.downloading, Runnable::run).apply {
      // The downloads from before go on once they're resumed, here or by the service, on Media3's own thread, before
      // onInitialized arranges them, and one waiting for Wi-Fi may have only the requirement, which starts as any
      // network, to hold it off mobile data: until they're arranged, all of them wait for Wi-Fi while any reciter does.
      // Media3 takes the requirement and the resume in the order they're asked.
      if (forWifi().isNotEmpty()) requirements = Requirements(Requirements.NETWORK_UNMETERED)
      // Media3 starts it paused for its service to resume, which Android may refuse to start from the background.
      resumeDownloads()
      addListener(
        object : DownloadManager.Listener {
          override fun onInitialized(downloadManager: DownloadManager) {
            // A stop the player's end cut short ends now, rather than the reciter's surahs being asked for again.
            stopping().forEach { moveOut(it) }
            // Downloads left unfinished go on when the player starts again, and the surahs a downloaded reciter lacks
            // are asked for again, as a staying reciter's new ones the server couldn't give the last time.
            if (addMissing() || currentDownloads.isNotEmpty()) carryOn()
            checkUnchecked()
            retry()
            arrange()
            refresh()
            // A reciter staying on the surahs he had may have had the new ones come in before the player last stopped.
            settled()
          }

          override fun onDownloadChanged(downloadManager: DownloadManager, download: Download, finalException: Exception?) {
            when (download.state) {
              // Media3 has tried it a few times by now. An HTTP error is the server's answer; anything else is the
              // connection, which can drop before Android says so, and the surah waits for it to come back.
              Download.STATE_FAILED -> if (finalException is HttpDataSource.InvalidResponseCodeException) failed(download)
              Download.STATE_COMPLETED -> check(download)
            }
            arrange()
            refresh()
          }

          override fun onDownloadRemoved(downloadManager: DownloadManager, download: Download) {
            stopped(download.request.reciter)
            refresh()
            settled()
          }

          override fun onRequirementsStateChanged(downloadManager: DownloadManager, requirements: Requirements, notMetRequirements: Int) =
            refresh()
        }
      )
    }

  /** "wifi" waits for an unmetered network, which a Wi-Fi hotspot on mobile data isn't. */
  fun start(reciter: Reciter, wifi: Boolean) {
    stopping(reciter.id, false)
    mismatches.clear()
    later.clear()
    forWifi(reciter.id, wifi)
    add(reciter)
    arrange()
    // The service downloads on with the app closed, and shows the progress. Media3 brings it to the foreground,
    // where Android lets it stay, only once something downloads, not for downloads waiting for Wi-Fi.
    DownloadService.startForeground(context, DownloadsService::class.java)
  }

  fun remove(reciter: String) {
    forWifi(reciter, false)
    catalog.recordings(reciter).forEach { manager.removeDownload(it.file) }
  }

  /** The reciters with a download, whole or not. */
  fun asked(): Set<String> {
    val asked = HashSet<String>()
    manager.downloadIndex.getDownloads().use {
      while (it.moveToNext()) if (it.download.state != Download.STATE_REMOVING) asked += it.download.request.reciter
    }
    return asked
  }

  /** Whether a surah came down whole and checked. */
  fun has(audio: SurahAudio) = manager.downloadIndex.getDownload(audio.file)?.state == Download.STATE_COMPLETED && storage.checked(audio)

  fun connectionChanged(kind: Connection.Kind) {
    if (kind != Connection.Kind.Offline) retry()
    arrange()
    refresh()
  }

  /**
   * A refreshed catalog may replace a downloaded reciter's files, or take him out: his new files download, and the
   * files of his that neither it nor the catalog the player plays names go.
   */
  fun catalogChanged() {
    val asked = HashSet<String>()
    manager.downloadIndex.getDownloads().use {
      while (it.moveToNext()) {
        val download = it.download
        if (download.state == Download.STATE_REMOVING) continue
        asked += download.request.reciter
        if (surah(download) == null) manager.removeDownload(download.request.id)
      }
    }
    if (addMissing(asked)) carryOn()
    refresh()
  }

  /** Adds the surahs each of the `asked` reciters lacks, as the fetched catalog has them; says whether there was any. */
  private fun addMissing(asked: Set<String> = asked()): Boolean {
    val stopping = stopping()
    return asked.mapNotNull(catalog::fetchedReciter).filter { it.id !in stopping }.map(::add).any { it }
  }

  /** Adds each surah not yet downloaded, named by its file and carrying its reciter (`reciter`); says whether there was any. */
  private fun add(reciter: Reciter): Boolean {
    val missing = reciter.surahs.filter { it.file !in later && manager.downloadIndex.getDownload(it.file)?.state != Download.STATE_COMPLETED }
    for (audio in missing) {
      val uri = Uri.parse("${catalog.base}/${audio.file}")
      val request = DownloadRequest.Builder(audio.file, uri).setCustomCacheKey(audio.file).setData(reciter.id.encodeToByteArray()).build()
      manager.addDownload(request, held(reciter.id))
    }
    return missing.isNotEmpty()
  }

  // The service keeps the downloads going with the app closed; in the background Android may refuse to start it.
  private fun carryOn() = runCatching { DownloadService.start(context, DownloadsService::class.java) }

  /** Surahs that came down but weren't checked, as when Android ended the player during a check, are checked now. */
  private fun checkUnchecked() {
    manager.downloadIndex.getDownloads(Download.STATE_COMPLETED).use {
      while (it.moveToNext()) if (surah(it.download)?.let(storage::checked) == false) check(it.download)
    }
  }

  /** Surahs a lost connection failed go on once it's back, or when the player starts again. */
  private fun retry() {
    val stopping = stopping()
    val failed = ArrayList<DownloadRequest>()
    manager.downloadIndex.getDownloads(Download.STATE_FAILED).use {
      while (it.moveToNext()) if (it.download.request.reciter !in stopping) failed += it.download.request
    }
    failed.forEach { manager.addDownload(it, held(it.reciter)) }
    if (failed.isNotEmpty()) carryOn()
  }

  /**
   * A surah may come down as other bytes than the catalog's, or not be marked checked, as when the phone can't write:
   * it's fetched again, and the third time it counts as one the server can't give (failed). One that checks out is
   * marked so with its bytes, which outlasts the player, and only then does the player read it (Storage.playing).
   */
  private fun check(download: Download) {
    val audio = surah(download) ?: return
    files.execute {
      val good = runCatching { storage.downloadedSha256(audio) == audio.sha256 && storage.markChecked(audio) }.getOrDefault(false)
      if (good) {
        main.post {
          // The screens count it kept only now (core/DownloadStatus.kt).
          refresh()
          settled()
        }
      } else
        main.post {
          // Removed while it was being checked, or its reciter's download stopped: its bytes are gone, not wrong.
          val now = manager.downloadIndex.getDownload(audio.file)
          if (now == null || now.state == Download.STATE_REMOVING || download.request.reciter in stopping()) return@post
          val times = (mismatches[audio.file] ?: 0) + 1
          mismatches[audio.file] = times
          // What streamed of it may be the same bytes, which the download would copy again.
          storage.forgetStreamed(audio)
          if (times >= 3) return@post failed(download)
          manager.removeDownload(audio.file)
          // Added while it's being removed, it downloads again once it is.
          manager.addDownload(download.request, held(download.request.reciter))
        }
    }
  }

  /**
   * The server can't give a surah as the catalog has it. A reciter a refreshed catalog gave it to, who stays on the
   * surahs he has meanwhile (CatalogStore.take), keeps them, and it's asked for again when the player next starts; any
   * other reciter's download stops.
   */
  private fun failed(download: Download) {
    if (!newWhileStaying(catalog.catalog, download.request.reciter, download.request.id)) return stop(download)
    later += download.request.id
    manager.removeDownload(download.request.id)
  }

  /** Stops the download of a reciter with a surah the server can't give. */
  private fun stop(failed: Download) {
    val reciter = failed.request.reciter
    if (reciter in stopping()) return
    stopping(reciter, true)
    forWifi(reciter, false)
    moveOut(reciter, failed.request.id)
  }

  /**
   * The surahs that arrived of a stopped reciter's download, but `failed`, move to the 2 GB of surahs played if they
   * were checked (Storage.keepDownloaded); the rest go. The move waits on the checks' own thread for any check under
   * way, and one that fails meanwhile leaves its surah unmarked, as the stop keeps it from being fetched again.
   */
  private fun moveOut(reciter: String, failed: String? = null) {
    val arrived = ArrayList<Download>()
    manager.downloadIndex.getDownloads().use {
      while (it.moveToNext()) {
        val download = it.download
        if (download.request.reciter != reciter) continue
        if (download.state == Download.STATE_COMPLETED && download.request.id != failed) arrived += download
        else manager.removeDownload(download.request.id)
      }
    }
    files.execute {
      for (download in arrived) surah(download)?.let { audio -> runCatching { storage.keepDownloaded(audio) } }
      main.post {
        // Unless it was asked for again meanwhile.
        if (reciter !in stopping()) return@post
        arrived.forEach { manager.removeDownload(it.request.id) }
        stopped(reciter)
      }
    }
    refresh()
  }

  /**
   * Holds each reciter asked to wait for Wi-Fi off mobile data (core/Waiting.kt). They're held before the
   * requirement lets them start, and let go only once it holds them.
   */
  private fun arrange() {
    val unfinished = HashMap<String, MutableList<Download>>()
    for (download in manager.currentDownloads) {
      if (download.state != Download.STATE_REMOVING) unfinished.getOrPut(download.request.reciter, ::ArrayList) += download
    }
    val waiting = waiting(unfinished.keys, forWifi(), connection.kind == Connection.Kind.Wifi)
    fun hold(held: Boolean) {
      for ((reciter, downloads) in unfinished) {
        if ((reciter in waiting.held) != held) continue
        val reason = if (held) FOR_WIFI else Download.STOP_REASON_NONE
        downloads.filter { it.stopReason != reason }.forEach { manager.setStopReason(it.request.id, reason) }
      }
    }
    hold(true)
    manager.requirements = Requirements(if (waiting.unmeteredOnly) Requirements.NETWORK_UNMETERED else Requirements.NETWORK)
    hold(false)
  }

  /** How a reciter's surahs are added: held when he waits for Wi-Fi, until arrange() says otherwise. */
  private fun held(reciter: String) = if (reciter in forWifi() && connection.kind != Connection.Kind.Wifi) FOR_WIFI else Download.STOP_REASON_NONE

  /** The reciters asked to wait for Wi-Fi. */
  private fun forWifi(): Set<String> = saved.getStringSet(WIFI, null) ?: emptySet()

  private fun forWifi(reciter: String, wifi: Boolean) = saved.edit().putStringSet(WIFI, if (wifi) forWifi() + reciter else forWifi() - reciter).apply()

  /**
   * Reciters whose download stopped, while their surahs move: kept on the phone before any goes, as the player's end
   * would otherwise leave the surahs that arrived looking like a download to carry on.
   */
  private fun stopping(): Set<String> = saved.getStringSet(STOPPING, null) ?: emptySet()

  private fun stopping(reciter: String, on: Boolean) {
    if ((reciter in stopping()) != on) saved.edit().putStringSet(STOPPING, if (on) stopping() + reciter else stopping() - reciter).commit()
  }

  /** A stop is over once the reciter has no download left: Media3 removes them on its own thread. */
  private fun stopped(reciter: String) {
    if (reciter in stopping() && reciter !in asked()) stopping(reciter, false)
  }

  /** A download's surah. */
  private fun surah(download: Download): SurahAudio? = catalog.recordings(download.request.reciter).find { it.file == download.request.id }

  /** Says every reciter with a download, as the screens' Download type has it, in JSON. */
  private fun refresh() {
    val downloads = HashMap<String, Download>()
    manager.downloadIndex.getDownloads().use { while (it.moveToNext()) downloads[it.download.request.id] = it.download }
    manager.currentDownloads.forEach { downloads[it.request.id] = it }
    val waitingForWifi = forWifi().takeIf { connection.kind != Connection.Kind.Wifi } ?: emptySet()
    val stopping = stopping()
    val json = JSONObject()
    for (reciter in catalog.catalog.reciters) {
      if (reciter.id in stopping) continue
      val surahs =
        reciter.surahs.map { audio ->
          downloads[audio.file]?.let {
            val whole = it.state == Download.STATE_COMPLETED
            SurahDownload(whole, whole && storage.checked(audio), it.state == Download.STATE_REMOVING, it.bytesDownloaded)
          }
        }
      downloadStatus(surahs, reciter.id in waitingForWifi)?.let { json.put(reciter.id, it) }
    }
    changed(json.toString())
    main.removeCallbacks(poll)
    if (downloads.values.any { it.state == Download.STATE_DOWNLOADING }) main.postDelayed(poll, 1000)
  }

  /** The reciter a surah's download is for, which add() gives it. */
  private val DownloadRequest.reciter
    get() = data.decodeToString()

  private companion object {
    const val WIFI = "downloadsForWifi"
    const val STOPPING = "downloadsStopping"
    const val FOR_WIFI = 1
  }
}
