package com.bisawt.player

import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.bisawt.player.core.eventFrom
import com.bisawt.player.core.toJson
import com.google.common.util.concurrent.ListenableFuture
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** The screens' way to the player: NativePlayer in src/player/index.ts. Objects cross as JSON, and events carry nothing. */
class BisawtPlayerModule : Module() {
  private var controller: ListenableFuture<MediaController>? = null
  private var stopListening: (() -> Unit)? = null

  private val playback
    get() = Playback.get(appContext.reactContext ?: throw Exceptions.ReactContextLost())

  override fun definition() = ModuleDefinition {
    Name("BisawtPlayer")

    Events(Playback.Change.entries.map { it.event }.toTypedArray())

    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      stopListening = playback.listen { sendEvent(it.event) }
      // Connected while the app runs, so the media session is there before anything plays.
      val token = SessionToken(context, ComponentName(context, PlaybackService::class.java))
      controller = MediaController.Builder(context, token).setApplicationLooper(Looper.getMainLooper()).buildAsync()
    }

    OnDestroy {
      stopListening?.invoke()
      controller?.let { Handler(Looper.getMainLooper()).post { MediaController.releaseFuture(it) } }
    }

    Function("send") { event: String -> playback.send(eventFrom(JSONObject(event))) }

    Function("getState") { playback.state.toJson().toString() }

    Function("getPosition") { playback.position.let { mapOf("ms" to it.ms.toDouble(), "duration" to it.duration.toDouble()) } }

    Function("getCatalog") { playback.catalog.json }

    Function("getFavourites") { playback.favourites.list }

    Function("toggleFavourite") { reciter: String -> playback.favourites.toggle(reciter) }

    Function("getConnection") { playback.connection.kind }

    Function("getOnPhone") { reciter: String -> playback.onPhone(reciter) }

    Function("getDownloads") { playback.downloadStatus }

    Function("startDownload") { reciter: String, start: String -> playback.startDownload(reciter, wifi = start == "wifi") }

    Function("removeDownload") { reciter: String -> playback.removeDownload(reciter) }

    Function("setIcon") { theme: String ->
      Icon.show(appContext.reactContext ?: throw Exceptions.ReactContextLost(), appContext.currentActivity, theme)
    }
  }
}
