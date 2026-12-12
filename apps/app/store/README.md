# Store listings

Everything the App Store, Google Play and AppGallery show besides the apps themselves, in Arabic and English. Each release sends it to the three stores and overwrites edits made in their consoles, so change the listings here. The format is [ieasybooks/release](https://github.com/ieasybooks/release)'s, which Shawared and Mofied share; its README lists every file, the stores' limits and the image sizes. `bun run store:check` checks this folder against them, with the release notes of `apps/app/package.json`'s version.

- `store.json`: the app's name in messages, each language's locale code in each store, and the App Store's links: support is [Contact & support](https://bisawt.ieasybooks.com/ar/support), privacy is [the privacy policy](https://bisawt.ieasybooks.com/ar/privacy) (both `apps/app/src/about/texts.ts`), in Arabic, the app's first language, as each store takes one link for every language. Its `audit` holds the console settings a release doesn't send ([releasing](../../../docs/releasing.md#store-settings-a-release-doesnt-send)). The AppGallery app ID joins it once the app exists in AppGallery Connect, and every check fails until then.
- `ar/`, `en/`: the name, the App Store's name and subtitle, the short and full descriptions, and the App Store's keywords.
- `release-notes/<version>/<language>.txt`: what's new in each release, at most 500 characters.
- `review-notes/`: what App Review and AppGallery's reviewers read: the app needs no account, and how to try Siri and the car.
- `screenshots/` holds only the finished store images.

## Store images

The five scenes show Maher Al-Muaiqly at Al-Baqarah 255 in Arabic and English. Ayat al-Kursi is lit under the afternoon sky, then come the dial at night, favourite reciters, Downloads and the sleep timer. Each composition frames the real screen with a tuning dial. Each tick stands for one of Al-Baqarah's 286 ayat, with the warm dot at 255. Google Play's feature graphic puts the same dial around «بصوت».

### Redraw anywhere

After `bun install`, install Chromium once with `bun run playwright install chromium`. From the repository root, run

```sh
bun run store:screenshots compose art
```

- `compose` uses Playwright and the app's fonts to set the headlines and position the captures. Edit the words, crops and dial in [store-design.ts](../../../scripts/store-design.ts). The iPhone (1320 × 2868) and iPad (2064 × 2752) have separate layouts. Google Play and AppGallery share the same five Android phone images per language (1080 × 1920, 24-bit RGB PNG, each under 2 MB).
- `art` redraws Google Play's 1024 × 500 feature graphic. The stores' icons are drawn with the app's own by `bun scripts/icons.ts`.

### Recapture on a Mac

When the app's appearance changes, build the Release targets as described in [store-screenshots.ts](../../../scripts/store-screenshots.ts). Run `bun run store:screenshots iphone ipad android` to take fresh captures in the iOS Simulator and Android emulator. Name only the devices that need new captures. The lossless WebP originals live in [scripts/store-captures](../../../scripts/store-captures), one copy per device, language and scene.

Run `compose art` again, inspect the crops and headlines, then commit both the new captures and the finished images. With no arguments, `bun run store:screenshots` runs all capture and drawing steps on the Mac.
