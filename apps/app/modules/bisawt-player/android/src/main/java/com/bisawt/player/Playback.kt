@file:OptIn(UnstableApi::class)

package com.bisawt.player

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.mp3.Mp3Extractor
import com.bisawt.player.core.Command
import com.bisawt.player.core.Event
import com.bisawt.player.core.Kept
import com.bisawt.player.core.Recitation
import com.bisawt.player.core.Recordings
import com.bisawt.player.core.State
import com.bisawt.player.core.SurahAudio
import com.bisawt.player.core.artworkFile
import com.bisawt.player.core.id
import com.bisawt.player.core.keptFrom
import com.bisawt.player.core.launch
import com.bisawt.player.core.nowPlayingTitle
import com.bisawt.player.core.step
import com.bisawt.player.core.toJson
import java.io.IOException
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import org.json.JSONObject

/**
 * The phone's player, one per process: the rules (core/Rules.kt) driving an ExoPlayer.
 * Whoever needs it first starts it (the app's module, the media service when the lock
 * screen, headphones or the car wake the app, or the downloads' service, which Android
 * starts again to carry on downloading), and it launches itself on the last
 * surah, paused. Everything it does happens on the main thread; the state and the
 * position can be read from any thread.
 */
class Playback private constructor(private val context: Context) {
  /** What the screens read again when it changes. */
  enum class Change(val event: String) {
    State("onState"),
    Catalog("onCatalog"),
    Connection("onConnection"),
    OnPhone("onOnPhone"),
    Downloads("onDownloads"),
    Favourites("onFavourites"),
    Lang("onLang"),
  }

  data class Position(val ms: Long, val duration: Long)

  private val main = Handler(Looper.getMainLooper())
  private val listeners = CopyOnWriteArraySet<(Change) -> Unit>()
  private val saved = settings(context)
  // Set before the storage, which calls back from its own threads.
  private val onPhonePending = AtomicBoolean()
  // Main thread: the files the screens last heard were on the phone.
  private var onPhoneFiles: Set<String>? = null
  // Set while the catalog is fetched, and once a fetch has worked: one at a time, and none after.
  private val catalogFetch = AtomicBoolean()
  internal val catalog = CatalogStore(context)
  private val storage = Storage(context, ::onPhoneChanged)
  private val filler = Filler(storage, catalog)
  internal val favourites = Favourites(context) { changed(Change.Favourites) }
  internal val language =
    Language(context) {
      changed(Change.Lang)
      onMain { session.reshow() }
    }

  /** Watched once the player has launched, as it may refresh the catalog. */
  internal val connection: Connection

  @Volatile
  var state: State
    private set

  @Volatile
  var position: Position
    private set

  /** JSON Record<reciter, Download>, as the screens take it. */
  @Volatile
  var downloadStatus = "{}"
    private set

  private lateinit var player: ExoPlayer
  private lateinit var session: SessionPlayer
  private lateinit var reciterDownloads: Downloads
  private var started = false

  internal val downloads: Downloads
    get() = started().reciterDownloads

  /** The player the media session shows the lock screen, the notification and headphones. */
  internal val sessionPlayer: Player
    get() = started().session

  /** Set while a call or another app holds the audio for a moment; ExoPlayer resumes when it ends. */
  private var resumeAfterFocus = false

  /**
   * The file of the surah in hand when it plays with no connection from what the phone has of it, though it isn't whole
   * there: ready in the player, or, not yet prepared, as when opened paused at launch, starting with what streamed of it.
   */
  @Volatile private var held: String? = null

  /** The catalog as the rules read it, with what can play now. */
  private val recordings =
    object : Recordings {
      override val reciters
        get() = catalog.reciters

      override fun timing(reciter: String, surah: Int) = catalog.timing(reciter, surah)

      override fun playable(reciter: String, surah: Int) = connection.kind != Connection.Kind.Offline || playsOffline(catalog.recording(reciter, surah))
    }

  fun send(event: Event) = onMain { apply(event) }

