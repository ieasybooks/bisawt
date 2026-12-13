@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.PlaceholderDataSource
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.cache.Cache
import androidx.media3.datasource.cache.CacheDataSink
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheEvictor
import androidx.media3.datasource.cache.CacheSpan
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.ContentMetadata
import androidx.media3.datasource.cache.ContentMetadataMutations
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.NoOpCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import com.bisawt.player.core.PIECE
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.startsFrom
import java.io.File
import java.security.MessageDigest

/** Where the player's audio comes from: downloads, the surahs kept as they streamed, then our storage. */
internal class Storage(context: Context, changed: () -> Unit) {
  val database = StandaloneDatabaseProvider(context)
  private val network = DefaultHttpDataSource.Factory()

  /**
   * Every surah played, filled in as it plays (Filler.kt), so yesterday's listening works in a tunnel. Past 2 GB the
   * least recently played goes first: 2,000,000,000 bytes, as the phone's storage settings count them, and as iOS keeps.
   */
  val streamed = SimpleCache(File(context.noBackupFilesDir, "streamed"), Watched(LeastRecentlyUsedCacheEvictor(2_000_000_000), changed), database)

  /** Downloaded reciters, which stay until they're removed. */
  val downloaded = SimpleCache(File(context.noBackupFilesDir, "downloaded"), NoOpCacheEvictor(), database)

  /** The surahs played, as the player reads them: it waits for the part the filler is writing, rather than fetch it too. */
  private val streaming: DataSource.Factory =
    CacheDataSource.Factory().setCache(streamed).setCacheWriteDataSinkFactory(null).setFlags(CacheDataSource.FLAG_BLOCK_ON_CACHE).setUpstreamDataSourceFactory(network)

  /**
   * What the player reads, and never writes: the filler fetches the surah played, and the player waits for the part
   * it's writing, rather than fetch it too, and streams only where it isn't. A download is read only once it's checked
   * (Downloads.check); until then the surah plays as if it weren't downloaded, so bytes that came down wrong never play.
   */
  val playing =
    DataSource.Factory {
      val downloads = CacheDataSource.Factory().setCache(downloaded).setCacheWriteDataSinkFactory(null).setUpstreamDataSourceFactory(streaming)
      Checked(downloads.createDataSource(), streaming.createDataSource()) { file -> checked(file) }
    }

  /** What fills a surah in, a piece at a time. */
  val filling: CacheDataSource.Factory =
    CacheDataSource.Factory()
      .setCache(streamed)
      .setCacheWriteDataSinkFactory(CacheDataSink.Factory().setCache(streamed).setFragmentSize(PIECE))
      .setUpstreamDataSourceFactory(network)

  /** What downloads fetch through: a surah already kept from streaming isn't fetched again. */
  val downloading: DataSource.Factory =
    CacheDataSource.Factory().setCache(streamed).setCacheWriteDataSinkFactory(null).setUpstreamDataSourceFactory(network)

  /** Downloaded surahs, read from the phone only. */
  private val fromDownloads: DataSource.Factory =
    CacheDataSource.Factory().setCache(downloaded).setCacheWriteDataSinkFactory(null).setUpstreamDataSourceFactory(PlaceholderDataSource.FACTORY)

  /**
   * Keeps a surah's length as the catalog gives it where the player reads it, before it reads: in the surahs played, and
   * in its download if any of it is there (keepLength).
   */
  fun keepLength(audio: SurahAudio) {
    keepLength(streamed, audio)
    if (downloaded.getCachedBytes(audio.file, 0, audio.bytes) > 0) keepLength(downloaded, audio)
  }

  /** Whether a surah is whole on the phone, downloaded and checked or kept as it streamed: as the player reads it. */
  fun onPhone(audio: SurahAudio) = (checked(audio) && downloaded.isCached(audio.file, 0, audio.bytes)) || streamed.isCached(audio.file, 0, audio.bytes)

  /** Whether a surah can start at `ms` with no connection from the part of it that came, though it isn't whole on the phone. */
  fun startsOnPhone(audio: SurahAudio, ms: Long): Boolean {
    val download = checked(audio)
    return startsFrom(audio, ms) { from, length -> (download && downloaded.isCached(audio.file, from, length)) || streamed.isCached(audio.file, from, length) }
  }

