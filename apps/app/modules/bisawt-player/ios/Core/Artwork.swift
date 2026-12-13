import Foundation

/// A surah's picture in the app, which keeps the module's folder of them whole (withCatalog in plugin/index.ts), named
/// by its number as scripts/surah-art.ts writes them.
func artworkFile(_ surah: Int) -> String { String(format: "artwork/%03d.webp", surah) }
