package com.bisawt.player.core

import androidx.media3.common.Player

/** What an app connected to the player's media session may do. */
enum class Browsing {
  /**
   * Browse the car's lists, which hold the listener's Recent, with places, and favourites, and choose what plays: a
   * surah by its ID, as a row plays it, or one asked for by voice, either of which goes into Recent.
   */
  Everything,

  /**
   * Work the controls of what plays (CONTROLS), as with any media app, and browse only the root, which names the app
   * and holds nothing of the listener's: an app on the platform's older MediaBrowserCompat connects only with a root,
   * as in Google's own media app (UAMP).
   */
  Root,
}

/**
 * What an app may do. Android Auto, Android Automotive and the player's own notification do everything, as does an app
 * Android trusts with every app's media (Media3's ControllerInfo.isTrusted): the system's own, this app, and an app
 * that holds MEDIA_CONTENT_CONTROL, as Google's assistant does, or reads the phone's notifications, as a watch's app
 * does. Each is known by its package, which only counts once it's sure to be the app's (`known`): before Android 13 an
 * app on the platform's session names its package itself. Any other app gets the root and the controls alone.
 */
fun browsing(trusted: Boolean, notification: Boolean, car: Boolean, known: Boolean) =
  if (known && (trusted || notification || car)) Browsing.Everything else Browsing.Root

/**
 * The player's commands of an app that browses only the root: play and pause, stop, seeking, next and previous, which
 * move by surah, and reading what plays, but nothing that chooses it.
 */
val CONTROLS: Set<Int> =
  setOf(
    Player.COMMAND_PLAY_PAUSE,
    Player.COMMAND_PREPARE,
    Player.COMMAND_STOP,
    Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM,
    Player.COMMAND_SEEK_BACK,
    Player.COMMAND_SEEK_FORWARD,
    Player.COMMAND_SEEK_TO_PREVIOUS,
    Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
    Player.COMMAND_SEEK_TO_NEXT,
    Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
    Player.COMMAND_GET_CURRENT_MEDIA_ITEM,
    Player.COMMAND_GET_TIMELINE,
    Player.COMMAND_GET_METADATA,
    Player.COMMAND_GET_AUDIO_ATTRIBUTES,
  )
