package com.bisawt.player

import android.content.Context
import android.content.pm.PackageManager
import com.bisawt.player.core.Catalog
import com.bisawt.player.core.Recordings
import com.bisawt.player.core.Reciter
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.parseCatalog
import com.bisawt.player.core.parseSurahs
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * The catalog the player plays from: the copy the app ships (build.gradle puts it in the
 * assets), or the last one refreshed from our storage and kept on the phone, so new
 * reciters and timing fixes need no app update.
 */
internal class CatalogStore(context: Context) : Recordings {
  /** A catalog's JSON, which the screens read too, and the catalog read from it. */
  class Loaded(val json: String, val catalog: Catalog)

  private val assets = context.assets
  private val kept = File(context.filesDir, "catalog.json")

  /** Where the audio and the catalog are served, as the app's manifest says (plugin/index.ts). */
  @Suppress("DEPRECATION")
  val base: String =
    context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData?.getString("BisawtAudioBase")
      ?: error("BisawtAudioBase is missing from the app's manifest")

  /** The surahs' names and ayah counts, which the catalog is checked against. */
  val surahs = parseSurahs(asset("surahs.json"))

  @Volatile private var loaded = kept.takeIf { it.exists() }?.let { read(it.readText()) } ?: read(asset("catalog.json"))!!

  val json: String
    get() = loaded.json

  val catalog: Catalog
    get() = loaded.catalog

  override val reciters: List<String>
    get() = catalog.reciters.map { it.id }

  /** The first launch's reciter, and the one played when a reciter is no longer in the catalog. */
  val first: Reciter
    get() = catalog.reciters.first()

  fun reciter(id: String) = catalog.reciters.find { it.id == id }

  fun recording(reciter: String, surah: Int): SurahAudio = (reciter(reciter) ?: first).surahs[surah - 1]

  override fun timing(reciter: String, surah: Int) = recording(reciter, surah).timing

  /** Our storage's catalog, kept for the next launch, or null when it has nothing new. Blocks, and throws when it can't be fetched. */
  fun fetch(): Loaded? {
    val connection = URL("$base/catalog.json").openConnection() as HttpURLConnection
    connection.connectTimeout = 15_000
    connection.readTimeout = 15_000
    val json =
      try {
        if (connection.responseCode != HttpURLConnection.HTTP_OK) throw IOException("HTTP ${connection.responseCode}")
        connection.inputStream.use { it.readBytes().decodeToString() }
      } finally {
        connection.disconnect()
      }
    if (json == loaded.json) return null
    val fresh = read(json) ?: return null
    val next = File(kept.path + ".new")
    next.writeText(json)
    next.renameTo(kept)
    return fresh
  }

  fun use(fresh: Loaded) {
    loaded = fresh
  }

  /** A catalog with a reciter to play, or null. */
  private fun read(json: String) =
    runCatching { parseCatalog(json, surahs) }.getOrNull()?.takeIf { it.reciters.isNotEmpty() }?.let { Loaded(json, it) }

  private fun asset(name: String) = assets.open(name).use { it.readBytes().decodeToString() }
}
