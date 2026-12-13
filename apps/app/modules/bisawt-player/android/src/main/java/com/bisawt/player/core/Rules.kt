// Bisawt's playback rules: packages/player/src/index.ts in Kotlin, step for step.
// Every player runs packages/player/src/cases.json (CasesTest), which holds them
// to the same answers. Plain Kotlin, so the tests run on the JVM.
package com.bisawt.player.core

/** The catalog as the rules read it. */
interface Recordings {
  /** Its reciters, in the app's order. */
  val reciters: List<String>

  /** A surah's timing in a reciter's recording. */
  fun timing(reciter: String, surah: Int): Timing

  /** Whether a reciter's surah can play now: with a connection, from its file on the phone, or from what the player holds of it. */
  fun playable(reciter: String, surah: Int): Boolean
}

sealed interface Sleep {
  data object Off : Sleep

  data object SurahEnd : Sleep

  data class Timer(val endsAt: Long) : Sleep
}

/** A surah in a reciter's voice. */
data class Recitation(val surah: Int, val reciter: String)

/** How many surahs Recent keeps. */
const val RECENT_COUNT = 12

data class State(
  val reciter: String,
  val surah: Int,
  /** What is being recited where the player is, as ayahAt says: an ayah, 0 for the basmala, or null before it. */
  val ayah: Int?,
  val playing: Boolean,
  /** The ayah to resume each surah at, kept for any reciter. A surah not yet at ayah 1, or finished, has none. */
  val places: Map<Int, Int>,
  val sleep: Sleep,
  /** The surahs last played, newest first, each once, in the voice it last played in: the car's Recent. */
  val recent: List<Recitation>,
)

/** What a player keeps between launches: where it was, each surah's place, and Recent. */
data class Kept(val reciter: String, val surah: Int, val places: Map<Int, Int>, val recent: List<Recitation>)

sealed interface Event {
  /** The player took a catalog refreshed from our storage, which may give the surah another file. */
  data object Refreshed : Event

  /** A link opens its surah, paused, at its ayah, or at the surah's place without one, in `reciter`'s voice where one is given. */
  data class Open(val surah: Int, val ayah: Int?, val reciter: String? = null) : Event

  /**
   * Events that can start playback carry the time, as a sleep timer that ran out while paused is turned off then. A
   * surah plays from its place, in `reciter`'s voice where one is given, as the car, a spoken request and a pair picked
   * in search ask.
   */
  data class PlaySurah(val surah: Int, val now: Long, val reciter: String? = null) : Event

  data class Toggle(val now: Long) : Event

  data object Next : Event

  data object Previous : Event

  /** Steps carry where the player is, `ms` in the surah's file, as a reciter may recite an ayah more than once. */
  data class StepAyah(val by: Int, val ms: Long) : Event

  data class PlayAyah(val ayah: Int, val now: Long) : Event

  data class SwitchReciter(val reciter: String) : Event

  data class SetSleep(val sleep: Sleep) : Event

  data class Position(val ms: Long, val now: Long) : Event

  /** Playback stopped from outside: a call, another app, unplugged headphones. */
  data object Interrupted : Event

  data class Ended(val now: Long) : Event
}

sealed interface Command {
  data class Load(val reciter: String, val surah: Int, val ms: Long, val play: Boolean) : Command

  data class Seek(val ms: Long) : Command

  data object Play : Command

  data object Pause : Command
}

data class Step(val state: State, val commands: List<Command>)

/** Where playing from an ayah, or resuming at it, starts: its first recitation. Ayah 1 starts with the file, so its basmala plays too. */
private fun startOf(timing: Timing, ayah: Int?): Long = if (ayah != null && ayah > 1) timing.ayat.getOrNull(ayah - 1) ?: 0 else 0

/** Where playing the pass recited at `ms` starts: as startOf for an ayah's first recitation, and at its own start for a later one. */
private fun passStart(timing: Timing, ms: Long): Long = passes(timing).lastOrNull { it.start <= ms }?.start?.takeIf { it > timing.ayat[0] } ?: 0

/** `state` with the player at `ms` in `surah`: the ayah there, and the surah's place with it. */
private fun at(state: State, surah: Int, ms: Long, recordings: Recordings): State {
  val ayah = ayahAt(recordings.timing(state.reciter, surah), ms)
  val places = state.places - surah
  return state.copy(surah = surah, ayah = ayah, places = if (ayah != null && ayah >= 1) places + (surah to ayah) else places)
}

