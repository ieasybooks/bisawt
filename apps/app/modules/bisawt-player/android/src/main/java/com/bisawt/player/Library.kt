@file:OptIn(UnstableApi::class)

package com.bisawt.player

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSession.MediaItemsWithStartPosition
import androidx.media3.session.SessionError
import com.bisawt.player.core.SURAH_COUNT
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/** A surah in a reciter's voice: what the car lists and plays, by its media ID. */
internal data class Recitation(val reciter: String, val surah: Int) {
  val id
    get() = "$reciter/$surah"

  companion object {
    /** The recitation a media ID names, or null when it names none, as a folder doesn't. */
    fun of(id: String): Recitation? {
      val (reciter, surah) = id.split('/').takeIf { it.size == 2 } ?: return null
      return surah.toIntOrNull()?.takeIf { it in 1..SURAH_COUNT }?.let { Recitation(reciter, it) }
    }
  }
}

/**
 * What Android Auto browses and asks for, answered by the player with no JavaScript running: the playing reciter's
 * surahs, and a surah picked there. Media3 calls it on the main thread.
 */
internal class Library(private val playback: Playback) : MediaLibrarySession.Callback {
  private val english
    get() = playback.language.english

  override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?) =
    Futures.immediateFuture(LibraryResult.ofItem(folder(ROOT, if (english) "Bisawt" else "بصوت"), params))

  // Android Auto shows the root's folders as tabs: for now one, the surahs.
  override fun onGetChildren(
    session: MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    parentId: String,
    page: Int,
    pageSize: Int,
    params: LibraryParams?,
  ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
    val items =
      when (parentId) {
        ROOT -> listOf(folder(SURAHS, if (english) "Surahs" else "السور"))
        SURAHS -> (1..SURAH_COUNT).map { item(Recitation(playback.state.reciter, it)) }
        else -> return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
      }
    val shown = if (pageSize in 1 until items.size) items.drop(page * pageSize).take(pageSize) else items
    return Futures.immediateFuture(LibraryResult.ofItemList(shown, params))
  }

  override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String) =
    Futures.immediateFuture(Recitation.of(mediaId)?.let { LibraryResult.ofItem(item(it), null) } ?: LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))

  /** A surah picked from the list plays through the rules (SessionPlayer). Anything else is refused. */
  override fun onSetMediaItems(
    mediaSession: MediaSession,
    controller: MediaSession.ControllerInfo,
    mediaItems: List<MediaItem>,
    startIndex: Int,
    startPositionMs: Long,
  ): ListenableFuture<MediaItemsWithStartPosition> {
    val asked = mediaItems.firstOrNull()
    val recitation = asked?.let { Recitation.of(it.mediaId) }
    return if (recitation == null) Futures.immediateFailedFuture(UnsupportedOperationException("nothing to play in $asked"))
    else Futures.immediateFuture(MediaItemsWithStartPosition(listOf(item(recitation)), C.INDEX_UNSET, C.TIME_UNSET))
  }

  /** A recitation as the car lists it: the surah's name, and the reciter's, in the app's language. */
  private fun item(recitation: Recitation): MediaItem {
    val surah = playback.catalog.surahs[recitation.surah - 1]
    val reciter = playback.catalog.reciter(recitation.reciter)?.name
    return MediaItem.Builder()
      .setMediaId(recitation.id)
      .setMediaMetadata(
        MediaMetadata.Builder()
          .setTitle(if (english) surah.en else surah.ar)
          .setArtist(if (english) reciter?.en else reciter?.ar)
          .setIsBrowsable(false)
          .setIsPlayable(true)
          .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
          .build()
      )
      .build()
  }

  private fun folder(id: String, title: String) =
    MediaItem.Builder()
      .setMediaId(id)
      .setMediaMetadata(
        MediaMetadata.Builder().setTitle(title).setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED).build()
      )
      .build()

  companion object {
    private const val ROOT = "root"
    const val SURAHS = "surahs"
  }
}
