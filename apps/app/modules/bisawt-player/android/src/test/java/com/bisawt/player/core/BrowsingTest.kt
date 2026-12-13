package com.bisawt.player.core

import androidx.media3.common.Player
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BrowsingTest {
  @Test
  fun `the car, the player's notification and apps Android trusts browse the whole library`() {
    assertEquals(Browsing.Everything, browsing(trusted = false, notification = false, car = true))
    assertEquals(Browsing.Everything, browsing(trusted = false, notification = true, car = false))
    assertEquals(Browsing.Everything, browsing(trusted = true, notification = false, car = false))
  }

  @Test
  fun `any other app gets the root alone, to connect by, and nothing under it`() {
    assertEquals(Browsing.Root, browsing(trusted = false, notification = false, car = false))
  }

  @Test
  fun `the controls play, pause, move by surah and read what plays, but choose nothing`() {
    val pressed = listOf(Player.COMMAND_PLAY_PAUSE, Player.COMMAND_STOP, Player.COMMAND_SEEK_TO_NEXT, Player.COMMAND_SEEK_TO_PREVIOUS)
    assertTrue(CONTROLS.containsAll(pressed + listOf(Player.COMMAND_GET_CURRENT_MEDIA_ITEM, Player.COMMAND_GET_METADATA)))
    // A media ID, a spoken request or a queue, each of which chooses what plays and goes into Recent.
    val choosing = listOf(Player.COMMAND_SET_MEDIA_ITEM, Player.COMMAND_CHANGE_MEDIA_ITEMS, Player.COMMAND_SEEK_TO_MEDIA_ITEM)
    assertTrue(choosing.none { it in CONTROLS })
  }
}
