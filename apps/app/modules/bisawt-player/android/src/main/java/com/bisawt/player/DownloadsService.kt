@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.app.Notification
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadNotificationHelper
import androidx.media3.exoplayer.offline.DownloadService
import androidx.media3.exoplayer.scheduler.Scheduler

/** Downloads reciters in the foreground, so they go on with the app closed. */
class DownloadsService : DownloadService(NOTIFICATION, DEFAULT_FOREGROUND_NOTIFICATION_UPDATE_INTERVAL, CHANNEL, R.string.bisawt_downloads, 0) {
  override fun getDownloadManager() = Playback.get(this).downloads.manager

  // Media3 schedules restarts only before Android 12, which lets a service start in the
  // foreground from the background. Downloads waiting for Wi-Fi keep the service running.
  override fun getScheduler(): Scheduler? = null

  override fun getForegroundNotification(downloads: List<Download>, notMetRequirements: Int): Notification =
    DownloadNotificationHelper(this, CHANNEL)
      .buildProgressNotification(this, android.R.drawable.stat_sys_download, openApp(this), null, downloads, notMetRequirements)

  private companion object {
    const val NOTIFICATION = 2
    const val CHANNEL = "downloads"
  }
}
