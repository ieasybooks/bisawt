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
import androidx.media3.session.MediaConstants
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSession.ConnectionResult
import androidx.media3.session.MediaSession.MediaItemsWithStartPosition
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.bisawt.player.core.CarLists
import com.bisawt.player.core.CarRow
import com.bisawt.player.core.CarSection
import com.bisawt.player.core.Catalog
import com.bisawt.player.core.Names
import com.bisawt.player.core.Recitation
import com.bisawt.player.core.SURAH_COUNT
import com.bisawt.player.core.Shelf
import com.bisawt.player.core.Words
import com.bisawt.player.core.carList
import com.bisawt.player.core.needsConnection
import com.bisawt.player.core.spoken
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.text.Collator
import java.util.Locale

/** The recitation a car's row plays, by its media ID, "<reciter>/<surah>" (core/Car.kt), or null for one that opens a list. */
internal fun recitationOf(id: String): Recitation? {
  val (reciter, surah) = id.split('/').takeIf { it.size == 2 } ?: return null
  return surah.toIntOrNull()?.takeIf { it in 1..SURAH_COUNT }?.let { Recitation(it, reciter) }
}

/**
 * What Android Auto browses and asks for, answered by the player with no JavaScript running: the car's lists, made by
 * core/Car.kt as CarPlay's are, a surah picked there or asked for by voice, and the two buttons that step by ayah.
 * Media3 calls it on the main thread.
 */
internal class Library(context: Context, private val playback: Playback) : MediaLibrarySession.Callback {
  private val surahSpellings = context.assets.open("surah-spellings.json").use { it.readBytes().decodeToString() }
  private val reciterSpellings = context.assets.open("reciter-spellings.json").use { it.readBytes().decodeToString() }

  /** Marks the row in hand, as CarPlay marks it with its own: Android Auto marks none, and leaves a resource's URI undrawn. */
  private val playing = context.resources.openRawResource(R.drawable.bisawt_playing).use { it.readBytes() }

  /** The names spoken requests are matched against, for the catalog they were made from. */
  private var names: Pair<Catalog, Names>? = null

  private val english
    get() = playback.language.english

