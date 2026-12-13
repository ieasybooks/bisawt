package com.bisawt.player.core

import org.junit.Assert.assertEquals
import org.junit.Test

class WaitingTest {
  @Test
  fun `reciters asked for now download on any network`() {
    assertEquals(Waiting(unmeteredOnly = false, held = emptySet()), waiting(setOf("a", "b"), forWifi = emptySet(), onWifi = false))
  }

  @Test
  fun `reciters asked to wait for Wi-Fi alone wait under the requirement, on any network`() {
    for (onWifi in listOf(false, true)) {
      assertEquals(Waiting(unmeteredOnly = true, held = emptySet()), waiting(setOf("a", "b"), forWifi = setOf("a", "b", "c"), onWifi))
    }
  }

  @Test
  fun `on mobile data a reciter waiting for Wi-Fi is held while another downloads`() {
    assertEquals(Waiting(unmeteredOnly = false, held = setOf("b")), waiting(setOf("a", "b"), forWifi = setOf("b"), onWifi = false))
  }

  @Test
  fun `on Wi-Fi every reciter downloads`() {
    assertEquals(Waiting(unmeteredOnly = false, held = emptySet()), waiting(setOf("a", "b"), forWifi = setOf("b"), onWifi = true))
  }

  @Test
  fun `a finished reciter asked for now holds no one`() {
    assertEquals(Waiting(unmeteredOnly = true, held = emptySet()), waiting(setOf("b"), forWifi = setOf("b"), onWifi = false))
  }
}