/**
 * The app, the car or the media service starts the player from what it kept, or from nothing the first time: on that
 * surah, paused, at its place, with no sleep set. With nothing kept, or a surah the Quran doesn't have, it opens
 * Al-Fatihah; a reciter the catalog no longer has hands the surah to its first.
 */
fun launch(kept: Kept?, recordings: Recordings): Step {
  val reciter = kept?.reciter?.takeIf { it in recordings.reciters } ?: recordings.reciters.first()
  val surah = kept?.surah?.takeIf { it in 1..SURAH_COUNT } ?: 1
  val places = kept?.places ?: emptyMap()
  val recent = inCatalog(kept?.recent ?: emptyList(), recordings)
  val ms = startOf(recordings.timing(reciter, surah), places[surah])
  val state = State(reciter, surah, null, false, places, Sleep.Off, recent)
  return Step(at(state, surah, ms, recordings), listOf(Command.Load(reciter, surah, ms, false)))
}

/** Recent without the reciters the catalog no longer has. */
private fun inCatalog(recent: List<Recitation>, recordings: Recordings) = recent.filter { it.reciter in recordings.reciters }

fun step(state: State, event: Event, recordings: Recordings): Step {
  val next = move(state, event, recordings)
  // A surah joins Recent, or moves to its front, as it starts to play, in another voice too, or plays on into it.
  val now = next.state
  if (!now.playing || (state.playing && state.surah == now.surah && state.reciter == now.reciter)) return next
  val recent = (listOf(Recitation(now.surah, now.reciter)) + now.recent.filter { it.surah != now.surah }).take(RECENT_COUNT)
  return next.copy(state = now.copy(recent = recent))
}