  /** A downloaded surah's checksum, to hold against the catalog's. Blocks. */
  fun downloadedSha256(audio: SurahAudio): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val source = fromDownloads.createDataSource()
    try {
      source.open(spec(audio))
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val read = source.read(buffer, 0, buffer.size)
        if (read == C.RESULT_END_OF_INPUT) break
        digest.update(buffer, 0, read)
      }
    } finally {
      source.close()
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  /**
   * Marks a downloaded surah as checked against the catalog's checksum, in the cache's own index, which goes with its
   * bytes; says whether it did, which it doesn't if they went while it was checked. Blocks, and throws when the phone
   * can't write the index.
   */
  fun markChecked(audio: SurahAudio): Boolean {
    if (!downloaded.isCached(audio.file, 0, audio.bytes)) return false
    downloaded.applyContentMetadataMutations(audio.file, ContentMetadataMutations().set(CHECKED, audio.sha256))
    return true
  }

  /** Whether a downloaded surah was checked against the catalog's checksum. */
  fun checked(audio: SurahAudio) = downloaded.getContentMetadata(audio.file).get(CHECKED, null as String?) == audio.sha256

  /**
   * Whether a download was checked, by its file: marked only once its bytes matched the catalog's checksum, and a file
   * never takes other bytes.
   */
  private fun checked(file: String) = downloaded.getContentMetadata(file).get(CHECKED, null as String?) != null

  /**
   * Copies a downloaded surah into the surahs played, where it goes in its turn, if it was checked: the player reads the
   * surahs played with no check, so bytes that came down wrong never go there. Says whether it did. Blocks.
   */
  fun keepDownloaded(audio: SurahAudio): Boolean {
    if (!checked(audio)) return false
    CacheWriter(CacheDataSource.Factory().setCache(streamed).setUpstreamDataSourceFactory(fromDownloads).createDataSource(), spec(audio), null, null)
      .cache()
    return true
  }

  /** Drops what streamed of a surah, which a download would otherwise copy rather than fetch. */
  fun forgetStreamed(audio: SurahAudio) = streamed.removeResource(audio.file)

  private fun spec(audio: SurahAudio) = DataSpec.Builder().setUri(Uri.parse(audio.file)).setKey(audio.file).build()

  private companion object {
    /** The checksum a downloaded surah was found to have. */
    const val CHECKED = "bisawt-checked-sha256"
  }
}

/** Reads a surah's file from `download` once `checked` says it was checked, and from `stream` until then. */
private class Checked(private val download: DataSource, private val stream: DataSource, private val checked: (String) -> Boolean) : DataSource {
  private var reading: DataSource? = null

  override fun addTransferListener(transferListener: TransferListener) {
    download.addTransferListener(transferListener)
    stream.addTransferListener(transferListener)
  }

  override fun open(dataSpec: DataSpec): Long {
    val source = if (dataSpec.key?.let(checked) == true) download else stream
    reading = source
    return source.open(dataSpec)
  }

  override fun read(buffer: ByteArray, offset: Int, length: Int) = reading!!.read(buffer, offset, length)

  override fun getUri(): Uri? = reading?.uri

  override fun getResponseHeaders(): Map<String, List<String>> = reading?.responseHeaders ?: emptyMap()

  override fun close() {
    try {
      reading?.close()
    } finally {
      reading = null
    }
  }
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

/**
 * Keeps a surah's length in `cache` as the catalog gives it. The player reads it there, and with none, reading pieces
 * the phone keeps, plays the surah as if live: no place to show, and a seek goes to its start. The cache can lose it:
 * reading a surah it holds no piece of yet drops the surah from it, its length too, so a fill that had just written
 * the length can go on to keep the whole surah with none, and no fill runs for a whole surah again.
 */
private fun keepLength(cache: Cache, audio: SurahAudio) {
  if (ContentMetadata.getContentLength(cache.getContentMetadata(audio.file)) != audio.bytes)
    cache.applyContentMetadataMutations(audio.file, ContentMetadataMutations.setContentLength(ContentMetadataMutations(), audio.bytes))
}

/** The player's settings, in one file whose keys each class names: the place (Playback), the favourites, the language and the downloads' own. */
internal fun settings(context: Context) = context.getSharedPreferences("bisawt-player", Context.MODE_PRIVATE)
