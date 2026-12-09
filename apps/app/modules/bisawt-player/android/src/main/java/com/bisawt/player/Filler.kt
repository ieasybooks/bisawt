@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.ContentMetadataMutations
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.byteAt
import com.bisawt.player.core.reaches
import java.io.IOException
import java.util.concurrent.Executors
import kotlin.math.max

/**
 * Fills in the rest of a surah once it plays, from where it plays to its end and then what comes
 * before, so the whole file is kept with the surahs played, as on iOS: yesterday's listening works
 * in a tunnel, and a surah counts as on the phone only once it's whole. It goes on while the surah
 * is paused, on mobile data too, as streaming does, and stops when the surah is left. After a lost
 * connection the player asks again once it's back. Lives on the main thread, and fills on a thread
 * of its own.
 */
internal class Filler(private val storage: Storage, private val catalog: CatalogStore) {
  private val thread = Executors.newSingleThreadExecutor()
  private var job: Job? = null

  /** Fills in `audio`, playing from `ms`, unless it's on the phone. A fill of it under way goes on if it's near there. */
  fun fill(audio: SurahAudio, ms: Long) {
    if (storage.onPhone(audio)) return stop()
    val at = byteAt(audio, ms)
    job?.let { if (it.audio == audio && !it.done && reaches(it.from, it.filled(), at)) return }
    stop()
    job = Job(audio, at).also(thread::execute)
  }

  /** The player moved in its surah, or the connection came back: the fill goes on, from there if it must. */
  fun follow(ms: Long) {
    job?.let { fill(it.audio, ms) }
  }

  fun stop() {
    job?.cancel()
    job = null
  }

  private inner class Job(val audio: SurahAudio, val from: Long) : Runnable {
    @Volatile var done = false
    @Volatile private var cancelled = false
    @Volatile private var writer: CacheWriter? = null

    /** Up to where the file is in, from `from`. */
    fun filled() = from + max(0, storage.streamed.getCachedLength(audio.file, from, audio.bytes - from))

    override fun run() {
      try {
        // The player reads the file's length from the cache, and can't seek in a file of no known length.
        storage.streamed.applyContentMetadataMutations(audio.file, ContentMetadataMutations.setContentLength(ContentMetadataMutations(), audio.bytes))
        for ((start, length) in listOf(from to audio.bytes - from, 0L to from)) {
          if (length == 0L) continue
          val spec =
            DataSpec.Builder()
              .setUri(Uri.parse("${catalog.base}/${audio.file}"))
              .setKey(audio.file)
              .setPosition(start)
              .setLength(length)
              // Written in pieces the player can read as each is done, rather than in one at the end.
              .setFlags(DataSpec.FLAG_ALLOW_CACHE_FRAGMENTATION)
              .build()
          val next = CacheWriter(storage.filling.createDataSource(), spec, null, null)
          writer = next
          if (cancelled) return
          next.cache()
        }
      } catch (e: IOException) {
        // Stopped, or the connection is lost.
      } finally {
        done = true
      }
    }

    fun cancel() {
      cancelled = true
      writer?.cancel()
    }
  }
}
