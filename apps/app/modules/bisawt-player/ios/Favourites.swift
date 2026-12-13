import Foundation

/// Favourite reciters, kept on the phone for the screens and the car.
final class Favourites {
  private static let key = "bisawt.favourites"
  let list = Locked(UserDefaults.standard.stringArray(forKey: key) ?? [])
  var onChange: () -> Void = {}

  func toggle(_ reciter: String) {
    let list = list.update { list in
      if let index = list.firstIndex(of: reciter) { list.remove(at: index) } else { list.append(reciter) }
      return list
    }
    UserDefaults.standard.set(list, forKey: Self.key)
    onChange()
  }
}