  /** A play or pause press from outside the app: the lock screen, the notification, headphones. */
  internal fun press(play: Boolean) =
    onMain {
      if (play != state.playing) apply(Event.Toggle(now()))
      // Paused by a call that would let ExoPlayer resume when it ends.
      else if (!play) player.pause()
    }

  /** Whether a reciter's surah can play now, as the rules ask: with a connection, or with no connection from the phone. */
  internal fun playable(reciter: String, surah: Int) = recordings.playable(reciter, surah)

  /** Plays a reciter's surah, as the car asks: from its place, in his voice. */
  internal fun play(reciter: String, surah: Int) = onMain { apply(Event.PlaySurah(surah, now(), reciter)) }

  /** Steps back or on by ayah from where the player is, as the car's buttons do. */
  internal fun stepAyah(by: Int) = onMain { apply(Event.StepAyah(by, player.currentPosition)) }

  /**
   * The surah in hand as the lock screen, the notification and the car show it: its name with the ayah being recited,
   * as CarPlay shows no ayah's text, the reciter, in the app's language, and the surah's picture.
   */
  internal fun shown(): MediaMetadata {
    val english = language.english
    val reciter = catalog.reciter(state.reciter)!!.name
    return MediaMetadata.Builder()
      .setTitle(nowPlayingTitle(catalog.surahs[state.surah - 1], state.ayah, english, language.words))
      .setArtist(if (english) reciter.en else reciter.ar)
      .setArtworkData(artwork(state.surah), MediaMetadata.PICTURE_TYPE_FRONT_COVER)
      .build()
  }

  /** The surah in hand's media ID, as the car's rows name a recitation (core/Car.kt). */
  internal fun shownId() = Recitation(state.surah, state.reciter).id

  /** The last surah's picture, read again only for another surah: the title changes with every ayah. */
  private var artwork: Pair<Int, ByteArray?>? = null

  /**
   * A surah's picture, as the module bundles it (android/build.gradle), or none where the app has none: the session
   * reads it on the main thread at every change, where a throw would stop the app.
   */
  private fun artwork(surah: Int): ByteArray? {
    artwork?.takeIf { it.first == surah }?.let { return it.second }
    val bytes =
      try {
        context.assets.open(artworkFile(surah)).use { it.readBytes() }
      } catch (e: IOException) {
        null
      }
    artwork = surah to bytes
    return bytes
  }

  /** Calls `listener` on the main thread with each change, until the returned function is called. */
  fun listen(listener: (Change) -> Unit): () -> Unit {
    listeners += listener
    return { listeners -= listener }
  }

  // The favourites and the language change on the JavaScript thread, and the connection on the system's own.
  private fun changed(change: Change) {
    val tell = { listeners.forEach { it(change) } }
    if (Looper.myLooper() == Looper.getMainLooper()) tell() else main.post(tell)
  }

  private fun apply(event: Event) {
    val (next, commands) = step(state, event, recordings)
    val moved = next != state
    state = next
    commands.forEach(::run)
    // Before the screens hear of the state, so they read the position it goes with.
    position = Position(player.currentPosition, catalog.recording(state.reciter, state.surah).duration)
    if (moved) {
      saved.edit().putString(KEPT, Kept(next.reciter, next.surah, next.places, next.recent).toJson().toString()).apply()
      session.reshow()
      changed(Change.State)
    }
  }

  private fun run(command: Command) {
    when (command) {
      // The fill comes first, so the player reads what it writes rather than fetch the same bytes.
      is Command.Load -> {
        val audio = catalog.recording(command.reciter, command.surah)
        storage.keepLength(audio)
        if (command.play) filler.fill(audio, command.ms) else filler.stop()
        player.setMediaItem(mediaItem(command.reciter, command.surah), command.ms)
        // Opened paused before anything has played, as at launch, a surah isn't fetched
        // or shown on the lock screen until it plays; nor is one that can't play now, as
        // with no connection, which would only fail: it's prepared when it plays, and
        // meanwhile plays with no connection if it starts with what streamed of it.
        if (command.play || (player.playbackState != Player.STATE_IDLE && recordings.playable(command.reciter, command.surah))) {
          player.prepare()
          hold(null)
        } else {
          player.stop()
          hold(audio.file.takeIf { storage.startsOnPhone(audio, command.ms) })
        }
        player.playWhenReady = command.play
      }
      is Command.Seek -> {
        filler.follow(command.ms)
        player.seekTo(command.ms)
      }
      // A surah opened paused at launch, or one that failed to load, is prepared when it plays.
      Command.Play -> {
        filler.fill(catalog.recording(state.reciter, state.surah), player.currentPosition)
        if (player.playbackState == Player.STATE_IDLE) player.prepare()
        player.play()
      }
      Command.Pause -> player.pause()
    }
  }

