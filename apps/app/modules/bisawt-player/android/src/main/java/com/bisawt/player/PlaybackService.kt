package com.bisawt.player

import android.app.PendingIntent
import android.content.Context
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import com.bisawt.player.core.SURAH_COUNT

/**
 * Keeps playback going with the app in the background or closed, and carries the media session the lock screen, the
 * notification, headphones and Android Auto talk to. Android Auto binds it with the app closed, and it browses and
 * plays (Library.kt) with no JavaScript running.
 */
class PlaybackService : MediaLibraryService() {
  private var session: MediaLibrarySession? = null
  private var stopListening: (() -> Unit)? = null

  override fun onCreate() {
    super.onCreate()
    val playback = Playback.get(this)
    val library =
      MediaLibrarySession.Builder(this, playback.sessionPlayer, Library(this, playback))
        .setSessionActivity(openApp(this))
        .setMediaButtonPreferences(Library.buttons(playback.language.english))
        .build()
    session = library
    // The car's list and buttons follow the language, and the list the playing reciter.
    var reciter = playback.state.reciter
    stopListening =
      playback.listen { change ->
        if (change == Playback.Change.Lang) library.setMediaButtonPreferences(Library.buttons(playback.language.english))
        if (change == Playback.Change.Lang || playback.state.reciter != reciter) library.notifyChildrenChanged(Library.SURAHS, SURAH_COUNT, null)
        reciter = playback.state.reciter
      }
    // The ب with its dot as the notification's small icon (scripts/icons.ts), where Media3 shows its play symbol.
    setMediaNotificationProvider(DefaultMediaNotificationProvider.Builder(this).build().apply { setSmallIcon(R.drawable.bisawt_notification) })
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

  // The player outlives the service: the app and the next service run on it.
  override fun onDestroy() {
    stopListening?.invoke()
    session?.release()
    session = null
    super.onDestroy()
  }
}

/** What tapping the player's notifications does: open the app. */
internal fun openApp(context: Context): PendingIntent =
  PendingIntent.getActivity(context, 0, context.packageManager.getLaunchIntentForPackage(context.packageName), PendingIntent.FLAG_IMMUTABLE)
