package com.bisawt.player

import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper

/**
 * The launcher icon of the listener's theme: the app's launcher activity-aliases (plugin/icons.ts), one per
 * icon, with only the theme's on. Sky's is on until another is.
 *
 * Android finishes the activities opened through an alias that goes off, which closed the app the moment a
 * theme was picked. So while the app has an activity the change waits until it is out of sight, and the
 * icon has changed by the time the home screen shows it.
 */
internal object Icon {
  private val aliases = mapOf("sky" to "SkyIcon", "light" to "LightIcon", "dark" to "DarkIcon")
  private val main = Handler(Looper.getMainLooper())

  /** The alias to turn on when the activity stops, and the callbacks that wait for it. */
  private var pending: String? = null
  private var waiting: Application.ActivityLifecycleCallbacks? = null

  fun show(context: Context, activity: Activity?, theme: String) {
    val wanted = aliases[theme] ?: aliases.getValue("sky")
    main.post {
      if (activity == null) return@post turnOn(context.applicationContext, wanted)
      pending = wanted
      if (waiting == null) waiting = whenStopped(activity) { turnOn(it.applicationContext, pending!!) }
    }
  }

  /** Runs `then` once `activity` next stops, other than to be made again. */
  private fun whenStopped(activity: Activity, then: (Activity) -> Unit) =
    object : Application.ActivityLifecycleCallbacks {
      override fun onActivityStopped(stopped: Activity) {
        if (stopped !== activity || stopped.isChangingConfigurations) return
        stopped.application.unregisterActivityLifecycleCallbacks(this)
        waiting = null
        then(stopped)
      }

      override fun onActivityCreated(activity: Activity, state: Bundle?) {}

      override fun onActivityStarted(activity: Activity) {}

      override fun onActivityResumed(activity: Activity) {}

      override fun onActivityPaused(activity: Activity) {}

      override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}

      override fun onActivityDestroyed(activity: Activity) {}
    }.also { activity.application.registerActivityLifecycleCallbacks(it) }

  private fun turnOn(context: Context, wanted: String) {
    val packages = context.packageManager
    val component = { alias: String -> ComponentName(context.packageName, "${context.packageName}.$alias") }
    val on = { alias: String ->
      when (packages.getComponentEnabledSetting(component(alias))) {
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
        PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> alias == aliases.getValue("sky")
        else -> false
      }
    }
    // The new one first, so the launcher always has the app: with none on, it would drop it.
    val changes = listOf(wanted to true) + aliases.values.filter { it != wanted }.map { it to false }
    for ((alias, enable) in changes) {
      if (on(alias) == enable) continue
      val state = if (enable) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED
      packages.setComponentEnabledSetting(component(alias), state, PackageManager.DONT_KILL_APP)
    }
  }
}
