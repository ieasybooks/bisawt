// swift-tools-version: 6.0
// The player's plain Swift, the playback rules and the catalog, as a package of
// its own so their tests run without the app: `swift test` in this folder. The
// app's module builds the same files.
import PackageDescription

let package = Package(
  name: "BisawtCore",
  platforms: [.macOS(.v13), .iOS(.v16)],
  targets: [
    .target(name: "BisawtCore", path: "Core"),
    .testTarget(name: "BisawtCoreTests", dependencies: ["BisawtCore"], path: "Tests"),
  ]
)
