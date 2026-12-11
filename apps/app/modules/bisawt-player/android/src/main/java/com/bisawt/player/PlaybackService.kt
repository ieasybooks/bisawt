@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.app.PendingIntent
import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import com.bisawt.player.core.CarSection

/**
 * Keeps playback going with the app in the background or closed, and carries the media session the lock screen, the
 * notification, headphones and Android Auto talk to. Android Auto binds it with the app closed, and it browses and
 * plays (Library.kt) with no JavaScript running.
 */
class PlaybackService : MediaLibraryService() {
  private var session: MediaLibrarySession? = null
  private var stopListening: (() -> Unit)? = null
  private var carScreen: CarScreen? = null

  override fun onCreate() {
    super.onCreate()
    val playback = Playback.get(this)
    val browsing = Library(this, playback)
    val library = MediaLibrarySession.Builder(this, playback.sessionPlayer, browsing).setSessionActivity(openApp(this)).build()
    session = library
    // The ayah buttons only while Android Auto shows the app (CarScreen), in the app's language.
    val language = playback.language
    val buttons = { shown: Boolean -> library.setMediaButtonPreferences(if (shown) Library.buttons(language.words, language.english) else emptyList()) }
    val car = CarScreen(this, buttons)
    carScreen = car
    // A car hears of a list again only when its rows changed, as a place changes with every ayah of the surah in hand.
    // Only the lists a car holds are worked out, so with no car the ayat and the downloads' ticks cost nothing here; a
    // list let go is forgotten, so a car that takes it again hears of its next change.
    val lists = HashMap<String, List<CarSection>?>()
    stopListening =
      playback.listen { change ->
        if (change == Playback.Change.Lang) buttons(car.shown)
        for (id in browsing.browsable()) {
          if (library.getSubscribedControllers(id).isEmpty()) {
            lists.remove(id)
            continue
          }
          val rows = browsing.list(id)
          if (lists.put(id, rows) != rows) library.notifyChildrenChanged(id, rows?.sumOf { it.rows.size } ?: 0, null)
        }
      }
    // The ب with its dot as the notification's small icon (scripts/icons.ts), where Media3 shows its play symbol.
    setMediaNotificationProvider(DefaultMediaNotificationProvider.Builder(this).build().apply { setSmallIcon(R.drawable.bisawt_notification) })
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

  // The player outlives the service: the app and the next service run on it.
  override fun onDestroy() {
    stopListening?.invoke()
    carScreen?.release()
    session?.release()
    session = null
    super.onDestroy()
  }
}

/** What tapping the player's notifications does: open the app. */
internal fun openApp(context: Context): PendingIntent =
  PendingIntent.getActivity(context, 0, context.packageManager.getLaunchIntentForPackage(context.packageName), PendingIntent.FLAG_IMMUTABLE)