private fun move(state: State, event: Event, recordings: Recordings): Step {
  fun timing(surah: Int = state.surah) = recordings.timing(state.reciter, surah)
  val stay = Step(state, emptyList())
  val reciters = recordings.reciters
  // A sleep timer ends at the end of an ayah: the first ayah to start after it runs out isn't recited.
  fun timerDone(now: Long) = state.sleep.let { it is Sleep.Timer && now >= it.endsAt }
  // Starting to play after the timer ran out turns it off, so it never stops playback later.
  fun awake(now: Long): Sleep = if (timerDone(now)) Sleep.Off else state.sleep

  // A surah that can't play now, as with no connection, opens paused where it would have played, so play picks up there
  // once it can.
  fun open(surah: Int, play: Boolean, ms: Long, reciter: String = state.reciter): Step {
    val playing = play && recordings.playable(reciter, surah)
    return Step(at(state.copy(reciter = reciter), surah, ms, recordings).copy(playing = playing), listOf(Command.Load(reciter, surah, ms, playing)))
  }
  fun resume(surah: Int, play: Boolean, reciter: String = state.reciter) =
    open(surah, play, startOf(recordings.timing(reciter, surah), state.places[surah]), reciter)
  fun seek(ms: Long, play: Boolean) =
    Step(
      at(state, state.surah, ms, recordings).copy(playing = play),
      listOf(Command.Seek(ms)) + if (play && !state.playing) listOf(Command.Play) else emptyList(),
    )
  // The next surah from its beginning, whatever place it had, and the finished one without a place.
  fun finish(play: Boolean): Step {
    val next = open(state.surah + 1, play, 0)
    return next.copy(state = next.state.copy(places = next.state.places - state.surah))
  }
  fun Step.with(sleep: Sleep) = Step(this.state.copy(sleep = sleep), commands)

  return when (event) {
    // The surah loads again at the same ayah; a reciter the catalog no longer has hands it to its first, and leaves Recent.
    Event.Refreshed ->
      move(
        state.copy(recent = inCatalog(state.recent, recordings)),
        Event.SwitchReciter(if (state.reciter in reciters) state.reciter else reciters.first()),
        recordings,
      )
    // A link opens paused on the phones as in a browser, which won't play a page nobody has touched yet: its surah in
    // its voice, where it names one, with one load, so no other recording plays on the way or joins Recent. One to the
    // open surah in the voice in hand without an ayah, as opening its ayat writes, leaves the player as it is.
    is Event.Open -> {
      val reciter = event.reciter ?: state.reciter
      if (event.surah !in 1..SURAH_COUNT || reciter !in reciters) stay
      else {
        val surah = event.surah
        val linked = recordings.timing(reciter, surah)
        // An ayah the surah doesn't have counts as none.
        val ayah = event.ayah?.takeIf { it in 1..linked.ayat.size }
        when {
          surah != state.surah || reciter != state.reciter -> open(surah, false, startOf(linked, ayah ?: state.places[surah]), reciter)
          ayah == null -> stay
          else -> {
            val sought = seek(startOf(timing(), ayah), false)
            Step(sought.state, if (state.playing) listOf(Command.Pause) + sought.commands else sought.commands)
          }
        }
      }
    }
    is Event.PlaySurah -> {
      val sleep = awake(event.now)
      val reciter = event.reciter ?: state.reciter
      when {
        // A surah that can't play now is left alone, as the dial does: playing it would only open it paused.
        event.surah !in 1..SURAH_COUNT || reciter !in reciters || !recordings.playable(reciter, event.surah) -> stay
        // Another surah, or the same in another voice, which carries on at the same ayah, its place.
        event.surah != state.surah || reciter != state.reciter -> resume(event.surah, true, reciter).with(sleep)
        state.playing -> stay
        else -> Step(state.copy(playing = true, sleep = sleep), listOf(Command.Play))
      }
    }
    is Event.Toggle ->
      when {
        state.playing -> Step(state.copy(playing = false), listOf(Command.Pause))
        !recordings.playable(state.reciter, state.surah) -> stay
        else -> Step(state.copy(playing = true, sleep = awake(event.now)), listOf(Command.Play))
      }
    Event.Next -> if (state.surah < SURAH_COUNT) resume(state.surah + 1, state.playing) else stay
    Event.Previous -> if (state.surah > 1) resume(state.surah - 1, state.playing) else stay
    is Event.StepAyah -> {
      // A step moves by ayah, to the ayah's own first word, so stepping on from the basmala goes forward. Of an ayah
      // recited more than once it takes the pass nearest in the step's direction: on, the first to start after the
      // player; back, the last to start before it. A step on never goes back in time: past an ayah the reciter
      // doesn't say again, it goes to the next he does say, or to the next surah.
      val ayah = (ayahAt(timing(), event.ms) ?: 0) + event.by
      val recited = passes(timing())
      val ahead = recited.filter { it.start > event.ms }
      val on = ahead.firstOrNull { it.ayah == ayah } ?: ahead.firstOrNull { it.ayah > ayah }
      when {
        ayah < 1 -> seek(0, state.playing)
        event.by < 0 -> seek((recited.lastOrNull { it.ayah == ayah && it.start < event.ms } ?: recited.first { it.ayah == ayah }).start, state.playing)
        on != null -> seek(on.start, state.playing)
        state.surah < SURAH_COUNT -> finish(state.playing)
        else -> stay
      }
    }
    is Event.PlayAyah ->
      if (!recordings.playable(state.reciter, state.surah)) stay else seek(startOf(timing(), event.ayah), true).with(awake(event.now))
    is Event.SwitchReciter ->
      if (event.reciter !in reciters) stay
      else {
        val ms = startOf(recordings.timing(event.reciter, state.surah), state.ayah)
        val playing = state.playing && recordings.playable(event.reciter, state.surah)
        Step(
          at(state.copy(reciter = event.reciter), state.surah, ms, recordings).copy(playing = playing),
          listOf(Command.Load(event.reciter, state.surah, ms, playing)),
        )
      }
    Event.Interrupted -> Step(state.copy(playing = false), emptyList())
    is Event.SetSleep -> Step(state.copy(sleep = event.sleep), emptyList())
    is Event.Position -> {
      val moved = at(state, state.surah, event.ms, recordings)
      when {
        moved.ayah == state.ayah -> stay
        timerDone(event.now) && state.playing -> {
          val back = seek(passStart(timing(), event.ms), false)
          Step(back.state.copy(sleep = Sleep.Off), listOf(Command.Pause) + back.commands)
        }
        else -> Step(moved, emptyList())
      }
    }
    is Event.Ended -> {
      // A surah's end is its last ayah's end too.
      val asleep = state.sleep is Sleep.SurahEnd || timerDone(event.now)
      val sleep = if (asleep) Sleep.Off else state.sleep
      if (state.surah == SURAH_COUNT) {
        val start = seek(0, false)
        Step(start.state.copy(places = start.state.places - state.surah, sleep = sleep), listOf(Command.Pause) + start.commands)
      } else {
        finish(state.playing && !asleep).with(sleep)
      }
    }
  }
}
