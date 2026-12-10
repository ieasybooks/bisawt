package com.bisawt.player.core

import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/** The repository's root, where the shared cases and the catalog are (build.gradle). */
val repo = File(System.getProperty("bisawt.repo")!!)

fun JSONArray.objects() = List(length()) { getJSONObject(it) }

fun JSONArray.arrays() = List(length()) { getJSONArray(it) }

fun JSONArray.strings() = List(length()) { getString(it) }

/** Does a JSON Patch's operations (an add to an object, replace and remove, with paths that need no escapes) on `root`. */
fun patch(root: Any, operations: JSONArray) {
  for (operation in operations.objects()) {
    val keys = operation.getString("path").split("/").drop(1)
    val parent = keys.dropLast(1).fold(root) { node, key -> if (node is JSONArray) node.get(key.toInt()) else (node as JSONObject).get(key) }
    val last = keys.last()
    val remove = operation.getString("op") == "remove"
    when {
      parent is JSONArray && !remove -> parent.put(last.toInt(), operation.get("value"))
      parent is JSONArray -> parent.remove(last.toInt())
      !remove -> (parent as JSONObject).put(last, operation.get("value"))
      else -> (parent as JSONObject).remove(last)
    }
  }
}
