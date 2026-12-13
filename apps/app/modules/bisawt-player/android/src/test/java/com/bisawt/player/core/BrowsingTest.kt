package com.bisawt.player.core

import org.junit.Assert.assertEquals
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
}
