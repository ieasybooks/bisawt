@file:OptIn(UnstableApi::class)

package com.bisawt.player

import androidx.annotation.OptIn
import androidx.media3.common.ForwardingSimpleBasePlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import com.bisawt.player.core.Event
import com.bisawt.player.core.recitationOf
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/**
 * The player as the lock screen, the notification, headphones and the car see it. Their presses
 * go through the rules: play and pause, next and previous, which move by surah, and a surah the
 * car plays. It offers no seeking, so no buttons skip by seconds, and no queue, which the plan
 * hasn't, so Android Auto shows no Queue button. It shows the surah in hand with the ayah being
 * recited, which the player tells it of (reshow), under the ID the car's rows give it.
 */
internal class SessionPlayer(private val playback: Playback, player: Player) : ForwardingSimpleBasePlayer(player) {
  override fun getState(): State {
    val state = super.getState()
    val shown =
      state.playlist.mapIndexed { i, item ->
        if (i != state.currentMediaItemIndex) item
        else item.buildUpon().setMediaItem(item.mediaItem.buildUpon().setMediaId(playback.shownId()).build()).setMediaMetadata(playback.shown()).build()
      }
    return state.buildUpon().setAvailableCommands(COMMANDS).setPlaylist(shown).build()
  }

  /** Shows the player again, at another ayah or in another language. */
  fun reshow() = invalidateState()

  // The car's choice, as Library.onSetMediaItems gives it.
  override fun handleSetMediaItems(mediaItems: List<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<*> {
    mediaItems.firstOrNull()?.let { recitationOf(it.mediaId) }?.let { playback.play(it.reciter, it.surah) }
    return Futures.immediateVoidFuture()
  }

  override fun handleSetPlayWhenReady(playWhenReady: Boolean): ListenableFuture<*> {
    playback.press(playWhenReady)
    return Futures.immediateVoidFuture()
  }

  override fun handleStop() = handleSetPlayWhenReady(false)

  // A press on play prepares an idle player first. The rules prepare a surah when they play it, and leave one that
  // can't play now, as with no connection, unprepared rather than let it fail.
  override fun handlePrepare(): ListenableFuture<*> = Futures.immediateVoidFuture()

  override fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int): ListenableFuture<*> {
    when (seekCommand) {
      COMMAND_SEEK_TO_NEXT, COMMAND_SEEK_TO_NEXT_MEDIA_ITEM -> playback.send(Event.Next)
      COMMAND_SEEK_TO_PREVIOUS, COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM -> playback.send(Event.Previous)
    }
    return Futures.immediateVoidFuture()
  }

  private companion object {
    val COMMANDS =
      Player.Commands.Builder()
        .addAll(
          COMMAND_PLAY_PAUSE,
          COMMAND_PREPARE,
          COMMAND_STOP,
          COMMAND_SEEK_TO_NEXT,
          COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
          COMMAND_SEEK_TO_PREVIOUS,
          COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM,
          COMMAND_SET_MEDIA_ITEM,
          COMMAND_GET_CURRENT_MEDIA_ITEM,
          COMMAND_GET_METADATA,
          COMMAND_GET_AUDIO_ATTRIBUTES,
        )
        .build()
  }
}
