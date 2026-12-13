package com.bisawt.player.core

/**
 * How much of a surah a fill writes at a time. The player waits for the piece it needs, so a
 * small piece lets it start at once; Media3 recommends larger ones, for fewer files.
 */
const val PIECE = 128L shl 10

/**
 * About where the byte played at `ms` is, as the catalog's files have a constant bitrate. Never past
 * it, as a file's tags come before its first frame, so filling the file in from here reaches the
 * player's next byte first.
 */
fun byteAt(audio: SurahAudio, ms: Long): Long = audio.bytes * ms.coerceIn(0, audio.duration) / audio.duration

/**
 * Whether a surah can start playing at `ms` from the parts of it on the phone, as `has(from, length)` says of each
 * stretch: its first piece, which has its tags and its first frame, and the piece where it starts.
 */
fun startsFrom(audio: SurahAudio, ms: Long, has: (from: Long, length: Long) -> Boolean): Boolean {
  val at = byteAt(audio, ms)
  return has(0, minOf(PIECE, audio.bytes)) && has(at, minOf(PIECE, audio.bytes - at))
}

/**
 * Whether a fill that started at `from` and has written up to `filled` is writing `at`, so the player
 * can wait for it. Anywhere else, the fill starts again there, and comes back for what it skipped.
 */
fun reaches(from: Long, filled: Long, at: Long) = at in from..<filled + PIECE
