# Releasing

bisawt.ieasybooks.com deploys every commit pushed to main ([web deployment](web-deployment.md)). The iOS and Android apps are released as Shawared's are: [release-please](https://github.com/googleapis/release-please) versions them from the commit messages, and each version goes to the App Store, Google Play and AppGallery, whose reviewers publish it.

| Component                          | Folder                                                 | Tag              | Ships                                                                       |
| ---------------------------------- | ------------------------------------------------------ | ---------------- | --------------------------------------------------------------------------- |
| apps                               | `apps/app`, with the store listing in `apps/app/store` | `v0.2.0`         | The iOS and Android apps to the stores (`Release apps`, `release.yml`)      |
| catalog, justify, player and quran | `packages/*`                                           | `player-v0.2.0`  | Nothing themselves: their release raises the apps, which use every package |

Each component's version is its `package.json`'s. `release-please-config.json` sets the components up and `.release-please-manifest.json` holds their released versions. The apps' component has no name (an empty `package-name` and no `component`), as their tags have none (`v<version>`): with a name, release-please 17 doesn't tag a release pull request that raises only the apps, and 0.3.0 (#14) had to be tagged by hand. The packages are components because the apps ship them all (the catalog, the playback rules, the Quran's text and its justification): a `fix:` in a package releases it, and release-please's `node-workspace` plugin then raises the apps. The iOS build number and the Android version code follow from the apps' version ([ieasybooks/release](#the-shared-release-tooling): 1.2.3 builds as 1002003), so a release never needs one raised by hand. New reciters and timing fixes aren't part of any release: the apps refresh the catalog from our storage ([catalog](catalog.md#what-the-app-ships)), and a release only updates the copy they ship with.

## Commit messages

Commit titles follow [Conventional Commits](https://www.conventionalcommits.org/), and they decide the versions, whether a commit comes through a pull request or is pushed to main. With rebase merges every commit title counts; with squash merges, the pull request's title.

- `fix:` raises the patch version (0.2.0 → 0.2.1), and `feat:` the minor one (0.2.0 → 0.3.0). Before 1.0, a breaking change (`feat!:`, or a `BREAKING CHANGE:` footer) raises the minor version too.
- `chore:`, `docs:`, `test:`, `ci:`, `build:`, `refactor:` and `style:` release nothing. A title that isn't a Conventional Commit releases nothing either, so a change to the apps under one never reaches the stores until a later `fix:` or `feat:` does.
- A commit counts for each component whose folder it changes. Changing a package releases that package, then the apps.

A scope (`fix(player): …`) only labels the changelog entry.

So everything that ships in the apps lives in `apps/app` or `packages/`. The root holds tooling: the pinned tools, tests, CI, scripts (the catalog's builder and uploader among them) and docs. A `fix:` that changes only the root releases nothing, and the **Commits** check on pull requests (`.github/workflows/commits.yml`, `ieasybooks-release routing`) fails on one: every releasing commit, and a releasing title across the pull request's files, must change a component. Give such a change a type that releases nothing, or move what ships into its component.

The first release counts from `bootstrap-sha`, main's first commit, with every component at 0.1.0 as if released. Pull request #1, which brings the whole app in hundreds of commits, is squash-merged under its title, `feat: Bisawt v1`: release-please reads that one commit, and the first version is **0.2.0**, every package's too. Rebase-merged, its first changelog would list every fix to code no store ever had. Over thirty of its commits are `feat:` or `fix:` titles on the catalog's builder at the root, so its **Commits** check fails; squash-merged, none of them reaches main.

## Releasing

1. Merge commits to main. After each push, the **Release please** workflow (`.github/workflows/release-please.yml`) opens or updates the release pull request, **chore: release main**, with each raised component's new version and its `CHANGELOG.md`.
2. When it raises the apps, write that version's store release notes in `apps/app/store/release-notes/<version>/ar.txt` and `en.txt` (at most 500 characters each), and anything else in `apps/app/store/` that should change, such as redrawn screenshots (`bun run store:screenshots`), in an ordinary pull request (`docs: …`, which releases nothing). Every store shows the same notes, so they name no other platform: App Review turned down 0.3.0's notes for naming Android Auto, and they were rewritten in App Store Connect to match these. The release pull request's **Release check** status fails until main has them. `bun run store:check` checks the same on your Mac, once `apps/app/package.json` has the new version.
3. Ali (`AliOsm`) squash-merges the release pull request. release-please tags the apps and creates their GitHub release. In the same run, the workflow runs every check (`check.yml`) on the merge commit, marks it with a **Checks** status saying how they ended, and once they passed deploys it to bisawt.ieasybooks.com (`web.yml`) and releases the apps from it (`release.yml`). Each release job checks out exactly that commit, never the tag by name, and first checks that the tag still points at it and that no newer apps release exists.

If that run fails before release-please tags the merge, the next push's run tags it instead. That run checks the merge commit on its own, marks it, and releases the apps from it, while it checks and deploys the commit it was pushed for. The **Release please** runs take their turns (`queue: max`), so none is cancelled while it waits, and so do the releases: an older release whose checks finished after a newer one's would otherwise replace it in the queue, then stop as superseded, so neither shipped.

GitHub's checks on the release pull request wait for someone to approve them, since GitHub Actions opened it. They're not needed: the merge is checked on main before anything ships, and its **Release please** run keeps `bun.lock` in step with the new versions and sets the **Release check** status.

Only Ali's merge ships, because the vault serves the release secrets only in runs he started. If someone else merges the release pull request, the tag, the GitHub release and the checks still run, and the run ends with a note instead of shipping. Ali then runs **Release apps** (with **dry-run** unticked) on the `v` tag and **Release web** on main from the Actions tab.

Pushing a version tag by hand releases too: `v<version>`. The tag must match the apps' version on that commit, the commit's **Checks** status must say main's checks passed on it, so tag a commit from main, and no newer apps release may exist. The **Checks** status is the latest run's: a re-run whose checks fail, or that is cancelled, turns an earlier success into a failure or error.

## What the apps workflow does

| Job           | Runner        | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Check         | Linux         | Checks that the tag points at the commit being released (and, for a tag pushed by hand, that main's checks passed on it) and that no newer apps release exists, checks the version and `apps/app/store/` with the version's release notes, then runs the typecheck and unit tests.                                                                                                                                                                                                          |
| Build iOS     | macOS         | Generates the Xcode project, signs the App Store build with the Apple Distribution certificate in a throwaway keychain, with an App Store provisioning profile it reuses or creates through the App Store Connect API, and uploads it to App Store Connect, leaving the App Store version to the next job. A reused profile that lacks an entitlement the app asks for (Siri, Associated Domains, CarPlay once granted) is made again; if the App ID lacks the capability, the job stops and names it. |
| App Store     | Linux         | Waits for Apple to process the build, pulls an older version still waiting for review or in review back out and waits until Apple has finished (giving up, without submitting, after 15 minutes), checks that the version has App Review's contact, which only App Store Connect holds, then sends the listing, screenshots and reviewer notes and submits the version for review. Once a version is live, each new one is released once approved; until then a version waits, approved, to be released by hand. A newer version in review stops it instead, untouched. |
| Build Android | Linux         | Generates the Android project and builds the AAB and APK for `armeabi-v7a`, `arm64-v8a` and `x86_64` (no phone runs 32-bit `x86`), signed with the apps' shared upload key (`withReleaseSigning` in `apps/app/plugins/android.ts`), and checks the signer.                                                                                                                                                                                                                                |
| Google Play   | Linux         | Sends the AAB to the production track with the listing, release notes and changed images. With Managed Publishing off, Google publishes it once approved. Google Play takes only a draft for an app it has never published, so the app's first release goes up as a draft: send it for review in Play Console's Publishing overview. Where Google wants the app's changes sent for review by hand, the release goes up unsent, and nothing is in review until someone sends it there too. Either way the job stays green and says so in a notice on the run's summary.                                                                                                                                                     |
| AppGallery    | Linux         | `ieasybooks-release appgallery publish`: uploads the APK, updates the texts and any changed images, and submits the version, released once approved. While a version is still in review it stops before changing anything: the Publishing API can't cancel a review, so cancel it in AppGallery Connect and re-run the job.                                                                                                                                                               |

The store jobs are independent: one failing doesn't stop the others. `check.yml` builds debug versions of both apps on every pull request, iOS with the same Xcode, and checks that fastlane loads the lanes; only releases and dry runs sign and upload.

The iOS build runs on GitHub's Xcode 27 image (`runs-on: xcode-27`, macOS 27) with Xcode 27.2, as on the Mac: Siri's App Intent (`apps/app/modules/bisawt-player/ios/App/PlayAudio.swift`) builds only with iOS 27's SDK. On 12 December 2026 GitHub's macOS 26 images went up to Xcode 26.6, and the Xcode 27 image had 27.0, 27.1 (its default) and 27.2. Move `release.yml` and `check.yml` to a newer Xcode together.

## When a release fails

A re-run keeps the identity of whoever started the run, so it gets the release secrets only for a run Ali started.

Every job that uploads first checks that no newer apps release exists (`ieasybooks-release not-superseded`), and stops if one does. So re-running an older release's failed job after a newer release can't pull the newer one out of App Store review, and an older release whose checks finished after a newer one's uploads nothing. Re-run the newer release instead, or release a newer version.

| What failed                             | What to do                                                                                                                                                                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The checks on the release commit        | If it was a flaky check, **Re-run failed jobs** in that run: it re-runs the checks, then the release jobs. If the commit is broken, fix it with a `fix:` commit and release the next version. The tag and GitHub release of the version that didn't ship stay; note that in its release notes. |
| A store job                             | Fix the cause and **Re-run failed jobs** in the run that failed. The table below says what each job does again.                                                                                                                                                                                |
| Nothing shipped: someone else merged    | Run **Release apps** (dry-run unticked) on the `v` tag, and **Release web** on main.                                                                                                                                                                                                           |
| Re-running the whole Release please run | Releases nothing: release-please has already created the release, so it finds nothing new.                                                                                                                                                                                                      |

| Job           | On a re-run                                                                                                                                                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build iOS     | Builds and uploads the IPA again. App Store Connect refuses a build number it already has, so once an upload went through, a failure after it means releasing the next version. The IPA, its dSYMs and `release.json` are kept for 14 days as the run's `ios` artifact. |
| App Store     | Reuses the uploaded build. If this version and build is already in review, it stops there without submitting again. If a newer version is in review, it stops without touching it.                                                                                      |
| Build Android | Builds the AAB and APK again; nothing reaches a store.                                                                                                                                                                                                                  |
| Google Play   | Uploads the AAB again, in a new edit. That works when the failed run's edit wasn't committed; once Google has the version code, it refuses it, and the next version is the way out.                                                                                     |
| AppGallery    | Uploads and binds the APK again. While a version is in review it stops before changing anything: cancel that review in AppGallery Connect, then re-run.                                                                                                                 |

## Rolling back

The stores don't take an older version than one they have, so fix forward with a `fix:` commit and release the next version. A version still in review can be pulled out in App Store Connect, Google Play Console or AppGallery Connect. The site rolls back on its own ([web deployment](web-deployment.md)).

## Dry runs

Any other `v*` tag is a dry run of the apps: push a throwaway one, such as `git tag v0-dry-run && git push origin v0-dry-run`, on the commit to test. Running the **Release apps** workflow by hand on a `v*` tag is a dry run too, unless **dry-run** is unticked. A dry run builds and signs both apps and checks everything without releasing:

- App Store Connect validates the signed IPA without taking it, and the App Store job only reads the app, saying which version it would pull out of review and whether it would hold the new one, and stops if the version being prepared lacks App Review's contact.
- Google Play checks the AAB and listing in an edit it never commits.
- AppGallery reports what it would upload, change and submit, or that a version in review would stop the release, and issues an upload URL without taking the APK.

A dry run builds and checks both apps as the next patch version (0.2.1 when `apps/app/package.json` has 0.2.0), with this version's release notes: a store refuses what it already has, even only to check it, App Store Connect a version it has released and a build number it has, and Google Play a version code. It uses no build number and needs no **Checks** status, but it needs the release notes of `apps/app/package.json`'s version, as `store check` does. Its signed AAB and APK are kept for 14 days as the run's `android` artifact, at that next patch version. Delete the throwaway tag afterwards: `git push origin :v0-dry-run && git tag -d v0-dry-run`. A dry run spends about 20 macOS minutes on the iOS build, the most expensive part of the Actions budget.

## Secrets

The workflows get everything from the ieasybooks vault through [`ieasybooks/vault`](https://github.com/ieasybooks/vault). `cloudflare/vault-secrets.tf` in ieasybooks/infrastructure lists them (`local.release_apps.bisawt`) and shares them only with runs Ali started:

- the store secrets and the upload key with `release.yml`, on `v*` tags and as called by `release-please.yml` on main;
- the web's deploy token with `web.yml`, dispatched on main and as called by `release-please.yml` on main.

So each release workflow gets only its own secrets, even when `release-please.yml` calls both.

| Secret                                                                      | Used for                                                                              |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `APPLE_API_KEY`                                                             | App Store Connect: profiles, upload, listing and submission                           |
| `APPLE_DISTRIBUTION_CERTIFICATE`, `APPLE_DISTRIBUTION_CERTIFICATE_PASSWORD` | Signing the iOS app                                                                   |
| `ANDROID_UPLOAD_KEYSTORE`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`               | Signing the AAB and APK: the upload key the ieasybooks apps share, except Mofied      |
| `GOOGLE_PLAY_SERVICE_ACCOUNT`                                               | Google Play                                                                           |
| `APPGALLERY_CONNECT_SERVICE_ACCOUNT`                                        | AppGallery                                                                            |
| `BISAWT_WEB_DEPLOY_TOKEN`                                                   | Deploying bisawt.ieasybooks.com from `web.yml`: it can edit `bisawt-web` and no other Worker |

To check those rules, run **Release please** by hand on main with **access-check** ticked (`gh workflow run release-please.yml --ref main -f access-check=true`). It releases nothing: `release.yml`'s and `web.yml`'s jobs each ask the vault for their own secrets, which must be served, and for the other's, the other apps' and the audio upload key, which must be refused because no rule matches (the vault action's `expect-refused`). Its jobs have their own concurrency groups, so they neither wait for a release nor cancel one waiting. Run it after changing the vault's rules.

## Before the first release

Done on 12 December 2026, in the ieasybooks accounts Shawared uses (Apple team `KJ597HLVMB`), with the bundle ID and package name `com.bisawt.app`. The forms took the listing's answers and, where they ask for a choice, Shawared's. A new app goes through the same steps.

**App Store Connect** (Apple ID 6846524156)

1. The App ID `com.bisawt.app`, with **Siri** (spoken requests to play) and **Associated Domains** (the site's links open the app). Xcode had registered it for the iPhone test builds ("XC com bisawt app"), and Apple's developer site shows Ali's Apple ID another team, so the two capabilities were turned on through the App Store Connect API with the release key (`APPLE_API_KEY`, spaceship's `BundleId#create_capability`). Otherwise: [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list) › Identifiers › **+** › App IDs.
2. [App Store Connect](https://appstoreconnect.apple.com/apps) › Apps › **+** › New App: iOS, the name in `apps/app/store/ar/app-store-name.txt` (it must be free across the whole store), Arabic, bundle ID `com.bisawt.app`, SKU `bisawt`, full access.
3. **App Privacy**: "Data Not Collected", published, with the privacy policy. **App Information**: Education, then Reference; the third-party content's rights; **Age Rating**: none to every question, which gives 4+, as `store.json`'s audit expects. **Pricing and Availability**: free, in 174 countries and regions: every one but China mainland, which stays unavailable, as for Shawared. It needs an ICP filing, and App Store Connect sends no version for review while the app is available there without a Security Assessment and an AI-generated content declaration. China mainland was left available until 13 December 2026, when that stopped 0.2.0's first submission; with it unavailable, the App Store job, re-run, sent 0.2.0 for review.
4. **App Review's contact**, filled in on 13 December 2026, as Shawared's and Mofied's. Apple refuses a submission without a first and last name, phone and email for its reviewers to reach. They are private, so they live in App Store Connect alone, never in this repository: App Store Connect › the app › the version being prepared › App Review Information, where **Sign-in required** stays unticked, since Bisawt has no accounts. The App Store job, in a dry run too, checks them on the version it would submit and stops, saying where to fill them in, while any is missing.

The first build makes the App Store profile, with the App ID's capabilities. When one is turned on later, the next build finds the profile without its entitlement and makes it again.

**Google Play Console**

1. Create app: the name in `apps/app/store/ar/name.txt`, the package name, Arabic, app, free. Google turns on its automatic protection (an installer check it adds when it signs the app) for a new app; it's left on. The publishing service account (`GOOGLE_PLAY_SERVICE_ACCOUNT`) has release rights on every app in the account.
2. **App content**: the privacy policy (`https://bisawt.ieasybooks.com/ar/privacy`), no ads, no access details needed, the content rating (3+ and all ages; the streamed recitations count as online content), the **target audience**: every age group, which brings Google's [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335) (not in Teacher Approved), **data safety**: nothing collected or shared, with the Families commitment shown, no advertising ID, and not a government, financial or health app. **Foreground service permissions**, which Google asks for once a build is in a release: media playback, and data sync as "other network processing", each with a short video, unlisted on الكتب المُيسّرة's YouTube channel ([playback](https://youtu.be/kdM7PdJB1yA), [download](https://youtu.be/TILNgCKo8O8)).
3. **Store settings**: Education, tagged Education and Religious texts; the contact email `easybooksdev@gmail.com`, the website `https://bisawt.ieasybooks.com` and no phone, as `store.json`'s audit expects. The default store listing, in Arabic, from `apps/app/store/`; releases send both languages after it.

**AppGallery Connect** (app ID 120252571)

1. [My apps](https://developer.huawei.com/consumer/en/service/josp/agc/index.html) › Android › Release › New app: APK, mobile phone, the name in `apps/app/store/ar/name.txt`, App, Arabic. Category Apps › Education › Learning, which only Huawei's support can change later.
2. App signing: left off, so the APK keeps its own signature, the shared upload key, as Shawared's does. Android updates an app only from the same signer, so that key is Bisawt's signature on AppGallery for good.
3. The draft version: the age rating (3+, not only for children), the privacy policy (`https://bisawt.ieasybooks.com/ar/privacy`) and the data subject rights page (`https://bisawt.ieasybooks.com/ar/support`), as `store.json`'s audit expects; no personal data collected, no generative AI.
4. **Compatible devices**: mobile phones and tablets, without Windows, which Shawared and Mofied list too. **Countries and regions**: every one but China mainland, as on the App Store, with the regions AppGallery adds later. Huawei installs a version on the devices it's listed for. 0.2.0 went to review listed for Windows alone and in China mainland too, and on 14 December 2026 Huawei refused it because it didn't install on a MateBook 14s, a Windows laptop. Both settings were corrected through the Publishing API (`PUT /publish/v2/app-info`), which reads the later regions as `ALL` but takes them as `OTHER`.
5. The app ID is in `apps/app/store/store.json` (`"appGallery": { "appId": "120252571" }`), which every `store check` needs.

**The first AAB, and Android Auto's review**

1. A dry run (above) built and signed `bisawt-0.1.0-1000.aab`, kept in the run's `android` artifact. Play Console registers the package when the app is created, so its Google Play job validated the AAB, and the first AAB went up through the API too, to the closed testing track as a draft, with the release service account: `mise run vault:run GOOGLE_PLAY_SERVICE_ACCOUNT=SUPPLY_JSON_KEY_DATA -- bundle exec fastlane run upload_to_play_store package_name:com.bisawt.app track:alpha release_status:draft aab:<the AAB> skip_upload_metadata:true skip_upload_images:true skip_upload_screenshots:true skip_upload_changelogs:true`, run from ieasybooks/infrastructure with Bisawt's folder as the command's. Google enrolled the app in **Play App Signing** with its own key; its SHA-256 (Protected by Google Play › App signing) is in `apps/app/public/.well-known/assetlinks.json`, beside the upload key's, so the site's links open the copy Google Play installs.
2. **Closed testing - Alpha** had its own countries (178), the "Bisawt testers" email list, and that release with the first release notes, and went to Google's review with the app's setup on 12 December 2026. Bisawt has no testing, so on 13 December 2026 the closed test came out of review (Publishing overview › **Remove changes**) and its release was discarded: the track has no release and is inactive. **Android Auto** turned on by itself from the AAB (Advanced settings › Form factors), so the car review comes with the first release, and each release after it waits for one too (the plan's risks).
3. Main's apps are at 0.1.0 until the first release, whose 0.2.0 builds as 2000, above it. A dry run of 0.1.0 needed the first release notes under `apps/app/store/release-notes/0.1.0/`, so they stayed there until the dry runs were done, then moved to `0.2.0/`.
4. A second dry run passed every job but Google Play's, which Google refused once version code 1000 was used: dry runs built Android at the apps' current version, where iOS built the next patch. They build both as the next patch now, and a third dry run, on 13 December 2026, passed every job once production had countries.
5. **Production** targets the same 178 countries (177, and the rest of the world): Google Play takes no production release without them ("Release in track targeting no countries"). They went to Google's review with the app's setup, without the closed test, on 13 December 2026 (Publishing overview › **Send changes for review**).

### The first release

The release pull request raises the apps to 0.2.0, and the first release notes are under `apps/app/store/release-notes/0.2.0/`, so its **Release check** passes. Merging it releases the apps:

- **App Store**: with no version live, the release holds the approved version (Pending Developer Release) until you click **Release This Version**.
- **Google Play**: Google takes only a draft for an app it has never published, so the release goes up as a draft, as the job's notice says: send it for review in the Publishing overview (**Send changes for review**). With Managed publishing off, Google publishes it once approved, as it does every release after it, which goes into review by itself.
- **AppGallery**: the release goes live as soon as Huawei approves it.

### CarPlay

Apple grants CarPlay audio on request, as a managed capability of the App ID, and granted Bisawt's on 17 December 2026. **CarPlay Audio App (CarPlay framework)** is on for `com.bisawt.app` (Identifiers › the App ID › Capabilities), and every iOS build asks for `com.apple.developer.carplay-audio` (`apps/app/modules/bisawt-player/plugin/carplay.ts`). Turning it on invalidated the App ID's profiles, so the next release's **Build iOS** makes the App Store profile again, with it. fastlane's `template_name`, the old way to ask for an entitlement Apple grants, has done nothing since Apple dropped it from its API in May 2025.

### When bisawt.com comes

The App Store's links and the audit's website and privacy pages in `apps/app/store/store.json` name bisawt.ieasybooks.com: change them with `SITE` ([web deployment](web-deployment.md)), and the same addresses in Google Play's contact details and AppGallery's privacy pages, or each store's audit stops its release.

## The shared release tooling

The release commands and the App Store review helper come from [ieasybooks/release](https://github.com/ieasybooks/release), which ieasybooks apps share, pinned to one commit in three places:

- `@ieasybooks/release` in `package.json`, for the `ieasybooks-release` command;
- `@ieasybooks/release` in `apps/app/package.json`, whose `app.config.ts` imports the build numbers;
- the `ieasybooks-release` gem in the `Gemfile`, which the Fastfile's submit lane uses.

The workflows run the command from `node_modules/.bin`, never through `bunx`, which would download whatever npm has under that name if the package were missing. To take a newer version, change all three to the same commit in one pull request (`scripts/release-tool.test.ts` fails until they match), then run `mise exec -- bun install` and `mise exec -- bundle lock`. Its README describes each command and the store folder's format.

## Running the steps on a Mac

fastlane runs on Ruby (pinned in `mise.toml`): `mise exec -- bundle install`. With the secrets from `mise run vault:run` in ieasybooks/infrastructure, the lanes in `fastlane/Fastfile` and `node_modules/.bin/ieasybooks-release appgallery publish --app apps/app <apk>` run as they do in the workflow; pass `dry_run:true` (or `--dry-run`) to check without releasing. `bun run fastlane:check` loads the Fastfile with its gems, as the checks do.

## Store settings a release doesn't send

`apps/app/store/store.json`'s `appStore.copyrightHolder` makes the App Store copyright line, "<year> الكتب المُيسّرة", on every release. Its `audit` lists what a release doesn't send: the App Store age rating, Google Play's contact details, and AppGallery's rating and privacy links. Each store job runs `ieasybooks-release store audit` after getting its key and before uploading, and stops if that store's console differs. Fix the console, or `store.json` if the console is right.