  /** Whether a surah plays with no connection: whole on the phone, or the one the player holds. */
  private fun playsOffline(audio: SurahAudio) = storage.onPhone(audio) || audio.file == held

  /**
   * The surah in hand plays with no connection, so the screens hear when it changes, at once, as on iOS: until they do,
   * they refuse a tap on one of its ayat.
   */
  private fun hold(file: String?) {
    if (file == held) return
    held = file
    tellOnPhone()
  }

  /** A surah's file, as the player fetches it. The session names it (shown). */
  private fun mediaItem(reciter: String, surah: Int): MediaItem {
    val file = catalog.recording(reciter, surah).file
    return MediaItem.Builder()
      .setMediaId(file)
      .setUri(Uri.parse("${catalog.base}/$file"))
      // Keyed by the file, which never takes other bytes, wherever it's served from.
      .setCustomCacheKey(file)
      .build()
  }

  // The rules follow the playhead: each ayah it reaches, and the sleep timer with them.
  private val tick =
    object : Runnable {
      override fun run() {
        apply(Event.Position(player.currentPosition, now()))
        main.postDelayed(this, TICK_MS)
      }
    }

  private val listener =
    object : Player.Listener {
      override fun onIsPlayingChanged(isPlaying: Boolean) {
        main.removeCallbacks(tick)
        if (isPlaying) main.post(tick)
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_READY) hold(player.currentMediaItem?.mediaId)
        if (playbackState == Player.STATE_ENDED) apply(Event.Ended(now()))
      }

