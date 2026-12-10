package com.bisawt.player

import android.content.Context
import android.content.pm.PackageManager
import com.bisawt.player.core.Catalog
import com.bisawt.player.core.Reciter
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.staying
import com.bisawt.player.core.parseCatalog
import com.bisawt.player.core.parseSurahs
import com.bisawt.player.core.surahsOf
import com.bisawt.player.core.withStaying
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

/**
 * The catalog the player plays from: the copy the app ships (build.gradle puts it in the
 * assets), or the last one refreshed from our storage and kept on the phone, so new
 * reciters and timing fixes need no app update. A downloaded reciter it gives new files
 * plays on from the surahs the phone has until they're on it too (core/Staying.kt).
 */
internal class CatalogStore(context: Context) {
  /** A catalog's JSON, which the screens read too, and the catalog read from it. */
  class Loaded(val json: String, val catalog: Catalog)

  private val assets = context.assets
  private val kept = File(context.filesDir, "catalog.json")
  /** The surahs each staying reciter has, by reciter, as JSON. */
  private val keptStaying = File(context.filesDir, "staying.json")

  /** Where the audio and the catalog are served, as the app's manifest says (plugin/index.ts). */
  @Suppress("DEPRECATION")
  val base: String =
    context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData?.getString("BisawtAudioBase")
      ?: error("BisawtAudioBase is missing from the app's manifest")

  /** The surahs' names and ayah counts, which the catalog is checked against. */
  val surahs = parseSurahs(asset("surahs.json"))

  /** The catalog last fetched, which downloads fetch from. */
  @Volatile private var fetched = kept.takeIf { it.exists() }?.let { read(it.readText()) } ?: read(asset("catalog.json"))!!

  @Volatile
  private var staying: Map<String, JSONArray> =
    runCatching { JSONObject(keptStaying.readText()) }.getOrNull()?.let { all -> all.keys().asSequence().associateWith(all::getJSONArray) } ?: emptyMap()

  /** The catalog the next launch starts from: the one kept on the phone, or the one the app ships. */
  @Volatile private var keptJson = fetched.json

  /** What the player plays: the fetched catalog, with the surahs each staying reciter has. */
  @Volatile private var loaded = if (staying.isEmpty()) fetched else read(withStaying(fetched.json, staying)) ?: fetched

  val json: String
    get() = loaded.json

  val catalog: Catalog
    get() = loaded.catalog

  fun fetchedReciter(id: String) = fetched.catalog.reciters.find { it.id == id }

  /** Every file the fetched catalog or the played one names: what downloads keep. */
  fun files(): Set<String> = (fetched.catalog.reciters + catalog.reciters).flatMapTo(HashSet()) { reciter -> reciter.surahs.map { it.file } }

  val reciters: List<String>
    get() = catalog.reciters.map { it.id }

  fun reciter(id: String) = catalog.reciters.find { it.id == id }

  /** A surah of the player's reciter, whom the rules keep in the catalog. */
  fun recording(reciter: String, surah: Int): SurahAudio = reciter(reciter)!!.surahs[surah - 1]

  fun timing(reciter: String, surah: Int) = recording(reciter, surah).timing

  /** Our storage's catalog, or null when it has nothing new. Blocks, and throws when it can't be fetched. */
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
    if (json == fetched.json) return null
    return read(json)
  }

  /**
   * Takes `next` as the fetched catalog, kept for the next launch, where each of the `downloaded` reciters it gives
   * files that aren't on the phone (`onPhone`) stays on the surahs he has (core/Staying.kt). Says whether what the
   * player plays changed.
   */
  fun take(next: Loaded, downloaded: Set<String>, onPhone: (SurahAudio) -> Boolean): Boolean {
    val ids = staying(downloaded, loaded.catalog, next.catalog, onPhone)
    if (next === fetched && ids == staying.keys) return false
    // A reciter staying already has the surahs the phone plays.
    val stay = if (ids.isEmpty()) emptyMap() else surahsOf(loaded.json, ids)
    val played = if (stay.isEmpty()) next else read(withStaying(next.json, stay)) ?: next
    val changed = played.json != loaded.json
    // What stays is kept before the catalog it stays through: ended in between, the phone plays the catalog before
    // with the surahs these reciters stay on, which is what it played.
    val stayKept = if (stay.isEmpty()) keptStaying.delete() || !keptStaying.exists() else keep(keptStaying, JSONObject(stay).toString())
    // Without it, the catalog isn't kept either: the next launch plays the one before and fetches this one again.
    // One that couldn't be kept is kept when the reciters staying change, as this session plays it.
    if (stayKept && next.json != keptJson && keep(kept, next.json)) keptJson = next.json
    fetched = next
    staying = stay
    loaded = played
    return changed
  }

  /** Writes `text` whole or not at all; says which. A full disk leaves the file as it was rather than ending the player. */
  private fun keep(file: File, text: String): Boolean =
    runCatching { File(file.path + ".new").apply { writeText(text) }.renameTo(file) }.getOrDefault(false)

  /** A staying reciter takes the fetched surahs once they're all on the phone, or once he isn't downloaded any more. */
  fun settle(downloaded: Set<String>, onPhone: (SurahAudio) -> Boolean) = staying.isNotEmpty() && take(fetched, downloaded, onPhone)

  private fun read(json: String) = runCatching { parseCatalog(json, surahs) }.getOrNull()?.let { Loaded(json, it) }

  private fun asset(name: String) = assets.open(name).use { it.readBytes().decodeToString() }
}