  override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): ConnectionResult =
    ConnectionResult.AcceptedResultBuilder(session)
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

  // Lists of rows, not Android Auto's grid of pictures, as CarPlay lists them.
  override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?) =
    Futures.immediateFuture(
      LibraryResult.ofItem(root(), LibraryParams.Builder().setExtras(LISTS).build())
    )

  // Android Auto shows the root's rows as tabs.
  override fun onGetChildren(
    session: MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    parentId: String,
    page: Int,
    pageSize: Int,
    params: LibraryParams?,
  ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
    val sections = list(parentId) ?: return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
    val items = sections.flatMap { section -> section.rows.map { item(it, section.title) } }
    val shown = if (pageSize in 1 until items.size) items.drop(page * pageSize).take(pageSize) else items
    return Futures.immediateFuture(LibraryResult.ofItemList(shown, params))
  }

  // A list too, by its row in the list above it, in the language it was listed in: Media3 takes a car's subscription to
  // a list, which tells the car when its rows change, only when the list's own item is browsable.
  override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> {
    val listedIn = mediaId.substringAfter(LISTED_IN, "").let { if (it.isEmpty()) "" else LISTED_IN + it }
    val listed =
      listOf(CarLists.ROOT, CarLists.SURAHS, CarLists.RECITERS).flatMap { list(it + listedIn).orEmpty() }.flatMap { it.rows }.firstOrNull { it.id == mediaId }
    val item = if (mediaId == CarLists.ROOT) root() else listed?.let { item(it) } ?: recitationOf(mediaId)?.let(::item)
    return Futures.immediateFuture(item?.let { LibraryResult.ofItem(it, null) } ?: LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
  }

  /**
   * A surah picked from a list, or asked for by voice, plays through the rules (SessionPlayer). One that names nothing
   * is refused; one that can't play now is refused saying why, as the phone's dial says it.
   */
  override fun onSetMediaItems(
    mediaSession: MediaSession,
    controller: MediaSession.ControllerInfo,
    mediaItems: List<MediaItem>,
    startIndex: Int,
    startPositionMs: Long,
  ): ListenableFuture<MediaItemsWithStartPosition> {
    val asked = mediaItems.firstOrNull()
    val recitation =
      asked?.let { recitationOf(it.mediaId) ?: it.requestMetadata.searchQuery?.let(::requested) }
        ?: return Futures.immediateFailedFuture(UnsupportedOperationException("nothing to play in $asked"))
    if (!playback.playable(recitation.reciter, recitation.surah)) {
      val why = needsConnection(playback.catalog.surahs[recitation.surah - 1], english, playback.language.words)
      mediaSession.sendError(SessionError(SessionError.ERROR_IO, why))
      return Futures.immediateFailedFuture(UnsupportedOperationException(why))
    }
    return Futures.immediateFuture(MediaItemsWithStartPosition(listOf(item(recitation)), C.INDEX_UNSET, C.TIME_UNSET))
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
   * Every list the car can browse, which the service tells it of when they change: each group in both languages, and no
   * more groups of reciters than reciters.
   */
  fun browsable(): List<String> {
    val groups =
      (1..SURAH_COUNT step CarLists.GROUP_SIZE).map { CarLists.GROUP + it } +
        (1..playback.catalog.catalog.reciters.size).map { CarLists.RECITER_GROUP + it }
    return listOf(CarLists.ROOT, CarLists.RECENT, CarLists.SURAHS, CarLists.RECITERS) + groups.flatMap { listOf("$it${LISTED_IN}ar", "$it${LISTED_IN}en") }
  }

  /**
   * The list the car browses by `id`, as the player has things now; null where `id` names none. Android Auto titles a
   * list it opens with the title of its row, once, so a group's id carries the language it was listed in, and a group
   * open when the language changes stays in it until it's left, rather than show the new language's rows, or a group of
   * reciters another group's, under the old title.
   */
  fun list(id: String): List<CarSection>? {
    val english = id.substringAfter(LISTED_IN, "").ifEmpty { null }?.let { it == "en" } ?: this.english
    val lang = if (english) "en" else "ar"
    val collator = Collator.getInstance(Locale.forLanguageTag(lang))
    val shelf =
      Shelf(
        english,
        playback.language.words,
        playback.state,
        playback.favourites.list,
        playback.catalog.catalog.reciters,
        playback.catalog.surahs,
        playback::playable,
      ) { a, b ->
        collator.compare(a, b)
      }
    val group = { row: CarRow -> row.id.startsWith(CarLists.GROUP) || row.id.startsWith(CarLists.RECITER_GROUP) }
    return carList(id.substringBefore(LISTED_IN), shelf)?.map { section ->
      section.copy(rows = section.rows.map { if (group(it)) it.copy(id = it.id + LISTED_IN + lang) else it })
    }
  }

  /**
   * What a spoken request asks to play: the surah and the reciter it names, with the playing reciter for a surah alone
   * and the surah in hand for a reciter alone. Nothing said plays on ("Play Bisawt"); something said that names neither
   * asks for nothing.
   */
  private fun requested(query: String): Recitation? {
    val (surah, reciter) = spoken(query, names())
    if (query.isNotBlank() && surah == null && reciter == null) return null
    return Recitation(surah ?: playback.state.surah, reciter ?: playback.state.reciter)
  }

  private fun names(): Names {
    val catalog = playback.catalog.catalog
    return names?.takeIf { it.first === catalog }?.second
      ?: Names(playback.catalog.surahs, catalog.reciters, surahSpellings, reciterSpellings).also { names = catalog to it }
  }

  /**
   * A row as a media item. Android Auto opens one it can't play as a list, so one that can't play now plays, and
   * picking it says why (onSetMediaItems). Its section's title is the group Android Auto shows it under, and the one in
   * hand carries the mark of it.
   */
  private fun item(row: CarRow, section: String? = null): MediaItem =
    MediaItem.Builder()
      .setMediaId(row.id)
      .setMediaMetadata(
        MediaMetadata.Builder()
          .setTitle(row.title)
          .setSubtitle(row.detail)
          .setArtworkData(if (row.current) playing else null, MediaMetadata.PICTURE_TYPE_OTHER)
          .setIsBrowsable(row.plays == null)
          .setIsPlayable(row.plays != null)
          .setMediaType(if (row.plays == null) MediaMetadata.MEDIA_TYPE_FOLDER_MIXED else MediaMetadata.MEDIA_TYPE_MUSIC)
          .setExtras(section?.let { Bundle().apply { putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, it) } })
          .build()
      )
      .build()

  /** A recitation asked for by voice or by ID: the surah's name, and the reciter's, in the app's language. */
  private fun item(recitation: Recitation): MediaItem {
    val surah = playback.catalog.surahs[recitation.surah - 1]
    val reciter = playback.catalog.reciter(recitation.reciter)?.name
    return MediaItem.Builder()
      .setMediaId("${recitation.reciter}/${recitation.surah}")
      .setMediaMetadata(
        MediaMetadata.Builder()
          .setTitle(if (english) surah.en else surah.ar)
          .setSubtitle(if (english) reciter?.en else reciter?.ar)
          .setIsBrowsable(false)
          .setIsPlayable(true)
          .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
          .build()
      )
      .build()
  }

  private fun root() = item(CarRow(CarLists.ROOT, playback.language.words.say("appName", english), null, enabled = true, current = false, plays = null))

  companion object {
    private val LISTS =
      Bundle().apply {
        putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
        putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM)
      }

    /** Between a group's id and the language it was listed in: surahs:11@en. */
    private const val LISTED_IN = "@"

    private val STEP_BACK = SessionCommand("com.bisawt.player.STEP_AYAH_BACK", Bundle.EMPTY)
    private val STEP_ON = SessionCommand("com.bisawt.player.STEP_AYAH_ON", Bundle.EMPTY)

    /**
     * The two buttons that step back and on by ayah, beside next and previous, which move by surah, in the overflow
     * slots, so they never take next and previous's places.
     */
    fun buttons(words: Words, english: Boolean) =
      listOf(
        CommandButton.Builder(CommandButton.ICON_SKIP_BACK)
          .setDisplayName(words.say("previousAyah", english))
          .setSessionCommand(STEP_BACK)
          .setSlots(CommandButton.SLOT_OVERFLOW)
          .build(),
        CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD)
          .setDisplayName(words.say("nextAyah", english))
          .setSessionCommand(STEP_ON)
          .setSlots(CommandButton.SLOT_OVERFLOW)
          .build(),
      )
  }
}
