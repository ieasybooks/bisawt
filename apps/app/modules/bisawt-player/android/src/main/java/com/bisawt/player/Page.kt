package com.bisawt.player

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The page open in the app. Android may close the app in the background and later make its activity again from
 * the state it saved; MainActivity saves the page with that state, and opens it again then (plugin/index.ts).
 */
object Page {
  private const val KEY = "bisawt.page"

  @Volatile var open: String? = null

  fun save(state: Bundle) {
    open?.let { state.putString(KEY, it) }
  }

  /**
   * Gives `intent` the page saved in `state` as a link in the app's own scheme, which the screens open as the link
   * that started the app, or no link. React Native takes only a link to view as one.
   */
  fun reopen(intent: Intent, state: Bundle, scheme: String) {
    val page = state.getString(KEY)
    intent.data = page?.let { Uri.parse("$scheme://${it.trimStart('/')}") }
    if (page != null) intent.action = Intent.ACTION_VIEW
  }
}

/** The screens' way to say which page is open: src/page.ts. */
class BisawtPageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BisawtPage")

    Function("keep") { path: String -> Page.open = path }
  }
}
