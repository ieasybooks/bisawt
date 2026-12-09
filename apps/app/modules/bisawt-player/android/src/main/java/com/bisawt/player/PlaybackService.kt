package com.bisawt.player

import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * Keeps playback going with the app in the background or closed, and carries the media
 * session the lock screen, the notification and headphones talk to. Grows into a
 * MediaLibraryService for Android Auto.
 */
class PlaybackService : MediaSessionService() {
  private var session: MediaSession? = null

  override fun onCreate() {
    super.onCreate()
    session = MediaSession.Builder(this, Playback.get(this).sessionPlayer).build()
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

  // The player outlives the service: the app and the next service run on it.
  override fun onDestroy() {
    session?.release()
    session = null
    super.onDestroy()
  }
}
