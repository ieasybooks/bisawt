package com.bisawt.player

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors

/**
 * Whether Android Auto shows the app on a car's screen, as Android Auto's own provider says, which androidx.car.app's
 * CarConnection and Media3 read too. The ayah buttons are the car's: Android Auto takes the media session's buttons
 * from the platform's session, which the phone's lock screen and notification show as well, so the session carries
 * them only while Android Auto is on a car's screen. Tells `changed` on the main thread.
 */
internal class CarScreen(context: Context, private val changed: (Boolean) -> Unit) {
  private val context = context.applicationContext
  private val main = Handler(Looper.getMainLooper())

  /**
   * Reads the provider one question at a time, so the answers reach the main thread in the order the broadcasts came
   * and the last one stands: a thread each could leave the ayah buttons on the lock screen after the car went, or off
   * in the car.
   */
  private val reader = Executors.newSingleThreadExecutor { Thread(it, "car screen") }

  /** Main thread. */
  var shown = false
    private set

  private val receiver =
    object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        ask()
      }
    }

  init {
    ContextCompat.registerReceiver(this.context, receiver, IntentFilter(UPDATED), ContextCompat.RECEIVER_EXPORTED)
    ask()
  }

  fun release() {
    context.unregisterReceiver(receiver)
    reader.shutdown()
  }

  // A provider of another app, read off the main thread.
  private fun ask() {
    reader.execute {
      val projecting =
        runCatching { context.contentResolver.query(PROVIDER, arrayOf(STATE), null, null, null) }
          .getOrNull()
          ?.use { it.moveToFirst() && it.getInt(it.getColumnIndexOrThrow(STATE)) == PROJECTION } ?: false
      main.post {
        if (projecting != shown) {
          shown = projecting
          changed(projecting)
        }
      }
    }
  }

  private companion object {
    val PROVIDER: Uri = Uri.parse("content://androidx.car.app.connection")
    const val STATE = "CarConnectionState"
    /** Android Auto on a car's screen; 1 is Android Automotive, where the app isn't. */
    const val PROJECTION = 2
    const val UPDATED = "androidx.car.app.connection.action.CAR_CONNECTION_UPDATED"
  }
}
