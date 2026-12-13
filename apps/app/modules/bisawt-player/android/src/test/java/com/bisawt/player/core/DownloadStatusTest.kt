package com.bisawt.player.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DownloadStatusTest {
  private val checked = SurahDownload(whole = true, checked = true, removing = false, bytes = 100)
  private val unchecked = checked.copy(checked = false)
  private val partial = SurahDownload(whole = false, checked = false, removing = false, bytes = 40)

  private fun said(status: JSONObject?) = status?.let { s -> s.keys().asSequence().associateWith { s.get(it) } }

  @Test
  fun `a reciter whose surahs all came down and were checked is kept`() {
    assertEquals(mapOf("kind" to "kept"), said(downloadStatus(listOf(checked, checked), waitingForWifi = false)))
  }

  @Test
  fun `a reciter whose surahs all came down is downloading until each is checked`() {
    assertEquals(mapOf("kind" to "downloading", "bytes" to 200L), said(downloadStatus(listOf(checked, unchecked), waitingForWifi = false)))
  }

  @Test
  fun `a reciter part way is downloading, or waiting for Wi-Fi`() {
    assertEquals(mapOf("kind" to "downloading", "bytes" to 140L), said(downloadStatus(listOf(checked, partial, null), waitingForWifi = false)))
    assertEquals(mapOf("kind" to "waiting"), said(downloadStatus(listOf(checked, partial, null), waitingForWifi = true)))
  }

  @Test
  fun `a reciter with no surah downloading, or one being removed, has none`() {
    assertNull(downloadStatus(listOf(null, null), waitingForWifi = false))
    assertNull(downloadStatus(listOf(checked, checked.copy(removing = true)), waitingForWifi = false))
  }
}
