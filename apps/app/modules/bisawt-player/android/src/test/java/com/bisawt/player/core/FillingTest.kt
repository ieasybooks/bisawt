package com.bisawt.player.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FillingTest {
  private val audio = SurahAudio("r/001.0123456789ab.mp3", bytes = 1_000_000, sha256 = "0".repeat(64), duration = 60_000, Timing(null, listOf(0)))

  @Test
  fun `a time is found by the file's constant bitrate`() {
    assertEquals(0L, byteAt(audio, 0))
    assertEquals(500_000L, byteAt(audio, 30_000))
    assertEquals(1_000_000L, byteAt(audio, 60_000))
  }

  @Test
  fun `a time outside the file is held to it`() {
    assertEquals(0L, byteAt(audio, -5))
    assertEquals(1_000_000L, byteAt(audio, 90_000))
  }

  @Test
  fun `the player waits for what a fill has written or is writing`() {
    assertTrue(reaches(from = 100, filled = 5_000, at = 100))
    assertTrue(reaches(from = 100, filled = 5_000, at = 5_000 + PIECE - 1))
  }

  @Test
  fun `a surah starts from the phone with its first piece and the piece where it starts`() {
    // Streamed from its beginning to the middle.
    val streamed: (Long, Long) -> Boolean = { from, length -> from + length <= 500_000 }
    assertTrue(startsFrom(audio, 0, streamed))
    assertTrue(startsFrom(audio, 20_000, streamed))
    assertFalse(startsFrom(audio, 40_000, streamed))
    // Streamed from the middle on, as from a surah's place, without its beginning.
    assertFalse(startsFrom(audio, 40_000) { from, _ -> from >= 500_000 })
  }

  @Test
  fun `a fill starts again behind it or past the piece it's writing`() {
    assertFalse(reaches(from = 100, filled = 5_000, at = 99))
    assertFalse(reaches(from = 100, filled = 5_000, at = 5_000 + PIECE))
  }
}
