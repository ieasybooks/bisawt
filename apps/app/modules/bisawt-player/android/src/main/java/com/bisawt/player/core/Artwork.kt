package com.bisawt.player.core

/**
 * A surah's picture among the app's assets (android/build.gradle bundles the module's artwork folder), named by its
 * number in ASCII digits whatever the phone's language: String.format writes ٠١٨ on a phone set to Arabic.
 */
fun artworkFile(surah: Int) = "artwork/${surah.toString().padStart(3, '0')}.webp"
