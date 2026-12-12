package com.bisawt.player

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The page open in the app. Android may close the app in the background, or make its activity again after a change
 * such as another language, and the activity it makes again opens the page that was open (plugin/index.ts). The
 * screens keep it here each time it changes, also while the app is in the background, where the page follows the
 * surah playing, so it's never older than the activity's own saved state would be.
 */
object Page {
  private const val KEY = "page"

  /** The page an activity made again opened, until the screens take it. */
  @Volatile private var restored: String? = null

  fun keep(context: Context, path: String) = prefs(context).edit().putString(KEY, path).apply()

  /**
   * Gives an activity made again from the state Android saved (`recreated`) the page that was open, as a link in the
   * app's own scheme, which the screens open as the link that started the app, or no link: the one that started the app
   * opened its surah already. A new activity keeps its own link. React Native takes only a link to view as one.
   */
  fun created(activity: Activity, recreated: Boolean, scheme: String) {
    restored = if (recreated) prefs(activity).getString(KEY, null) else null
    if (!recreated) return
    activity.intent.data = restored?.let { Uri.parse("$scheme://${it.trimStart('/')}") }
    if (restored != null) activity.intent.action = Intent.ACTION_VIEW
  }

  /** The page an activity made again opened, once. */
  fun takeRestored(): String? = restored.also { restored = null }

  private fun prefs(context: Context) = context.getSharedPreferences("bisawt-page", Context.MODE_PRIVATE)
}

/** The screens' way to say which page is open, and to hear which one Android brought back: src/page.ts. */
class BisawtPageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BisawtPage")

    Function("keep") { path: String -> appContext.reactContext?.let { Page.keep(it, path) } }

    Function("takeRestored") { Page.takeRestored() }
  }
}
