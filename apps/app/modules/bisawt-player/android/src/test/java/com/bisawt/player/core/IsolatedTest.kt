package com.bisawt.player.core

import org.junit.Assert.assertEquals
import org.junit.Test

class IsolatedTest {
  @Test
  fun `a line in the other direction from the phone's is isolated in its own`() {
    assertEquals("⁧الفاتحة – يونس⁩", isolated("الفاتحة – يونس", phoneRtl = false))
    assertEquals("⁧١–١٠⁩", isolated("١–١٠", phoneRtl = false))
    assertEquals("⁦Al-Kahf, ayah 10⁩", isolated("Al-Kahf, ayah 10", phoneRtl = true))
  }

  @Test
  fun `a line in the phone's direction is left as it is`() {
    assertEquals("الكهف، الآية ١٠", isolated("الكهف، الآية ١٠", phoneRtl = true))
    assertEquals("Recent", isolated("Recent", phoneRtl = false))
  }
}
