@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSession.ConnectionResult
import androidx.media3.session.MediaSession.MediaItemsWithStartPosition
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.bisawt.player.core.Catalog
import com.bisawt.player.core.Names
import com.bisawt.player.core.SURAH_COUNT
import com.bisawt.player.core.spoken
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
 * surahs, a surah picked there or asked for by voice, and the two buttons that step by ayah. Media3 calls it on the
 * main thread.
 */
internal class Library(context: Context, private val playback: Playback) : MediaLibrarySession.Callback {
  private val surahSpellings = context.assets.open("surah-spellings.json").use { it.readBytes().decodeToString() }
  private val reciterSpellings = context.assets.open("reciter-spellings.json").use { it.readBytes().decodeToString() }

  /** The names spoken requests are matched against, for the catalog they were made from. */
  private var names: Pair<Catalog, Names>? = null

  private val english
    get() = playback.language.english

  override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): ConnectionResult =
    ConnectionResult.AcceptedResultBuilder(session, controller)
      .setAvailableSessionCommands(ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon().add(STEP_BACK).add(STEP_ON).build())
      .build()

  override fun onCustomCommand(
    session: MediaSession,
    controller: MediaSession.ControllerInfo,
    customCommand: SessionCommand,
    args: Bundle,
  ): ListenableFuture<SessionResult> {
    when (customCommand.customAction) {
      STEP_BACK.customAction -> playback.stepAyah(-1)
      STEP_ON.customAction -> playback.stepAyah(1)
      else -> return Futures.immediateFuture(SessionResult(SessionError.ERROR_NOT_SUPPORTED))
    }
    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
  }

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

  /** A surah picked from the list, or asked for by voice, plays through the rules (SessionPlayer). One that names nothing is refused. */
  override fun onSetMediaItems(
    mediaSession: MediaSession,
    controller: MediaSession.ControllerInfo,
    mediaItems: List<MediaItem>,
    startIndex: Int,
    startPositionMs: Long,
  ): ListenableFuture<MediaItemsWithStartPosition> {
    val asked = mediaItems.firstOrNull()
    val recitation = asked?.let { Recitation.of(it.mediaId) ?: it.requestMetadata.searchQuery?.let(::requested) }
    return if (recitation == null) Futures.immediateFailedFuture(UnsupportedOperationException("nothing to play in $asked"))
    else Futures.immediateFuture(MediaItemsWithStartPosition(listOf(item(recitation)), C.INDEX_UNSET, C.TIME_UNSET))
  }

  // The car's own search, from its search button, finds what the same words spoken would play.
  override fun onSearch(
    session: MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    query: String,
    params: LibraryParams?,
  ): ListenableFuture<LibraryResult<Void>> {
    session.notifySearchResultChanged(browser, query, listOfNotNull(requested(query)).size, params)
    return Futures.immediateFuture(LibraryResult.ofVoid())
  }

  override fun onGetSearchResult(
    session: MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    query: String,
    page: Int,
    pageSize: Int,
    params: LibraryParams?,
  ) = Futures.immediateFuture(LibraryResult.ofItemList(listOfNotNull(requested(query)?.let(::item)), params))

  /**
   * What a spoken request asks to play: the surah and the reciter it names, with the playing reciter for a surah alone
   * and the surah in hand for a reciter alone. Nothing said plays on ("Play Bisawt"); something said that names neither
   * asks for nothing.
   */
  private fun requested(query: String): Recitation? {
    val (surah, reciter) = spoken(query, names())
    if (query.isNotBlank() && surah == null && reciter == null) return null
    return Recitation(reciter ?: playback.state.reciter, surah ?: playback.state.surah)
  }

  private fun names(): Names {
    val catalog = playback.catalog.catalog
    return names?.takeIf { it.first === catalog }?.second
      ?: Names(playback.catalog.surahs, catalog.reciters, surahSpellings, reciterSpellings).also { names = catalog to it }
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

    private val STEP_BACK = SessionCommand("com.bisawt.player.STEP_AYAH_BACK", Bundle.EMPTY)
    private val STEP_ON = SessionCommand("com.bisawt.player.STEP_AYAH_ON", Bundle.EMPTY)

    /**
     * The two buttons that step back and on by ayah, beside next and previous, which move by surah. Android Auto shows
     * the session's own, which the phone's media controls show too.
     */
    fun buttons(english: Boolean) =
      listOf(
        CommandButton.Builder(CommandButton.ICON_SKIP_BACK)
          .setDisplayName(if (english) "Previous ayah" else "الآية السابقة")
          .setSessionCommand(STEP_BACK)
          .setSlots(CommandButton.SLOT_OVERFLOW)
          .build(),
        CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
          .setDisplayName(if (english) "Next ayah" else "الآية التالية")
          .setSessionCommand(STEP_ON)
          .setSlots(CommandButton.SLOT_OVERFLOW)
          .build(),
      )
  }
}
