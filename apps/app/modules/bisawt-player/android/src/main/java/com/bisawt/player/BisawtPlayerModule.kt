package com.bisawt.player

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Nameless until it serves the screens everything they read: until then they
// play silently, as without the module (src/player/index.ts).
class BisawtPlayerModule : Module() {
  override fun definition() = ModuleDefinition {}
}
