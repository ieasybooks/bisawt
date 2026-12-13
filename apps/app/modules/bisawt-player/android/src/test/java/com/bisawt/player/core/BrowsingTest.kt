package com.bisawt.player.core

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BrowsingTest {
  @Test
  fun `the car, the player's notification and apps Android trusts browse the library`() {
    assertTrue(browses(trusted = false, notification = false, car = true))
    assertTrue(browses(trusted = false, notification = true, car = false))
    assertTrue(browses(trusted = true, notification = false, car = false))
  }

  @Test
  fun `any other app browses nothing`() {
    assertFalse(browses(trusted = false, notification = false, car = false))
  }
}
