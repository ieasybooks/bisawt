// The rules' JSON, in the shapes the TypeScript uses: what crosses to the
// screens, what is kept on the phone, and what cases.json holds.
package com.bisawt.player.core

import org.json.JSONObject

fun stateFrom(json: JSONObject) =
  State(
    reciter = json.getString("reciter"),
    surah = json.getInt("surah"),
    ayah = if (json.isNull("ayah")) null else json.getInt("ayah"),
    playing = json.getBoolean("playing"),
    places = placesFrom(json.getJSONObject("places")),
    sleep = sleepFrom(json.getJSONObject("sleep")),
  )

fun State.toJson(): JSONObject =
  JSONObject()
    .put("reciter", reciter)
    .put("surah", surah)
    .put("ayah", ayah ?: JSONObject.NULL)
    .put("playing", playing)
    .put("places", places.toJson())
    .put("sleep", sleep.toJson())

fun keptFrom(json: JSONObject) = Kept(json.getString("reciter"), json.getInt("surah"), placesFrom(json.getJSONObject("places")))

fun Kept.toJson(): JSONObject = JSONObject().put("reciter", reciter).put("surah", surah).put("places", places.toJson())

// JSON keys are strings; a surah is a number everywhere else.
private fun placesFrom(json: JSONObject) = json.keys().asSequence().associate { it.toInt() to json.getInt(it) }

private fun Map<Int, Int>.toJson() = JSONObject().also { json -> forEach { (surah, ayah) -> json.put(surah.toString(), ayah) } }

fun sleepFrom(json: JSONObject): Sleep =
  when (val kind = json.getString("kind")) {
    "off" -> Sleep.Off
    "surahEnd" -> Sleep.SurahEnd
    "timer" -> Sleep.Timer(json.getLong("endsAt"))
    else -> throw IllegalArgumentException("no sleep $kind")
  }

fun Sleep.toJson(): JSONObject =
  when (this) {
    Sleep.Off -> JSONObject().put("kind", "off")
    Sleep.SurahEnd -> JSONObject().put("kind", "surahEnd")
    is Sleep.Timer -> JSONObject().put("kind", "timer").put("endsAt", endsAt)
  }

fun eventFrom(json: JSONObject): Event =
  when (val type = json.getString("type")) {
    "refreshed" -> Event.Refreshed
    "open" -> Event.Open(json.getInt("surah"), if (json.isNull("ayah")) null else json.getInt("ayah"))
    "playSurah" -> Event.PlaySurah(json.getInt("surah"), json.getLong("now"))
    "toggle" -> Event.Toggle(json.getLong("now"))
    "next" -> Event.Next
    "previous" -> Event.Previous
    "stepAyah" -> Event.StepAyah(json.getInt("by"), json.getLong("ms"))
    "playAyah" -> Event.PlayAyah(json.getInt("ayah"), json.getLong("now"))
    "switchReciter" -> Event.SwitchReciter(json.getString("reciter"))
    "setSleep" -> Event.SetSleep(sleepFrom(json.getJSONObject("sleep")))
    "position" -> Event.Position(json.getLong("ms"), json.getLong("now"))
    "interrupted" -> Event.Interrupted
    "ended" -> Event.Ended(json.getLong("now"))
    else -> throw IllegalArgumentException("no event $type")
  }
