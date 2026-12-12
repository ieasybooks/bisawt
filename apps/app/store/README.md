# Store listings

Everything the App Store, Google Play and AppGallery show besides the apps themselves, in Arabic and English. Each release sends it to the three stores and overwrites edits made in their consoles, so change the listings here. The format is [ieasybooks/release](https://github.com/ieasybooks/release)'s, which Shawared and Mofied share; its README lists every file, the stores' limits and the image sizes. `bun run store:check` checks this folder against them, with the release notes of `apps/app/package.json`'s version.

- `store.json`: the app's name in messages, each language's locale code in each store, and the App Store's links: support is [Contact & support](https://bisawt.ieasybooks.com/ar/support), privacy is [the privacy policy](https://bisawt.ieasybooks.com/ar/privacy) (both `apps/app/src/about/texts.ts`), in Arabic, the app's first language, as each store takes one link for every language. Its `audit` holds the console settings a release doesn't send ([releasing](../../../docs/releasing.md#store-settings-a-release-doesnt-send)). The AppGallery app ID joins it once the app exists in AppGallery Connect, and every check fails until then.
- `ar/`, `en/`: the name, the App Store's name and subtitle, the short and full descriptions, and the App Store's keywords.
- `release-notes/<version>/<language>.txt`: what's new in each release, at most 500 characters.
- `review-notes/`: what App Review and AppGallery's reviewers read: the app needs no account, and how to try Siri and the car.
- `screenshots/`: drawn by `bun run store:screenshots`, so redraw them when the app's look changes:
  - sizes: an iPhone 6.9" (1320x2868) and an iPad 13" (2064x2752) for the App Store, and a phone for Google Play and AppGallery;
  - the stores' icons, drawn from the app's icon;
  - Google Play's feature graphic.
