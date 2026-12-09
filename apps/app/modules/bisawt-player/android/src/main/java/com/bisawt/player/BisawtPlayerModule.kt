package com.bisawt.player

import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Nameless until it serves the screens everything they read: until then they
// play silently, as without the module (src/player/index.ts).
class BisawtPlayerModule : Module() {
  private var controller: ListenableFuture<MediaController>? = null

  override fun definition() = ModuleDefinition {
    // Connected while the app runs, so the media session is there before anything plays.
    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      val token = SessionToken(context, ComponentName(context, PlaybackService::class.java))
      controller = MediaController.Builder(context, token).setApplicationLooper(Looper.getMainLooper()).buildAsync()
    }

    OnDestroy { controller?.let { Handler(Looper.getMainLooper()).post { MediaController.releaseFuture(it) } } }
  }
}
