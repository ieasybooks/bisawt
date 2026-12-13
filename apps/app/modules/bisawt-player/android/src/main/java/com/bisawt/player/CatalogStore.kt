package com.bisawt.player

import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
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
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask
import org.json.JSONArray
import org.json.JSONObject

/** Runs on the main thread once a catalog is taken (CatalogStore.take), told whether a reciter's surah is another recording now. */
internal typealias Took = (replaced: (reciter: String, surah: Int) -> Boolean) -> Unit

/**
 * The catalog the player plays from: the copy the app ships (build.gradle puts it in the
 * assets) at the first launch, then the last one refreshed from our storage, kept on the
 * phone either way, so new reciters and timing fixes need no app update. A downloaded
 * reciter it gives new files plays on from the surahs the phone has until they're on it
 * too (core/Staying.kt). Its catalog is read from any thread; a catalog to take, and who
 * stays through it, are worked out and kept on its own thread, and taken on the main thread.
 */
internal class CatalogStore(context: Context) {
  /** A catalog's JSON, which the screens read too, and the catalog read from it. */
  class Loaded(val json: String, val catalog: Catalog) {
    fun recording(reciter: String, surah: Int) = catalog.reciters.find { it.id == reciter }?.surahs?.get(surah - 1)
  }

  private val assets = context.assets
  /**
   * The catalog last fetched, or shipped, and the surahs each staying reciter has through it, in one file, so the next
   * launch never reads one without the other: `catalog` is its JSON as fetched, to tell a fetch with nothing new, and
   * `staying` the surahs by reciter. Out of backups, as on iOS, beside the surahs it says are on this phone.
   */
  private val kept = File(context.noBackupFilesDir, "catalog.json")

  /** Where the audio and the catalog are served, as the app's manifest says (plugin/index.ts). */
  @Suppress("DEPRECATION")
  val base: String =
    context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData?.getString("BisawtAudioBase")
      ?: error("BisawtAudioBase is missing from the app's manifest")

  /** The surahs' names and ayah counts, which the catalog is checked against. */
  val surahs = parseSurahs(asset("surahs.json"))

  /** The catalog last fetched, which downloads fetch from. */
  @Volatile private var fetched: Loaded

  /** The surahs each staying reciter has, by reciter. */
  @Volatile private var staying: Map<String, JSONArray>

  /**
   * Where a catalog to take is worked out and kept (take), one at a time, each from the one before: the JSON passes that
   * make the catalog played with a staying reciter held the main thread for over a second on an emulator.
   */
  private val worker = Executors.newSingleThreadExecutor { Thread(it, "catalog-take") }
  private val main = Handler(Looper.getMainLooper())

  init {
    val record = runCatching { JSONObject(kept.readText()) }.getOrNull()
    val catalog = record?.optString("catalog")?.let(::read)
    fetched = catalog ?: read(asset("catalog.json"))!!
    val stay = record?.optJSONObject("staying")?.takeIf { catalog != null }
    staying = stay?.let { all -> all.keys().asSequence().associateWith(all::getJSONArray) } ?: emptyMap()
    // Kept from the first launch on, so an app update that ships another catalog plays this one until our storage is
    // reached: a downloaded reciter it gives new files then stays on the ones he has, rather than losing them.
    if (catalog == null) keep(fetched.json, staying)
  }

  /** What the player plays: the fetched catalog, with the surahs each staying reciter has. */
  @Volatile private var loaded = if (staying.isEmpty()) fetched else read(withStaying(fetched.json, staying, surahs)) ?: fetched

  val json: String
    get() = loaded.json

  val catalog: Catalog
    get() = loaded.catalog

  fun fetchedReciter(id: String) = fetched.catalog.reciters.find { it.id == id }

  /** A reciter's surahs as the fetched catalog has them and as the player plays them: what his download keeps. */
  fun recordings(reciter: String): List<SurahAudio> = listOfNotNull(fetchedReciter(reciter), reciter(reciter)).flatMap { it.surahs }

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
   * Takes `next` as the fetched catalog, where each of the `downloaded` reciters it gives files that aren't on the phone
   * (`onPhone`) stays on the surahs he has (core/Staying.kt), once both are kept for the next launch: a launch that read
   * a catalog other than the one played, or nobody staying through it, would have the downloads' tidy-up remove the
   * files the player came to rely on. Worked out and kept on the catalog's own thread, then taken on the main thread,
   * where the player reads it, and `took` runs there; `failed` runs on the catalog's thread if the phone can't keep it.
   */
  fun take(next: Loaded, downloaded: () -> Set<String>, onPhone: (SurahAudio) -> Boolean, failed: () -> Unit, took: Took) =
    worker.execute { if (!taking(next, downloaded(), onPhone, took)) failed() }

  /** A staying reciter takes the fetched surahs once they're all on the phone, or once he isn't downloaded any more (take). */
  fun settle(downloaded: () -> Set<String>, onPhone: (SurahAudio) -> Boolean, took: Took) =
    worker.execute { if (staying.isNotEmpty()) taking(fetched, downloaded(), onPhone, took) }

  /** The take, on the catalog's own thread; says whether it took anything new. */
  private fun taking(next: Loaded, downloaded: Set<String>, onPhone: (SurahAudio) -> Boolean, took: Took): Boolean {
    val played = loaded
    val ids = staying(downloaded, played.catalog, next.catalog, onPhone)
    if (next === fetched && ids == staying.keys) return false
    // A reciter staying already has the surahs the phone plays.
    val stay = if (ids.isEmpty()) emptyMap() else surahsOf(played.json, ids, surahs)
    val playing = if (stay.isEmpty()) next else read(withStaying(next.json, stay, surahs)) ?: next
    if (!keep(next.json, stay)) return false
    // Between the player's own steps. The next take waits for this one, so it starts from it.
    val take = FutureTask<Unit> {
      fetched = next
      staying = stay
      loaded = playing
      took { reciter, surah -> played.recording(reciter, surah) != playing.recording(reciter, surah) }
    }
    main.post(take)
    take.get()
    return true
  }

  /** Writes the kept file whole or not at all; says which. A full disk leaves it as it was rather than ending the player. */
  private fun keep(catalog: String, staying: Map<String, JSONArray>): Boolean {
    val text = JSONObject().put("catalog", catalog).put("staying", JSONObject(staying)).toString()
    return runCatching { File(kept.path + ".new").apply { writeText(text) }.renameTo(kept) }.getOrDefault(false)
  }

  private fun read(json: String) = runCatching { parseCatalog(json, surahs) }.getOrNull()?.let { Loaded(json, it) }

  private fun asset(name: String) = assets.open(name).use { it.readBytes().decodeToString() }
}
