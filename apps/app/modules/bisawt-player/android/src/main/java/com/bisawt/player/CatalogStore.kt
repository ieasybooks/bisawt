package com.bisawt.player

import android.content.Context
import com.bisawt.player.core.Catalog
import com.bisawt.player.core.Reciter
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.parseCatalog
import com.bisawt.player.core.parseSurahs

/** The catalog the player plays from: the copy the app ships (build.gradle puts it in the assets). */
internal class CatalogStore(context: Context) {
  private val assets = context.assets

  /** The surahs' names and ayah counts, which the catalog is checked against. */
  val surahs = parseSurahs(asset("surahs.json"))

  @Volatile
  var catalog: Catalog = parseCatalog(asset("catalog.json"), surahs)
    private set

  /** The first launch's reciter, and the one played when a reciter is no longer in the catalog. */
  val first: Reciter
    get() = catalog.reciters.first()

  fun reciter(id: String) = catalog.reciters.find { it.id == id }

  fun recording(reciter: String, surah: Int): SurahAudio = (reciter(reciter) ?: first).surahs[surah - 1]

  private fun asset(name: String) = assets.open(name).use { it.readBytes().decodeToString() }
}
