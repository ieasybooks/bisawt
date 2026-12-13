@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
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
import com.bisawt.player.core.Browsing
import com.bisawt.player.core.CONTROLS
import com.bisawt.player.core.CarLists
import com.bisawt.player.core.CarRow
import com.bisawt.player.core.CarSection
import com.bisawt.player.core.Catalog
import com.bisawt.player.core.Names
import com.bisawt.player.core.Recitation
import com.bisawt.player.core.Shelf
import com.bisawt.player.core.Words
import com.bisawt.player.core.asked
import com.bisawt.player.core.browsing
import com.bisawt.player.core.carList
import com.bisawt.player.core.id
import com.bisawt.player.core.needsConnection
import com.bisawt.player.core.recitationOf
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import java.text.Collator
import java.util.Locale

/**
 * What Android Auto browses and asks for, answered by the player with no JavaScript running: the car's lists, made by
 * core/Car.kt as CarPlay's are, a surah picked there or asked for by voice, and the two buttons that step by ayah.
 * Media3 calls it on the main thread.
 */
internal class Library(context: Context, private val playback: Playback) : MediaLibrarySession.Callback {
  private val packages = context.packageManager
  private val surahSpellings = context.assets.open("surah-spellings.json").use { it.readBytes().decodeToString() }
  private val reciterSpellings = context.assets.open("reciter-spellings.json").use { it.readBytes().decodeToString() }

  /** Marks the row in hand, as CarPlay marks it with its own: Android Auto marks none, and leaves a resource's URI undrawn. */
  private val playing = context.resources.openRawResource(R.drawable.bisawt_playing).use { it.readBytes() }

  /** The names spoken requests are matched against, for the catalog they were made from. */
  private var names: Pair<Catalog, Names>? = null

  /** The lists cars have subscribed to, by id, with the rows they last heard of (tell). */
  private val held = HashMap<String, List<CarSection>?>()

  /**
   * The tabs the root has just added, as Recent once it has a surah, which cars are told of once more at the next change
   * after they subscribe: Android Auto, rebuilding its tabs, shows the one it adds as empty though it was given its rows.
   */
  private val added = HashSet<String>()

  /** Whether the session shows a refusal as the player's error (onSetMediaItems), until the next pick or play. */
  private var refused = false

  private val english
    get() = playback.language.english

