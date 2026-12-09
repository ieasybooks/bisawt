@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.Cache
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheEvictor
import androidx.media3.datasource.cache.CacheSpan
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.NoOpCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import com.bisawt.player.core.SurahAudio
import java.io.File

/** Where the player's audio comes from: downloads, the surahs kept as they streamed, then our storage. */
internal class Storage(context: Context, changed: () -> Unit) {
  val database = StandaloneDatabaseProvider(context)
  private val network = DefaultHttpDataSource.Factory()

  /**
   * Every surah played, as it streams, so yesterday's listening works in a tunnel. Past 2 GB the least recently played
   * goes first: 2,000,000,000 bytes, as the phone's storage settings count them, and as iOS keeps.
   */
  private val streamed = SimpleCache(File(context.noBackupFilesDir, "streamed"), Watched(LeastRecentlyUsedCacheEvictor(2_000_000_000), changed), database)

  /** Downloaded reciters, which stay until they're removed. */
  val downloaded = SimpleCache(File(context.noBackupFilesDir, "downloaded"), NoOpCacheEvictor(), database)

  val playing: DataSource.Factory =
    CacheDataSource.Factory()
      .setCache(downloaded)
      .setCacheWriteDataSinkFactory(null)
      .setUpstreamDataSourceFactory(CacheDataSource.Factory().setCache(streamed).setUpstreamDataSourceFactory(network))

  /** What downloads fetch through: a surah already kept from streaming isn't fetched again. */
  val downloading: DataSource.Factory =
    CacheDataSource.Factory().setCache(streamed).setCacheWriteDataSinkFactory(null).setUpstreamDataSourceFactory(network)

  /** Whether a surah plays with no connection. */
  fun onPhone(audio: SurahAudio) = downloaded.isCached(audio.file, 0, audio.bytes) || streamed.isCached(audio.file, 0, audio.bytes)
}

/** Says when a surah may have come onto the phone, or left it. */
private class Watched(private val evictor: CacheEvictor, private val changed: () -> Unit) : CacheEvictor by evictor {
  override fun onSpanAdded(cache: Cache, span: CacheSpan) {
    evictor.onSpanAdded(cache, span)
    changed()
  }

  override fun onSpanRemoved(cache: Cache, span: CacheSpan) {
    evictor.onSpanRemoved(cache, span)
    changed()
  }
}