      // Another app took the audio, or the headphones were unplugged.
      override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        if (!playWhenReady && reason != Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST && state.playing) apply(Event.Interrupted)
      }

      // A call, or another app speaking for a moment: paused until it ends, then playing on.
      override fun onPlaybackSuppressionReasonChanged(reason: Int) {
        if (reason == Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS && state.playing) {
          resumeAfterFocus = true
          apply(Event.Interrupted)
        } else if (reason == Player.PLAYBACK_SUPPRESSION_REASON_NONE && resumeAfterFocus) {
          resumeAfterFocus = false
          if (player.playWhenReady && !state.playing) apply(Event.Toggle(now()))
        }
      }

      // A surah that can't be fetched stops playback like an interruption; playing again retries it.
      override fun onPlayerError(error: PlaybackException) {
        hold(null)
        if (state.playing) apply(Event.Interrupted)
        player.pause()
      }
    }

  private fun started(): Playback {
    check(Looper.myLooper() == Looper.getMainLooper())
    if (started) return this
    started = true
    player =
      ExoPlayer.Builder(context)
        // The files' own tags and pictures stay off the lock screen.
        .setMediaSourceFactory(
          DefaultMediaSourceFactory(storage.playing, DefaultExtractorsFactory().setMp3ExtractorFlags(Mp3Extractor.FLAG_DISABLE_ID3_METADATA))
        )
        // Recitation is speech: rather than talk over it, the player pauses for a moment's sound.
        .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(), true)
        .setHandleAudioBecomingNoisy(true)
        .setWakeMode(C.WAKE_MODE_NETWORK)
        .build()
    player.addListener(listener)
    session = SessionPlayer(this, player)
    reciterDownloads =
      Downloads(
        context,
        storage,
        catalog,
        connection,
        changed = { status ->
          if (status != downloadStatus) {
            downloadStatus = status
            changed(Change.Downloads)
          }
          // A surah downloaded or removed changes what plays with no connection.
          onPhoneChanged()
        },
        settled = ::settleCatalog,
      )
    return this
  }

  private fun onMain(block: () -> Unit) {
    val run = {
      started()
      block()
    }
    if (Looper.myLooper() == Looper.getMainLooper()) run() else main.post(run)
  }

  fun startDownload(reciter: String, wifi: Boolean) = onMain { catalog.fetchedReciter(reciter)?.let { downloads.start(it, wifi) } }

  /** Stops a reciter's download, or removes a kept one. */
  fun removeDownload(reciter: String) = onMain { downloads.remove(reciter) }

  /** The surahs of `reciter` that play with no connection. */
  fun onPhone(reciter: String): List<Int> =
    catalog.reciter(reciter)?.surahs?.withIndex()?.filter { playsOffline(it.value) }?.map { it.index + 1 } ?: emptyList()

  /**
   * A surah fills in a piece at a time, and downloads report each second, so the screens, which read a reciter's
   * surahs again with each change, hear only of surahs that came onto the phone or left it, at most twice a second.
   */
  private fun onPhoneChanged() {
    if (onPhonePending.compareAndSet(false, true))
      main.postDelayed(
        {
          onPhonePending.set(false)
          tellOnPhone()
        },
        500,
      )
  }

  /** Tells the screens of the surahs that play with no connection, if they changed since the screens last heard. */
  private fun tellOnPhone() {
    val files = catalog.catalog.reciters.flatMap { it.surahs }.filter(::playsOffline).mapTo(HashSet()) { it.file }
    if (files != onPhoneFiles) {
      onPhoneFiles = files
      changed(Change.OnPhone)
    }
  }

  private fun connectionChanged(kind: Connection.Kind) {
    changed(Change.Connection)
    onMain {
      downloads.connectionChanged(kind)
      if (kind != Connection.Kind.Offline) filler.follow(player.currentPosition)
    }
    if (kind != Connection.Kind.Offline) refreshCatalog()
  }

  private fun refreshCatalog() {
    if (!catalogFetch.compareAndSet(false, true)) return
    thread(name = "catalog") {
      val fresh =
        try {
          catalog.fetch()
        } catch (e: IOException) {
          // Tried again when the connection comes back.
          catalogFetch.set(false)
          return@thread
        } ?: return@thread
      onMain {
        // One the phone can't keep is fetched again when the connection comes back.
        catalog.take(fresh, downloads::asked, downloads::has, failed = { catalogFetch.set(false) }) {
          apply(Event.Refreshed)
          catalogTaken()
        }
      }
    }
  }

  /**
   * A reciter staying on the surahs he had through a refresh takes the new ones once they're all in, or once his
   * download goes. The surah playing loads again only if it's one of them.
   */
  private fun settleCatalog() =
    catalog.settle(downloads::asked, downloads::has) { replaced ->
      if (replaced(state.reciter, state.surah)) apply(Event.Refreshed)
      catalogTaken()
    }

  private fun catalogTaken() {
    downloads.catalogChanged()
    changed(Change.Catalog)
    onPhoneChanged()
  }

  private fun now() = System.currentTimeMillis()

  init {
    val kept = saved.getString(KEPT, null)?.let { runCatching { keptFrom(JSONObject(it)) }.getOrNull() }
    val launched = launch(kept, recordings)
    state = launched.state
    position = Position((launched.commands.single() as Command.Load).ms, catalog.recording(state.reciter, state.surah).duration)
    // Before the player starts, as its downloads follow the connection.
    connection = Connection(context, ::connectionChanged)
    onMain { launched.commands.forEach(::run) }
    refreshCatalog()
  }

  companion object {
    private const val KEPT = "kept"
    private const val TICK_MS = 100L

    @Volatile private var instance: Playback? = null

    fun get(context: Context): Playback = instance ?: synchronized(this) { instance ?: Playback(context.applicationContext).also { instance = it } }
  }
}
