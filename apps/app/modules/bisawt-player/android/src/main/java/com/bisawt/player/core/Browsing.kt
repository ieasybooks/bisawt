package com.bisawt.player.core

/** How much of the player's library an app connected to its media session may browse. */
enum class Browsing {
  /** The car's lists, which hold the listener's Recent, with places, and favourites. */
  Everything,

  /**
   * Only the root, which names the app and holds nothing of the listener's: an app on the platform's older
   * MediaBrowserCompat connects only with a root, and then shows and controls what plays, as in Google's own media
   * app (UAMP).
   */
  Root,
}

/**
 * How much of the library an app may browse. Android Auto, Android Automotive and the player's own notification browse
 * everything, as does an app Android trusts with every app's media (Media3's ControllerInfo.isTrusted): the system's
 * own, this app, and an app that holds MEDIA_CONTENT_CONTROL, as Google's assistant does, or reads the phone's
 * notifications, as a watch's app does. Any other app gets the root alone.
 */
fun browsing(trusted: Boolean, notification: Boolean, car: Boolean) = if (trusted || notification || car) Browsing.Everything else Browsing.Root
