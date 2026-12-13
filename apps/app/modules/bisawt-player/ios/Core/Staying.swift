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

/// The surahs of the reciters `ids` as a catalog's JSON gives them: a JSON object of them by reciter, each from the
/// entry the player reads for him (entries).
func surahsOf(_ catalog: Data, _ ids: Set<String>, surahs: [Surah]) -> Data? {
  guard let reciters = (try? JSONSerialization.jsonObject(with: catalog) as? [String: Any])?["reciters"] as? [Any] else { return nil }
  let read = entries(reciters, ids, surahs: surahs).compactMapValues { (reciters[$0] as? [String: Any])?["surahs"] }
  return try? JSONSerialization.data(withJSONObject: read)
}

/// A catalog's JSON with the surahs each staying reciter has (`staying`, as surahsOf gives them) in place of the
/// ones it gives him in the entry the player reads for him (entries). Every other entry stays as it is, for
/// parseCatalog to read or leave out.
func withStaying(_ catalog: Data, _ staying: Data, surahs: [Surah]) -> Data? {
  guard var root = try? JSONSerialization.jsonObject(with: catalog) as? [String: Any], var reciters = root["reciters"] as? [Any],
    let theirs = try? JSONSerialization.jsonObject(with: staying) as? [String: Any]
  else { return nil }
  for (id, i) in entries(reciters, Set(theirs.keys), surahs: surahs) {
    guard var reciter = reciters[i] as? [String: Any] else { continue }
    reciter["surahs"] = theirs[id]
    reciters[i] = reciter
  }
  root["reciters"] = reciters
  return try? JSONSerialization.data(withJSONObject: root)
}

/// The place of the entry the player reads for each of the reciters `ids`, by id: the first that parseCatalog reads as
/// a reciter, checked against `surahs`, never a broken one beside it, or an entry that isn't a reciter at all.
private func entries(_ reciters: [Any], _ ids: Set<String>, surahs: [Surah]) -> [String: Int] {
  var read: [String: Int] = [:]
  for (i, entry) in reciters.enumerated() {
    guard let reciter = entry as? [String: Any], let id = reciter["id"] as? String, ids.contains(id), read[id] == nil,
      let alone = try? JSONSerialization.data(withJSONObject: ["reciters": [reciter]]), (try? parseCatalog(alone, surahs: surahs)) != nil
    else { continue }
    read[id] = i
  }
  return read
}
