package com.bisawt.player

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import androidx.media3.session.DefaultMediaNotificationProvider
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
    session = MediaSession.Builder(this, Playback.get(this).sessionPlayer).setSessionActivity(openApp(this)).build()
    // The ب with its dot as the notification's small icon (scripts/icons.ts), where Media3 shows its play symbol.
    setMediaNotificationProvider(DefaultMediaNotificationProvider.Builder(this).build().apply { setSmallIcon(R.drawable.bisawt_notification) })
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

  // The player outlives the service: the app and the next service run on it.
  override fun onDestroy() {
    session?.release()
    session = null
    super.onDestroy()
  }
}

/**
 * What tapping the player's notifications does: open the app. It opens the activity behind the launcher's
 * alias, since a theme's icon turns that alias off (Icon.kt) while the notification stays.
 */
internal fun openApp(context: Context): PendingIntent {
  val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)
  intent?.component?.let { alias ->
    val activity = context.packageManager.getActivityInfo(alias, 0)
    intent.component = ComponentName(context, activity.targetActivity ?: activity.name)
  }
  return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
}
