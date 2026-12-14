# Web deployment

bisawt.ieasybooks.com is the Expo app's web export, served by the `bisawt-web` Worker (`apps/app/wrangler.jsonc`): its files as Workers static assets, and every page by the Worker (`apps/app/worker/`), which writes each address's head into the page the export rendered for its kind. Recitations and the catalog come from `bisawt-audio.ieasybooks.com`, the `bisawt-audio` R2 bucket. [ieasybooks/infrastructure](https://github.com/ieasybooks/infrastructure) owns the zone, the bucket and the Worker's custom domain (`cloudflare/bisawt.tf`); this repository owns the Worker's code and assets. Both addresses move to bisawt.com once it's registered: then `SITE` in `apps/app/src/site.ts` and `BUCKET` in `apps/app/src/player/config.ts` change with them, and the apps need an update for the site's links to open them there ([app links](#app-links)).

## Pages

| Address | Page | Status |
| --- | --- | --- |
| `/ar`, `/en` | the listen page | 200 |
| `/ar/about`, `/support`, `/privacy`, `/terms` | the text pages | 200 |
| `/ar/<reciter>/<surah>` | a surah's ayat in a reciter's voice | 200 |
| `/ar/<reciter>/<surah>/<ayah>` | the same page, from that ayah, as Share links it | 200 |
| `/` | to the listen page in the language the listener chose in the ⋯ sheet, which a cookie keeps, or Arabic | 302 |
| a trailing slash, a surah by its number (`/en/alafasy/18`) | to the page's own address | 308 |
| `/ar/<reciter>/<surah>` for a reciter the site doesn't list yet | the surah's page, its head naming the surah and kept out of search | 200 |
| `/ar/app`, `/en/app`, once a store lists the apps | the apps in their stores, kept out of search; a phone goes on to its store ([the apps on phones](#the-apps-on-phones)) | 200 |
| `/app`, once a store lists the apps | to the app page in the language chosen, or Arabic | 302 |
| `/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json` | the files that let the apps open the site's links, as JSON ([app links](#app-links)) | 200 |
| an unknown surah or ayah, or anything else | the not-found page, in the address's language, or the one chosen, or Arabic | 404 |

`apps/app/src/pages.ts` says which page an address is, from the catalog's reciters and the surahs, and writes its head: the title the browser's tab also shows; a description composed in each language, a surah's naming its reciter and his style («استمع إلى سورة الكهف مرتّلةً بصوت مشاري العفاسي، وتابع آياتها وهي تُتلى.»); its canonical address and its address in each language (`hreflang`, Arabic for other languages, as it's the app's own); and its Open Graph card. A surah's card shows the surah's picture, its name in New Madina on the sky (`apps/app/assets/surahs/`, drawn by `scripts/surah-art.ts`), served at `/surahs/018.png`, small beside the title. The other pages show the site's card, wide, in their language: the app's word on the dial at night, as in Google Play's feature graphic, with «استمع إلى القرآن الكريم» or "Bisawt · Listen to the Quran" under it (`apps/app/public/share/`, drawn by `scripts/share-card.ts`), served at `/share/ar.png` and `/share/en.png`. An ayah's page names the ayah in its title and description, and its surah's address as canonical, as it is that page from another ayah. The Worker also sets `lang` and `dir` on `<html>`, which the app used to set only once it ran.

### One page per kind, not a page per address

Expo renders a page per route and language. The app reads its address only once it runs in a browser, so the page Expo renders for `/ar/[reciter]/[surah]` is the page it would render for any surah: rendering `/ar/alafasy/al-kahf`, `/ar/muaiqly/al-baqarah`, `/ar/sudais/an-nas` and the ayah `/ar/alafasy/al-kahf/10` ahead of time gave each byte for byte that page, in both languages (10 December 2026, Expo 58). Only the head differs, and the Worker writes it. So two pages serve all 12,540 surah addresses and every ayah's, exactly as rendering each ahead of time would, without Shawared's pre-renderer, minutes of rendering, 390 MB of near-identical pages uploaded on each deploy (every page names the build's scripts), or Workers' limit on static asset files (20,000 per version on the Free plan), which about 88 reciters would pass. The release checks that an ayah's page still renders as its surah's, as the Worker serves both from one.

The not-found page is a page of its own (`scripts/web-release.ts`), without the app's scripts, which would read its address and turn it into another page. It shows a line and a way to the listen page on the morning sky, in the system's font.

Every page names the colour at the top of its sky as its `theme-color`, which phones' browsers paint their own bar in: the morning sky's as rendered, then the sky's or the theme's as the app runs (`app/_layout.tsx`), so the bar and the page meet without a seam.

The apps and the web take new reciters from the catalog in our storage, which can list them before the site deploys again, and share links to them. They open a link to a reciter their catalog doesn't list yet with the reciter at hand, until the refreshed catalog has him. So the site answers a surah's address for a reciter it doesn't list (an id of lower-case letters, digits and hyphens) with the surah's page, under a head that names only the surah and keeps it out of search, rather than a 404.

## App links

Links to the site open the apps at the same page, as iOS universal links and Android's verified App Links. Expo Router routes an incoming `https://bisawt.ieasybooks.com/…` link by its path, as it does a `bisawt://` one, and the apps have the same routes as the site, so a surah's link opens that surah, and an ayah's that ayah.

- `apps/app/public/.well-known/apple-app-site-association` and `assetlinks.json`, which the export copies as they are. The release serves Apple's, which has no extension, as JSON (`_headers`). Apple and Google fetch both from the site's host without following redirects; `tests/hosting.spec.ts` and `scripts/check-live.ts` check that they answer that way.
- `apps/app/plugins/links.ts` gives iOS the associated domain `applinks:<SITE's host>` and Android a verified filter (`autoVerify`) for SITE's host and the paths Apple's file claims, so the paths are written once, in Apple's file.
- The paths are the pages the apps have: the bare domain (which opens the listen page), the listen page, a surah and an ayah, in Arabic and English (`/`, `/ar`, `/ar/*/*`, `/ar/*/*/*` and the `/en` twins). About, privacy, terms and support stay on the web, as the stores link them, and so does the app page, which leads to the stores. `scripts/app-links.test.ts` keeps Apple's file in step with the routes: a new route fails it until it's claimed or listed as web-only.
- Apple's file names the app as `KJ597HLVMB.com.bisawt.app` (the team and the bundle ID, `app.json`). The App ID needs the Associated Domains capability ([releasing.md](releasing.md)): the App Store build, and the owner's iPhone builds, carry the domain.
- `assetlinks.json` names the keys that sign the copies the stores serve: the upload key the ieasybooks apps share (`9D:E6:FD…`), which signs the APK AppGallery serves, as in Shawared, and Google Play's app signing key (`B5:C0:6B…`), which signs what Play installs (Play Console, Protected by Google Play › App signing): without it, links wouldn't open the app installed from Play.

Apple's CDN fetches the file again within a day or so of a change: `curl https://app-site-association.cdn-apple.com/a/v1/bisawt.ieasybooks.com` shows what devices get. Google's view is at `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://bisawt.ieasybooks.com&relation=delegate_permission/common.handle_all_urls`. Links open the apps from other apps, such as Messages, WhatsApp or a search result, not from a page of the site or an address typed into the browser.

To try a link on Android before the site serves the files, approve the domain for the installed app by hand: `adb shell pm set-app-links --package com.bisawt.app 2 bisawt.ieasybooks.com`, then `adb shell am start -a android.intent.action.VIEW -d https://bisawt.ieasybooks.com/ar/alafasy/al-kahf/10`.

### Moving to bisawt.com

`SITE` in `apps/app/src/site.ts` names the host for both, so the move is that line, and then:

- bisawt.com serves the same two files (they move with the Worker), and Apple's CDN and Google fetch them there;
- an app update, since the associated domain and Android's filter are built into each version: versions before it open only bisawt.ieasybooks.com's links, so keep that host serving the files, or redirecting everything but them, until few listeners run those versions;
- the QR codes of the app page are drawn again (`bun scripts/store-qr.ts`, which `scripts/store-qr.test.ts` asks for).

## The apps on phones

The site offers the apps on phones as Shawared's does (`apps/app/src/stores/`; `apps/app/src/app/+html.tsx` writes the offer into each page's head and body):

- Safari on iPhones and iPads gets Apple's own banner (`apple-itunes-app`), which opens the app at the page, or offers it from the App Store.
- Other phones' browsers get the app bar above the page, drawn before the app's scripts run, with `#root` moved down to make room: the app's icon, one line («استمع في تطبيق بصوت», "Listen in the Bisawt app"), Open and ×, on the page's sky at its top and in its ink, which the app hands the bar as the sky changes (`AppBar.tsx`, `AppBarSync`). Android's browsers open the app at the same page through its `bisawt://` address, with Google Play as the fallback; apps' browsers on Android and other iOS browsers go to the store page, Huawei phones to AppGallery's. Computers, HarmonyOS NEXT and installed web apps get no bar, and neither does the app page. Open pauses the player; × hides the bar for the visit.
- `/app` (the address to share for the apps) goes to `/ar/app` or `/en/app`, whose head sends a phone on to its store before the app's scripts run: iPhones and iPads to the App Store, Huawei's browser and apps' web views on Huawei phones to AppGallery, other Android phones to Google Play. A computer, or a phone whose store isn't known, gets the page: the stores' own badges, and on wide windows a QR code of the page (`scripts/store-qr.ts`). The page stays out of the sitemap and search; the apps' route opens the listen page.

The site takes the stores' IDs from `IDS` in `apps/app/src/stores/stores.ts`: App Store Connect's Apple ID for the app, Google Play's package name (`com.bisawt.app`) and AppGallery Connect's app ID, which `apps/app/store/store.json` has too, from the day the app is created there, as the release needs it ([releasing](releasing.md#before-the-first-release)); `stores.test.ts` holds Google Play's to the apps' package and AppGallery's to `store.json`'s. A store without one is offered nowhere, and with none there is no banner, no bar, and no app page: `/app` is a 404. Set each once the apps are sent to its store, and the next deploy offers it: its link answers once the store publishes the app. The App Store has listed it since 14 December 2026; Google Play's and AppGallery's went in that day, while both reviewed the first release.

The browser checks of the bar and the page (`tests/stores.spec.ts`) run against a dev server with stand-in IDs, `EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1`, which `playwright.config.ts` sets on the server it starts; give it to a server you start for `BASE_URL`. The release refuses them.

## Builds

| Command | What |
| --- | --- |
| `bun run web:build` | The release in `apps/app/dist`: Expo's export, then `scripts/web-release.ts` |
| `bun run web:preview` | The release as Cloudflare serves it, under `wrangler dev` on 127.0.0.1:8787 (`-- --port N` for another) |
| `bun run test:hosting` | `tests/hosting.spec.ts` against the release under `wrangler dev`, or `BASE_URL` |
| `bun run test:e2e` | What a listener does (`tests/web.spec.ts`) and the site's offer of the apps (`tests/stores.spec.ts`), on a phone's screen and a computer's, against the dev server it starts, or `BASE_URL` |
| `bun run deploy:check` | The release, then Wrangler's deployment dry run |

The export clears Metro's cache (`--clear`): Metro inlines the app config into `expo-constants` when it transforms that file, and would keep an older catalog's MD5 there (below).

Expo names the files of packages under `node_modules/.bun` by folders with `@` and `+` (`@expo-google-fonts+inter@0.4.2`), and Cloudflare answers such an address with a 307 to its percent-encoded form: a round trip before each font. So the web export (`BISAWT_WEB_EXPORT=1`) gives them plain addresses through a Metro asset plugin (`apps/app/plugins/plain-asset-paths.js`, Shawared's), and the release fails if a page or script still names one.

`scripts/web-release.ts` finishes the export, laid out and cached as `apps/app/worker/site.ts` names it for the release, the Worker and the live check:

- The pages the Worker serves, under `_worker/`, which no address serves as it is (`run_worker_first`): each language's listen page, text pages, surah page and app page. Expo's other copies, under group names and for the routes' own names, go.
- The not-found page in each language.
- `_worker/site.json`: the catalog's reciters (which addresses are pages), the pages' inline scripts by their hashes for the Content-Security-Policy, the origin of the audio address the app was built with, and the stores that list the apps (with none, no app page). It fails on a build with the stores' stand-in IDs.
- The surahs' pictures, `sitemap.xml` (every page in both languages, 12,550 addresses with 55 reciters) and `robots.txt`.
- `_headers`: files whose names carry their content's hash (`_expo/static`, `assets`) are cached for a year as immutable; it fails if one has no hash. Apple's app-links file, which has no extension, is served as JSON. Everything else, pages included, is revalidated on each visit (`public, max-age=0, must-revalidate`), so a deploy shows at once. A missing file reaches the Worker, which answers with the not-found page, so the rule never marks a 404 immutable.
- It fails if the export doesn't fit Workers' static assets: 20,000 files (the Free plan's limit), 25 MiB each (300 files today; Skia's WebAssembly, 7.7 MiB, is the largest).

### Headers

Pages carry a Content-Security-Policy: scripts from the site and its pages' inline scripts by their hashes; `'wasm-unsafe-eval'` for Skia's WebAssembly; the visit statistics' beacon from `static.cloudflareinsights.com`, which reports to `cloudflareinsights.com` (`connect-src`); styles inline, as React Native Web sets them; recitations and the catalog from `bisawt-audio.ieasybooks.com` (`media-src`, `connect-src`); no plugins, no base, no forms, and no framing. Every page and file has `X-Content-Type-Options: nosniff`; the Worker's redirects, which have no body, don't. HSTS comes from the zone, as for every ieasybooks.com address. The bucket's CORS allows only `https://bisawt.ieasybooks.com`, so on localhost the app can't refresh its catalog and keeps the one it ships; playing needs no CORS.

### Visit statistics

The site counts its visits with Cloudflare's Web Analytics, as mofied.com and shawared.com do: the ieasybooks.com zone has it on (`cloudflare_web_analytics_site` with `auto_install` in `ieasybooks/infrastructure`), and Cloudflare writes its beacon into each page as it serves it. It sets no cookies and keeps aggregate numbers only: visits, pages, countries, referrers and how fast pages load, on the Cloudflare dashboard's Web Analytics page for the zone, filtered by `bisawt.ieasybooks.com`. The privacy policy says so (`apps/app/src/about/texts.ts`), and the apps collect nothing. Local builds and the browser checks run without it.

## The first visit

What a first visit downloads, compressed (brotli at 4, as Cloudflare compresses on the fly), measured on 10 December 2026 with 55 reciters, before and after the work of that day:

| Page | Before | After |
| --- | --- | --- |
| Listen page, phone (`/ar`) | 3.35 MB, and 1.5 MB more of catalog on the live site | 2.89 MB |
| Ayat page, phone (`/ar/muaiqly/al-baqarah`) | 6.72 MB, and the catalog | 6.31 MB |
| Listen page, wide (`/en`), with the ayat beside the dial | 6.72 MB, and the catalog | 6.26 MB |

- The Quran's text loads a surah at a time ([quran.md](quran.md)): the first script lost 0.4 MB compressed, and an ayat page loads its surah (Al-Baqarah, the longest, is 32 KB).
- The catalog from our storage downloads only when it changed: the app asks for its headers first, and our storage's ETag for it is the MD5 of its bytes, which the build gives the app (`app.config.ts`).
- A page waiting on a paused surah reads its recording's header only: before, a page opened at Al-Baqarah buffered 6.5 MB of its recording in 15 seconds, and kept going.

What remains, on the listen page: the first script, 1.9 MB, most of it the catalog's timings for every reciter, which the web player reads synchronously; the fonts, 0.9 MB (New Madina for the dial's names, 0.47 MB, and both interface fonts in either language). The ayat page and wide windows add Skia's WebAssembly, 3.1 MB. `tests/hosting.spec.ts` keeps the listen page under 3.4 MB gzip and checks that a page loads no surah's text but the playing one's and its own.

## Checks

`.github/workflows/check.yml` runs on pull requests, and on main called with the commit: `bun run check`, the release with `bun run web:build` and its hosting checks (`bun run test:hosting`), the browser checks against a dev server (`bun run test:e2e`, its own job), the debug builds of the apps, and fastlane loading the apps' release lanes.

## Deploys

Each commit pushed to main deploys once its checks pass, as in Shawared. `.github/workflows/release-please.yml` runs `check.yml` on the pushed commit, marks it with a **Checks** status saying how they ended, and once they passed calls `.github/workflows/web.yml`, which:

1. gets `BISAWT_WEB_DEPLOY_TOKEN` from the vault, a token that can deploy the `bisawt-web` Worker and nothing else;
2. compares the commit with the one live (`scripts/deploy-order.ts`);
3. builds the release and deploys it with `wrangler deploy --message <commit> --tag <its first 12 digits>`;
4. runs `scripts/check-live.ts`: the listen page loads this build's scripts (it waits while locations catch up), the sitemap and `robots.txt` are this build's, a page of each kind (in Arabic or English) answers in its language, naming its address, with a policy that lets it play from our storage and the build's caching, an unknown surah's address is a 404, a hashed script is immutable (the hosting checks run these against the release before it's deployed), and the first reciter's Al-Kahf answers a ranged request from the site's origin with its bytes and CORS for the site.

`release-please.yml` also keeps release-please's release pull request open, and releases the apps to the stores (`release.yml`) from the commit it tags when that pull request merges ([releasing](releasing.md)).

The site only moves forward along main. Each deploy records its full commit SHA as its Worker version's message, and `deploy-order.ts` reads the commit of the version serving all of the site's traffic, then asks GitHub how the new commit compares:

| The commit, against the live one | What happens |
| --- | --- |
| Newer | It deploys. |
| The same | Nothing uploads; the site is checked again, which is what re-running a deploy whose live check failed does. |
| Older | It's skipped: a newer commit is live. If main no longer holds the live commit (it was rewound), the run fails instead, so a commit taken off main doesn't stay live unnoticed. |
| Diverged, or the live version records no commit, or traffic is split between versions | The run fails; sort the site out by hand first. |

Deploys wait for each other in one queue (`queue: max`, up to 100) from reading the live commit to checking the site, so none can go live in between, and a commit that waited behind a newer one is skipped instead of putting the site back.

### Who deploys

The vault serves the deploy token only in runs Ali (AliOsm) started, and only to these two callers: `web.yml` run by hand on main, and `web.yml` called from `release-please.yml` on main (`release_roles` in ieasybooks/infrastructure's `cloudflare/vault-secrets.tf`). When someone else pushes, the checks still run and set the status, and the run ends with a note instead of deploying. Re-running it doesn't help, as a re-run keeps the pusher's identity. Ali deploys it by running **Release web** on main (Actions, Run workflow), which deploys main's newest commit once its **Checks** passed.

### By hand

From a clean checkout of the commit, with the deploy token from the vault (from an ieasybooks/infrastructure checkout beside this one) or your own Wrangler login:

```sh
bun install --frozen-lockfile && bun run web:build
cd ../infrastructure
mise run vault:run BISAWT_WEB_DEPLOY_TOKEN=CLOUDFLARE_API_TOKEN -- \
  bun run --cwd ../bisawt/apps/app deploy --message "$(git -C ../bisawt rev-parse HEAD)" --tag "$(git -C ../bisawt rev-parse --short=12 HEAD)"
cd ../bisawt && bun scripts/check-live.ts
```

Always pass the full SHA as the message: without it, the next deploy stops because the live version doesn't record its commit. The Worker Terraform made to hold the name recorded none, so the first deploy is by hand. A deploy of a commit that isn't on main, such as the pull request's branch before it merges, is fine until main moves past it: if the merge keeps the branch's commits, main's next commit is newer and deploys; if it squashes or rebases them, the next deploy finds the two diverged and stops, and main's commit is deployed once by hand.

To go back, revert the change on main: the revert is a new commit and deploys like any other. `bun run --cwd apps/app wrangler rollback` goes back at once, to a version that recorded its commit; the next push deploys main again.

### Vault access check

Run **Release please** on main with **access-check** ticked. It deploys and releases nothing: it checks that the vault gives `web.yml`'s jobs Bisawt's deploy token, and refuses them Shawared's and Mofied's, the store secrets and the audio upload keys, and the same for `release.yml`'s jobs and the store secrets ([releasing](releasing.md#secrets)).
