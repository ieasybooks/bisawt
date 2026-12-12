import Foundation

/// A downloaded reciter stays downloaded through a refreshed catalog that gives him new files: the phone goes on
/// playing the surahs it has, each with the timing of its own file, until his new ones are on it too. Of the
/// `downloaded` reciters, these stay: those whose fetched surahs aren't all on the phone while the surahs the phone
/// plays (`played`) are.
func staying(_ downloaded: Set<String>, played: [Reciter], fetched: [Reciter], onPhone: (SurahAudio) -> Bool) -> Set<String> {
  downloaded.filter { id in
    guard let now = fetched.first(where: { $0.id == id }), let had = played.first(where: { $0.id == id }) else { return false }
    return !now.surahs.allSatisfy(onPhone) && had.surahs.allSatisfy(onPhone)
  }
}

/// Whether the file `sha256`, which `reciter`'s download couldn't fetch, is one of the new files a refreshed catalog gave
/// him while he stays on the surahs he has (`played`): he keeps those, and the new one is fetched later, rather than his
/// download stopping.
func newWhileStaying(_ played: [Reciter], reciter: String, sha256: String) -> Bool {
  guard let had = played.first(where: { $0.id == reciter }) else { return false }
  return !had.surahs.contains { $0.sha256 == sha256 }
}

/// The surahs of the reciters `ids` as a catalog's JSON gives them: a JSON object of them by reciter.
func surahsOf(_ catalog: Data, _ ids: Set<String>) -> Data? {
  guard let reciters = (try? JSONSerialization.jsonObject(with: catalog) as? [String: Any])?["reciters"] as? [[String: Any]] else {
    return nil
  }
  var surahs: [String: Any] = [:]
  for reciter in reciters {
    if let id = reciter["id"] as? String, ids.contains(id) { surahs[id] = reciter["surahs"] }
  }
  return try? JSONSerialization.data(withJSONObject: surahs)
}

/// A catalog's JSON with the surahs each staying reciter has (`staying`, as surahsOf gives them) in place of the
/// ones it gives him.
func withStaying(_ catalog: Data, _ staying: Data) -> Data? {
  guard var root = try? JSONSerialization.jsonObject(with: catalog) as? [String: Any], var reciters = root["reciters"] as? [[String: Any]],
    let surahs = try? JSONSerialization.jsonObject(with: staying) as? [String: Any]
  else { return nil }
  for i in reciters.indices {
    if let id = reciters[i]["id"] as? String, let theirs = surahs[id] { reciters[i]["surahs"] = theirs }
  }
  root["reciters"] = reciters
  return try? JSONSerialization.data(withJSONObject: root)
}
