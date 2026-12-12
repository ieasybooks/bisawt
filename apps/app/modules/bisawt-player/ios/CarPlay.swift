import CarPlay

/// CarPlay's screens: the tabs, Recent once it has a surah, the surahs in groups and the reciters, each a list of the
/// rows Core/Car.swift makes, and Now Playing with a step back and on by ayah beside next and previous by surah
/// (NowPlaying.swift).
/// CarPlay starts the app in this scene alone when the phone's app isn't open, and only the phone's scene starts React
/// Native, so this talks to the player itself, which it starts if nothing has. Info.plist names it (plugin/carplay.ts).
@objc(BisawtCarPlayScene)
final class CarPlayScene: UIResponder, CPTemplateApplicationSceneDelegate {
  private var interface: CPInterfaceController?
  private var stopListening: (() -> Void)?

  /// What a template lists, kept as its userInfo: the list's id, the list whose row opened it, which names it (the
  /// root's for a tab), and the sections it shows, so a change they don't show leaves it alone.
  private final class Listed {
    let id: String
    let parent: String
    var sections: [CarSection]?
    init(_ id: String, parent: String) {
      self.id = id
      self.parent = parent
    }
  }

  func templateApplicationScene(_ scene: CPTemplateApplicationScene, didConnect interface: CPInterfaceController) {
    log.info("CarPlay connected")
    self.interface = interface
    let tabs = (carList(CarLists.root, shelf()) ?? []).flatMap(\.rows).map { list($0.id, parent: CarLists.root) }
    interface.setRootTemplate(CPTabBarTemplate(templates: tabs), animated: false, completion: nil)
    CPNowPlayingTemplate.shared.updateNowPlayingButtons([step(-1, "gobackward"), step(1, "goforward")])
    // Recent, the places, the reciter in hand, the favourites, the language and what can play now all change rows.
    stopListening = Player.shared.listen { [weak self] _ in self?.refresh() }
  }

  func templateApplicationScene(_ scene: CPTemplateApplicationScene, didDisconnectInterfaceController interface: CPInterfaceController) {
    log.info("CarPlay disconnected")
    stopListening?()
    stopListening = nil
    self.interface = nil
  }

  /// The list `id` names, as a template that knows it: a tab, under its icon, or a group, under `title`, the title of
  /// its row in `parent`.
  private func list(_ id: String, title: String? = nil, parent: String) -> CPListTemplate {
    let template = CPListTemplate(title: title, sections: [])
    template.userInfo = Listed(id, parent: parent)
    if parent == CarLists.root { template.tabImage = Self.icons[id].flatMap { UIImage(systemName: $0) } }
    show(template, shelf())
    return template
  }

  private static let icons = [CarLists.recent: "clock", CarLists.surahs: "list.bullet", CarLists.reciters: "person.2"]

  private func shelf() -> Shelf {
    let player = Player.shared
    return Shelf(
      english: player.language.english, words: player.language.words, state: player.state,
      favourites: player.favourites.list.wrapped, reciters: player.library.reciters, surahs: player.library.surahs,
      playable: player.playable)
  }

  /// Shows a template's list again where its rows changed, and a tab's title, which the root's rows give. Says whether
  /// the tab's title changed.
  @discardableResult
  private func show(_ template: CPListTemplate, _ shelf: Shelf) -> Bool {
    guard let listed = template.userInfo as? Listed else { return false }
    let tab = listed.parent == CarLists.root ? carList(CarLists.root, shelf)?.flatMap(\.rows).first { $0.id == listed.id }?.title : nil
    let retitled = tab != nil && template.tabTitle != tab
    if retitled { template.tabTitle = tab }
    let sections = carList(listed.id, shelf) ?? []
    guard listed.sections != sections else { return retitled }
    listed.sections = sections
    template.updateSections(
      sections.map { section in CPListSection(items: section.rows.map { item($0, in: listed.id) }, header: section.title, sectionIndexTitle: nil) })
    return retitled
  }

  private func refresh() {
    guard let interface else { return }
    let shelf = shelf()
    if let bar = interface.rootTemplate as? CPTabBarTemplate {
      let tabs = bar.templates.compactMap { $0 as? CPListTemplate }
      let ids = (carList(CarLists.root, shelf) ?? []).flatMap(\.rows).map(\.id)
      // The tab bar shows a tab's new title, after a change of language, only once it's given its tabs again; and
      // Recent comes in among them once it has a surah.
      let retitled = tabs.map { show($0, shelf) }.contains(true)
      if ids != tabs.compactMap({ ($0.userInfo as? Listed)?.id }) {
        bar.updateTemplates(ids.map { id in tabs.first { ($0.userInfo as? Listed)?.id == id } ?? list(id, parent: CarLists.root) })
      } else if retitled {
        bar.updateTemplates(bar.templates)
      }
    }
    for case let template as CPListTemplate in interface.templates { show(template, shelf) }
    retitle(shelf)
  }

  /// CarPlay gives a list its title once, so a group whose row has a new title, in another language, is opened again in
  /// its place under it, with what was opened over it, such as Now Playing.
  private func retitle(_ shelf: Shelf) {
    guard let interface else { return }
    let stack = interface.templates
    let stale = stack.indices.dropFirst().first { i in
      opened(stack[i], shelf).map { $0.title != (stack[i] as? CPListTemplate)?.title } ?? false
    }
    guard let stale else { return }
    let again = stack[stale...].map { template in
      opened(template, shelf).map { list($0.id, title: $0.title, parent: $0.parent) as CPTemplate } ?? template
    }
    interface.pop(to: stack[stale - 1], animated: false) { [weak self] _, _ in self?.push(again[...]) }
  }

  /// A group a row opened: its id, the list of its row, and that row's title now.
  private func opened(_ template: CPTemplate, _ shelf: Shelf) -> (id: String, parent: String, title: String?)? {
    guard let listed = (template as? CPListTemplate)?.userInfo as? Listed, listed.parent != CarLists.root else { return nil }
    return (listed.id, listed.parent, carList(listed.parent, shelf)?.flatMap(\.rows).first { $0.id == listed.id }?.title)
  }

  /// Pushes templates one after another, each once the one before is shown.
  private func push(_ templates: ArraySlice<CPTemplate>) {
    guard let next = templates.first else { return }
    interface?.pushTemplate(next, animated: false) { [weak self] _, _ in self?.push(templates.dropFirst()) }
  }

  /// A row of the list `parent`: a group opens its surahs or reciters; a surah plays in its voice, from its place, and
  /// opens Now Playing.
  private func item(_ row: CarRow, in parent: String) -> CPListItem {
    let item = CPListItem(text: row.title, detailText: row.detail)
    item.isEnabled = row.enabled
    item.isPlaying = row.current
    if let plays = row.plays {
      item.handler = { [weak self] _, done in
        Player.shared.send(.playSurah(surah: plays.surah, reciter: plays.reciter, now: now()))
        self?.interface?.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
        done()
      }
    } else {
      item.accessoryType = .disclosureIndicator
      item.handler = { [weak self] _, done in
        guard let self else { return done() }
        interface?.pushTemplate(list(row.id, title: row.title, parent: parent), animated: true, completion: nil)
        done()
      }
    }
    return item
  }

  /// A button that steps back or on by ayah from where the player is.
  private func step(_ by: Int, _ symbol: String) -> CPNowPlayingImageButton {
    CPNowPlayingImageButton(image: UIImage(systemName: symbol)!) { _ in Player.shared.stepAyah(by: by) }
  }
}
