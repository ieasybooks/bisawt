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
import androidx.media3.datasource.cache.SimpleCache
import com.bisawt.player.core.SurahAudio
import java.io.File

/** Where the player's audio comes from: the surahs kept as they streamed, then our storage. */
internal class Storage(context: Context, changed: () -> Unit) {
  private val database = StandaloneDatabaseProvider(context)
  private val network = DefaultHttpDataSource.Factory()

  /** Every surah played, as it streams, so yesterday's listening works in a tunnel. Past 2 GB the least recently played goes first. */
  private val streamed = SimpleCache(File(context.noBackupFilesDir, "streamed"), Watched(LeastRecentlyUsedCacheEvictor(2L shl 30), changed), database)

  val playing: DataSource.Factory = CacheDataSource.Factory().setCache(streamed).setUpstreamDataSourceFactory(network)

  /** Whether a surah plays with no connection. */
  fun onPhone(audio: SurahAudio) = streamed.isCached(audio.file, 0, audio.bytes)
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