  /**
   * Every app that connects works the controls of what plays, and the ayah buttons, which move through it as next and
   * previous do, and does as much more as core/Browsing.kt says.
   */
  override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): ConnectionResult {
    val car = session.isAutoCompanionController(controller) || session.isAutomotiveController(controller)
    // The package is the app's once Media3 or Android has checked it against the app that called, or once it's one of
    // the packages of the uid that called, which Android gives and no app chooses. Through the platform's session an app
    // names its package itself before Android 13, and before Android 9 Media3 has no uid for it.
    val known = controller.isPackageNameVerified || packages.getPackagesForUid(controller.uid)?.contains(controller.packageName) == true
    val (commands, player) =
      when (browsing(controller.isTrusted, session.isMediaNotificationController(controller), car, known)) {
        Browsing.Everything -> ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS to ConnectionResult.DEFAULT_PLAYER_COMMANDS
        // The root only names the app (onGetLibraryRoot). Media3 refuses a list, an item or a search without its
        // command, and a media ID or a spoken request (onSetMediaItems) without the player's to set what plays.
        Browsing.Root ->
          ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon().add(SessionCommand.COMMAND_CODE_LIBRARY_GET_LIBRARY_ROOT).build() to
            Player.Commands.Builder().addAll(*CONTROLS.toIntArray()).build()
      }
    return ConnectionResult.AcceptedResultBuilder(session, controller)
      .setAvailableSessionCommands(commands.buildUpon().add(STEP_BACK).add(STEP_ON).build())
      .setAvailablePlayerCommands(player)
      .build()
  }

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
      LibraryResult.ofItem(root(session.isAutoCompanionController(browser)), LibraryParams.Builder().setExtras(LISTS).build())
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
    val car = session.isAutoCompanionController(browser)
    val items = sections.flatMap { section -> section.rows.map { item(it, car, section.title) } }
    val shown = items.drop(minOf(page.toLong() * pageSize, items.size.toLong()).toInt()).take(pageSize)
    return Futures.immediateFuture(LibraryResult.ofItemList(shown, params))
  }

  // A recitation, or a list by its row in the list above it, in the language it was listed in: Media3 takes a car's
  // subscription to a list, which tells the car when its rows change, only when the list's own item is browsable.
  override fun onGetItem(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, mediaId: String): ListenableFuture<LibraryResult<MediaItem>> {
    val listedIn = mediaId.substringAfter(LISTED_IN, "").let { if (it.isEmpty()) "" else LISTED_IN + it }
    val opens = { listOf(CarLists.ROOT, CarLists.SURAHS, CarLists.RECITERS).flatMap { list(it + listedIn).orEmpty() }.flatMap { it.rows }.firstOrNull { it.id == mediaId } }
    val car = session.isAutoCompanionController(browser)
    val item = if (mediaId == CarLists.ROOT) root(car) else recitationOf(mediaId)?.let { item(it, car) } ?: opens()?.let { item(it, car) }
    return Futures.immediateFuture(item?.let { LibraryResult.ofItem(it, null) } ?: LibraryResult.ofError(SessionError.ERROR_BAD_VALUE))
  }

  override fun onSubscribe(
    session: MediaLibrarySession,
    browser: MediaSession.ControllerInfo,
    parentId: String,
    params: LibraryParams?,
  ): ListenableFuture<LibraryResult<Void>> {
    // A list another car holds keeps the rows it last heard of, so a change it hasn't heard of yet still reaches it.
    held.getOrPut(parentId) { list(parentId) }
    return super.onSubscribe(session, browser, parentId, params)
  }

  /**
   * Tells the cars of each list they hold whose rows changed since they last heard, and forgets a list no car holds any
   * more. The player tells of a change at every ayah and every tick of a download, which most lists don't show, and with
   * no car holding a list, none is worked out.
   */
  fun tell(session: MediaLibrarySession) {
    if (refused && session.player.playbackState != Player.STATE_IDLE) refuse(session, null)
    for ((id, rows) in held.entries.toList()) {
      if (session.getSubscribedControllers(id).isEmpty()) {
        held.remove(id)
        continue
      }
      val now = list(id)
      if (now != rows || added.remove(id)) {
        if (id == CarLists.ROOT) added += ids(now) - ids(rows)
        held[id] = now
        session.notifyChildrenChanged(id, now?.sumOf { it.rows.size } ?: 0, null)
      }
    }
  }

  /**
   * A surah picked from a list, or asked for by voice, plays through the rules (SessionPlayer). One that names nothing
   * the catalog has, as a row kept from before a refresh, is refused; one that can't play now is refused saying why, as
   * the phone's dial says it. Android Auto shows a refusal as a passing note over its Now Playing, which, with nothing
   * loaded yet, as just after the app starts, is its "Getting your selection…", left spinning once the note goes; so
   * then it is the player's error, which Android Auto shows alone, until the next pick or play.
   */
  override fun onSetMediaItems(
    mediaSession: MediaSession,
    controller: MediaSession.ControllerInfo,
    mediaItems: List<MediaItem>,
    startIndex: Int,
    startPositionMs: Long,
  ): ListenableFuture<MediaItemsWithStartPosition> {
    if (refused) refuse(mediaSession, null)
    val picked = mediaItems.firstOrNull()
    val recitation =
      picked?.let { recitationOf(it.mediaId) ?: it.requestMetadata.searchQuery?.let(::requested) }?.takeIf { playback.catalog.reciter(it.reciter) != null }
        ?: return Futures.immediateFailedFuture(UnsupportedOperationException("nothing to play in $picked"))
    if (!playback.playable(recitation.reciter, recitation.surah)) {
      val why = needsConnection(playback.catalog.surahs[recitation.surah - 1], english, playback.language.words)
      if (mediaSession.player.playbackState == Player.STATE_IDLE) refuse(mediaSession, why)
      else mediaSession.sendError(SessionError(SessionError.ERROR_IO, why))
      return Futures.immediateFailedFuture(UnsupportedOperationException(why))
    }
    return Futures.immediateFuture(MediaItemsWithStartPosition(listOf(item(recitation, car = false)), C.INDEX_UNSET, C.TIME_UNSET))
  }

  /** Shows `why` as the player's error, or, for null, the player's own state again. */
  private fun refuse(session: MediaSession, why: String?) {
    session.setPlaybackException(why?.let { PlaybackException(it, null, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED) })
    refused = why != null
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
  ) = Futures.immediateFuture(LibraryResult.ofItemList(listOfNotNull(requested(query)?.let { item(it, session.isAutoCompanionController(browser)) }), params))

  /**
   * The list the car browses by `id`, as the player has things now; null where `id` names none. Android Auto titles a
   * list it opens with the title of its row, once, so a group's id carries the language it was listed in, and a group
   * open when the language changes stays in it until it's left, rather than show the new language's rows, or a group of
   * reciters another group's, under the old title.
   */
  private fun list(id: String): List<CarSection>? {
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

  private fun ids(sections: List<CarSection>?) = sections.orEmpty().flatMap { it.rows }.map { it.id }.toSet()

  /** What a spoken request asks to play (core/Search.kt). */
  private fun requested(query: String) = asked(query, names(), Recitation(playback.state.surah, playback.state.reciter))

  private fun names(): Names {
    val catalog = playback.catalog.catalog
    return names?.takeIf { it.first === catalog }?.second
      ?: Names(playback.catalog.surahs, catalog.reciters, surahSpellings, reciterSpellings).also { names = catalog to it }
  }

  /**
   * A row as a media item. Android Auto opens one it can't play as a list, so one that can't play now plays, and
   * picking it says why (onSetMediaItems). Its section's title is the group Android Auto shows it under, and the one in
   * hand carries the mark of it. `car`: whether Android Auto asks (line).
   */
  private fun item(row: CarRow, car: Boolean, section: String? = null): MediaItem =
    MediaItem.Builder()
      .setMediaId(row.id)
      .setMediaMetadata(
        MediaMetadata.Builder()
          .setTitle(line(row.title, car))
          .setSubtitle(row.detail?.let { line(it, car) })
          .setArtworkData(if (row.current) playing else null, MediaMetadata.PICTURE_TYPE_OTHER)
          .setIsBrowsable(row.plays == null)
          .setIsPlayable(row.plays != null)
          .setMediaType(if (row.plays == null) MediaMetadata.MEDIA_TYPE_FOLDER_MIXED else MediaMetadata.MEDIA_TYPE_MUSIC)
          .setExtras(section?.let { Bundle().apply { putString(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_GROUP_TITLE, line(it, car)) } })
          .build()
      )
      .build()

  /** A recitation asked for by voice or by ID: the surah's name, and the reciter's, in the app's language. */
  private fun item(recitation: Recitation, car: Boolean): MediaItem {
    val surah = playback.catalog.surahs[recitation.surah - 1]
    val reciter = playback.catalog.reciter(recitation.reciter)?.name
    return MediaItem.Builder()
      .setMediaId(recitation.id)
      .setMediaMetadata(
        MediaMetadata.Builder()
          .setTitle(line(if (english) surah.en else surah.ar, car))
          .setSubtitle((if (english) reciter?.en else reciter?.ar)?.let { line(it, car) })
          .setIsBrowsable(false)
          .setIsPlayable(true)
          .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
          .build()
      )
      .build()
  }

  private fun root(car: Boolean) =
    item(CarRow(CarLists.ROOT, playback.language.words.say("appName", english), null, enabled = true, current = false, plays = null), car)

  /**
   * A line of a list as Android Auto gets it, isolated where it runs against the phone's language (core/Isolated.kt),
   * which the phone draws. Any other browser, such as a car's own system over Bluetooth, gets it as it is: nothing here
   * shows how its screen takes the marks.
   */
  private fun line(text: String, car: Boolean) = if (car) playback.language.isolated(text) else text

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
