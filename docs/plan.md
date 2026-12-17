# بصوت · Bisawt: development plan

A Quran app made for listening. Pick a reciter and a surah on one page, and follow the ayat on the next as they are recited. On iPhone, Android, the web, CarPlay and Android Auto.

- **Platforms:** iOS, Android, web
- **In the car:** CarPlay, Android Auto
- **Launch:** All together, no date set
- **Price:** Free, nothing asked
- **Code:** Open source
- **Recitation:** Hafs, 8 reciters to start

![Listen page](plan/listen.jpg) ![Ayat page](plan/ayat.jpg) ![Search](plan/search.jpg)

## The app we agreed on

The first listener is someone who listens every day. Four things set Bisawt apart: it is simpler and calmer, the car is done properly, it works on the web, and any reciter picks up at the same ayah.

### Listen page

- A vertical surah dial, like a radio tuner. Tap a surah to play it with the current reciter, from where you left off.
- Tap the lit surah to open its ayat. After browsing, the dial glides back to the playing surah after 4 seconds.
- At the top: search, the reciter (with murattal or mujawwad under the name) and **⋯**, which opens a sheet from the bottom.
- The ring under the dial only plays and pauses, and fills right to left as the surah goes. No buttons for next or previous.
- Opens on your last surah, paused. The first time, that's Al-Fatiha with Maher Al-Muaiqly.
- In English, the dial shows each surah's English name large, with its Arabic name in DigitalKhatt smaller under it.

### Ayat page

- The whole ayah being recited is lit and sits still in the middle. Only an ayah taller than the page scrolls slowly while it is recited (19 of Al-Baqarah's 286).
- Tap an ayah to play from its first word. Tap the lit one to hear it again.
- Scroll anywhere. Four seconds after you stop, it returns to the ayah being recited: a glide when close, a fade when far.
- The ring stays in the same place as on the listen page. Arabic only, in DigitalKhatt's New Madina font, which also sets the surah names on the dial. Text size follows the phone's setting, up to the size at which the Quran's widest word fills the column (65 pt on a 390 pt iPhone), so no word is cut off.
- Lines are justified like a printed mushaf: the gaps between words widen a little first, then letters stretch to fill the line, as DigitalKhatt does. An ayah's last line is centred.
- The basmala sits above every surah except At-Tawbah, unnumbered (in Al-Fatiha it is ayah 1), and lights up while it's recited.

### Search and reciters

- Surahs and reciters only, no passages. By number, by name, any spelling, either language: Yaseen, Ya-Sin, ياسين and يس all find surah 36.
- A surah and a reciter together put the pair first. Return plays the top result.
- Eight reciters to start, murattal and mujawwad, Hafs only, no photos: the ones whose timings pass every check. More join as they pass.
- Favourites are reciters only. Switching reciter keeps the surah and the ayah.

### Playback

- At the end of a surah, the next one plays in the same voice.
- Lock screen, headphones and steering wheel: next and previous move by surah. Previous never restarts the current surah.
- Your place in each surah is kept as an ayah, so any reciter picks it up.
- Sleep, in the **⋯** sheet: stop after this surah, or a timer that ends at the end of an ayah.
- The lock screen and the car show the surah's name in DigitalKhatt on the Sky colour: 114 pictures made when the catalog is built.
- No speed control and no ayah repeat in v1.

### Offline

- Phones keep the surahs you play as they stream, up to 2 GB, dropping the least recently played first. Yesterday's listening works in a tunnel.
- Downloads, in the **⋯** sheet, fetches a whole reciter ahead of time and keeps it, outside the 2 GB. On mobile data it asks first: now, or on Wi-Fi. Started on Wi-Fi or with no connection, it waits for Wi-Fi, so it never uses mobile data unasked. A downloaded surah plays from the phone once its checksum has been checked. It lists each reciter's size and can remove it.
- With no connection, surahs that aren't on the phone are dimmed on the dial, and tapping one says it needs a connection.

### Look

- Sky by default: the page takes the colour of the sky from Fajr to Isha, worked out on the phone from its time zone, with no location prompt.
- Dark and Light in the **⋯** sheet. Themes change colours only; the layout stays the same.
- Arabic and English UI, right to left in Arabic, with Arabic-Indic digits (١٢٣) in Arabic. Arabic on every platform until the listener chooses English in the **⋯** sheet, whatever language the phone or browser is in; the lock screen and the car follow the choice.
- Tablets use the wide layout, with the dial and the ayat side by side. Phones stay upright.

### Car

- CarPlay and Android Auto with three tabs: Recent (once something has played), Surahs and Reciters, with your favourite reciters at the top of Reciters. Surahs and reciters come in groups of up to ten, because some cars show only 12 rows while driving; only as many favourites show at the top as leave room for every group, and the rest are in their groups.
- Next and previous move by surah everywhere: the wheel, the car's screen and the lock screen. Two extra buttons on the car's screen step back and forward by ayah.
- CarPlay doesn't allow ayah text, so the title on Now Playing carries the ayah number.
- Voice requests in English and Arabic.

### Web

- The same app, with its own address for each page in each language: `/en/alafasy/al-kahf/10` and `/ar/…`.
- On wide screens, the dial and the ayat sit side by side.
- The browser's media keys and lock-screen controls work.
- Share, in the **⋯** sheet, sends a bisawt.com link to the surah, reciter and ayah. Links open the app when it's installed, and on phones the site shows a bar pointing to the app, as Shawared does.

### Accounts and data

- No accounts. Favourites and places stay on the device. On Android, an app that connects to Bisawt's player browses its lists or chooses what plays only if it is Android Auto, the system (its notification and media controls among them) or an app Android trusts, and Android confirms it is that app; any other app that connects can show what plays and work its controls, but sees no list and picks nothing.
- Nothing is collected. Crash reports come only from the stores' own consoles.
- About, Support, Privacy and Terms pages like Shawared's, with easybooksdev@gmail.com as the contact.
- Free, with no ads, donations or paid tier.

### Name

- بصوت, Bisawt in English, after the phrase بصوت فلان.
- On 8 December, bisawt.com, .app, .org, .net and .io were all unregistered, and neither store had an app by that name.

## Not in v1

Left out on purpose. Any of them can come later.

- Translation
- Word-by-word highlight
- Speed control
- Ayah repeat and memorising
- Warsh, Qalun and other riwayat
- Accounts and sync
- Searching inside the text
- Favourite surahs
- Listening counts
- Reciter photos
- Offline on the web
- Tajweed colours
- Widgets and Live Activities
- Chromecast
- Apple Watch and Wear OS
- Mushaf page view
- Cleaned recordings, with a setting to play the cleaned one where it exists

## How it's built

The same setup as Shawared where it fits. The one new piece is a native player, because the car needs it.

### The app

A bun monorepo like Shawared: one Expo app (SDK 58, React Native 0.88, expo-router) for iOS, Android and the web, plus small packages for the catalog and design. Release Please, fastlane and Playwright, releasing to the App Store, Google Play and AppGallery, as in Shawared.

### Native player

Plain Swift and Kotlin of our own that own playback, the queue, ayah timings, places, sleep, the cache and downloads. The lock screen, headphones and later the car then work with no JavaScript running, which CarPlay requires: when it opens the app, the JavaScript doesn't start. iOS: AVQueuePlayer with the Now Playing info and remote commands. Android: Media3 in a media session service, grown into a media library service for Android Auto. It also keeps favourites, Recent, the language and the catalog, so the car has everything with the app closed. iOS keeps each file as it streams through a resource loader; Android uses Media3's own cache. The app, the CarPlay scene or Android's media service can each start it, and a thin Expo module connects it to the screens, which get events (ayah changed, playing, paused) and send commands.

### Ayat text

Drawn with React Native Skia, the way the Bayaan app already draws DigitalKhatt. DigitalKhatt's justification build of New Madina holds ready-made stretched letters, and their justification rules pick which letters to stretch in each line. We break each ayah into lines for the screen width and text size, justify each line (under 1 ms a line, timed in the app on the iOS Simulator, the Android emulator and desktop Chromium), starting around the lit ayah, and keep the results. Each ayah carries a label for screen readers. On the web, the ayat show as plain text in the same font as soon as their surah's text has loaded, set in the lines the drawing will have, from their words' widths kept with the text; Skia's 3 MB WebAssembly build loads only where the ayat show and then draws the justified lines with the same code, in the plain text's place within one frame, so only the spacing inside the lines changes. An ayah too tall for one canvas at a large text size is drawn across several. Each block's drawing reaches 0.28 em past the column on either side and 0.4 em above and below, so a letter or mark reaching past its line is drawn whole.

### Web player

The browser's audio player and the Media Session API, following the same rules in TypeScript and reading the same catalog. One shared set of test cases checks the rules on iOS, Android and the web.

### Catalog

Built ahead of time by a script: for each reciter and surah, the audio file, when each ayah starts and a checksum; DigitalKhatt's Hafs text, checked letter by letter against the QPC text; surah names and the search spellings. Timings come from mp3quran's v4 timing release, which times the basmala and every ayah of 156 Hafs recordings in full, on the exact files it names by checksum. The builder rejects variable-bitrate and low-quality files, gives every timing list the same shape, starts each ayah just ahead of its voice, and its pause check allows ayat a reciter joins without a pause. Timings only match the exact file they were measured on, so those exact files are copied to our storage. The app ships with a copy of the catalog, so even a first launch from the car has everything, and, as in Shawared, refreshes it from bisawt.com, so new reciters and timing fixes need no store update. The Quran text, surah names and font ship inside the app. The app calls no outside API.

### Hosting

Like Shawared: bisawt.com on Cloudflare, set up in ieasybooks/infrastructure. Audio and the catalog sit in an R2 bucket at `audio.bisawt.com`; a page for each reciter and surah (2,736 with today's 24 reciters) is rendered ahead of time, each with its own title and description, and the Worker serves each ayah's address from its surah's page.

### Car, later

A CarPlay scene added to the app by a config plugin, with the CarPlay screens in Swift. Siri through Apple's media intents (the older play-media intent and iOS 27's Media Intents, whichever takes Arabic), handled inside the app where iOS allows, with a small extension only if needed. Android Auto's tabs and voice search come from the media library service.

### Checks

Tests for the queue, places and sleep rules; Playwright for the web; an automatic check that every ayah start falls in a pause in the recording; motion measured frame by frame; on your Mac over SSH, the iOS Simulator, an Android emulator with Play, and Google's Desktop Head Unit with the Android Auto app installed by hand, plus Google's media test app for voice requests; CarPlay first in the Simulator's CarPlay display, which needs only the entitlement key in the project, then on an iPhone plugged into the Mac, which Xcode 27.2 needs for CarPlay in its Device Hub; your test in your car before launch.

### How I work

One pull request for the whole app, in focused commits. After each good chunk of work, a round of unslop (how it looks) and then untangle (how the code is organised, its comments and its tests).

## Build order

The car comes last. Nothing before it has to be rewritten, because the player is native from the first day.

### Setup

- Create `ieasybooks/bisawt` (public) from Shawared's skeleton, with CI and this plan in its docs.
- The R2 bucket, the audio address and the web Worker through ieasybooks/infrastructure.

**Done when** an empty app builds for iOS, Android and the web in CI, and a web preview deploys.

_Estimate: ~1 week_

### Catalog

- The reciter shortlist (I draft, you edit), keeping only recordings with exact ayah timings.
- The catalog builder, the copy of each exact file to R2, the DigitalKhatt text with our copy of its justification font (wider gaps between words for the surah names), and the search spellings.

**Done when** every reciter on the list has all 114 surahs in our storage, with timings that pass the pause check.

_Estimate: 1–2 weeks_

### Player

- The native module on iOS and Android: queue, next surah, places by ayah, lock screen, headphones, interruptions such as calls, sleep, the cache and downloads.
- The web player with the same rules.

**Done when** a full day of listening works with the screen locked, through calls and headphone presses, and picks up its place after the app is closed.

_Estimate: 4–5 weeks_

### Screens

- Mocks for the screens that have none yet: the **⋯** sheet, the reciter picker, Downloads, sleep, About and support, and no connection. You approve them before they're built.
- Listen page, ayat page, search, the reciter picker with favourites, the **⋯** sheet, Sky, Arabic and English.
- The justified ayat in Skia: lines for each width and text size, the lit ayah, tap to play, and screen-reader labels.
- Web addresses for every page, and the side-by-side desktop layout.

**Done when** it matches the mocks on phones and the web, works with screen readers, its motion measures smooth, and the justified ayat keep up with scrolling in the Android emulator on your Mac.

_Estimate: 4–6 weeks_

### Car

- First a 3–4 day test: CarPlay starts playback with the phone app closed, the surah and ayah buttons work, and Siri and Android Auto take a request in Arabic.
- Then CarPlay, Android Auto and voice requests.

**Done when** browsing, playing and voice work in CarPlay on the iPhone plugged into your Mac and in Google's Desktop Head Unit, and then in your car.

_Estimate: 4–6 weeks_

### Launch

- Icon and wordmark, store listings in both languages, screenshots, the About, Support, Privacy and Terms pages, and privacy labels saying nothing is collected.
- App Review, Google Play's car review and AppGallery's review. No beta: it goes to everyone at once. Google Play and AppGallery publish the first release once they approve it; the App Store holds it until it's released by hand.

**Done when** the web, the App Store, Google Play and AppGallery are live.

_Estimate: 1–2 weeks_

## What only you can do

- **Request the CarPlay audio entitlement** from Apple when you're ready, and tell me. Only the car work waits for it.
- **Register bisawt.com** when you're ready. Until then everything runs on a temporary address.
- **Keep Xcode and Android Studio on your Mac**, so I can run the iOS Simulator, the Android emulator and Google's car simulator there over SSH.
- **Plug an iPhone into your Mac** for the car phase. The final CarPlay checks need it, and the same iPhone lets me check listening with the screen locked.
- **Edit the reciter shortlist** when I send it.
- **Test CarPlay in your car** before launch.

## Defaults I chose

We didn't discuss these. Say if you want any of them otherwise.

- A light vibration as each surah passes the middle of the dial.
- The screen stays on while the ayat page is open and playing.
- Sleep timer choices of 15, 30 and 60 minutes.
- The web streams only; offline is for the phones.
- I sketch icon and wordmark directions before launch.
- The repo, tooling and hosting follow Shawared's, and so do the accounts: the same Apple team, Google Play and Expo accounts, with the ID com.bisawt.app.
- With Reduce Motion on, the glide and fade become instant.
- A sleep timer that runs out while paused turns off, so it never stops playback later.
- English names use one spelling each, such as Al-Baqarah and Maher Al-Muaiqly.

## Risks

- **Apple takes a long time to grant the CarPlay entitlement.** The car is built last, so nothing waits on it until then. It's needed to try CarPlay on the iPhone, and launch waits on it, since everything ships together.
- **Siri may not take media requests in Arabic.** The car test checks it first. If it can't, English voice ships first and Arabic follows when Siri supports it.
- **Timings drift if the audio file changes.** We copy the exact files the timings were measured on, keep their checksums, and check every ayah start against the recording's pauses.
- **DigitalKhatt's justification font differs between copies: madinafont's v1.0.0 from 2024, and a newer one in their web app. Their 25 November 2026 font release doesn't include it.** Pin one file by tag or commit and checksum after checking it has the stretching features, check it in the iOS Simulator and the Android emulator in the first week, and keep KFGQPC Hafs as the fallback.
- **Justifying lines may be slow on a mid-range Android phone, and there's no such phone to time it on.** Time it in the first week in the Android emulator on your Mac; Bayaan already does the same work on phones. Each line is worked out once for each width and text size, then kept between sessions. If it's slow even there, the ayat are centred, as in the mocks.
- **Google Play's car review holds every update until it is approved.** There's no test track to send it through early, so the first release waits for it, with Google's review of the app.
- **Android Auto is only tested in Google's simulator.** Borrow a car with Android Auto for one check before launch, if we can.
- **Store search for بصوت is crowded, because it's an everyday word.** The store subtitle says plainly what the app is.

## The first week

- Create `ieasybooks/bisawt` and open the one pull request the app is built in, starting with the shell, CI and this plan.
- Open the infrastructure PR for the bucket and the audio address, on a temporary address until bisawt.com is registered.
- Run the catalog builder end to end for three reciters, Maher Al-Muaiqly first, with the pause check.
- Get the native player playing a surah from R2 in the iOS Simulator and the Android emulator on your Mac, with lock-screen controls and ayah changes reported to the app.
- Draw justified ayat with Skia in the iOS Simulator and the Android emulator on your Mac at reading size, and time them.
- Mock the screens that have none yet, for your approval.
- Send you the reciter shortlist to edit.

## Status

Three blind reviews approved the scope and the approach on 8 December 2026, after a first round whose findings are folded in above. Development has started. On 9 December you approved the mocks, Maher Al-Muaiqly's mujawwad for the first launch and the reciters that pass the checks. In two blind comparisons, widening the gaps first looked better than stretching letters first, which made words touch, so DigitalKhatt's order stays.

On 11 December the car's first test ran on both platforms:

- **Android Auto passed**, in Google's Desktop Head Unit with Android Auto 18.1 on an emulator. With Bisawt closed, the car lists the surahs and plays one from our storage with no JavaScript running, and the phone app opened then shows the same surah, ayah and state. Next and previous move by surah from the car's screen and the wheel, two more buttons step by ayah, and the title carries the ayah number. Requests in English and Arabic, sent the way Android Auto's assistant sends them, play the surah and the reciter they name. Whether Google's assistant hands an Arabic request to Bisawt is still open: on the emulator it heard both languages, but it acts only for a signed-in Google account.
- **CarPlay and Siri are built but not yet seen.** CarPlay's own scene lists the playing reciter's surahs and plays one through the native player, Now Playing has the two ayah buttons, and Siri's requests to play reach the player both of Apple's ways (the older media intent and iOS 27's App Intent) and find the surah and the reciter by their names in either language. Xcode 27.2 dropped the Simulator's CarPlay window, and its own CarPlay simulator works only with a plugged-in iPhone, where CarPlay shows only apps that have the entitlement, so CarPlay can be seen only once Apple grants it. Until then only the Simulator's builds carry the key, and the iPhone builds sign as before. Siri isn't in the Simulator, so it waits for a test on your iPhone, in Arabic and in English.
- **For the build:** the lock screen shares the car's title, so it shows the ayah number too; the ayah buttons belong on the car's screen only; and when iOS runs one of the app's intents with the app closed, it opens the phone's page in the background, so the app's JavaScript should start only when that page comes to the front.

Later that day the car was built on both platforms:

- **Both cars show the same lists**, made in Swift and in Kotlin from one set of cases: Recent, the surahs last played, each in its voice and from its place; the surahs in twelve groups of ten, named by their first and last surah; and the reciters as the phone's picker lists them, favourites first. Picking a reciter carries the surah in hand on at the same ayah. The one in hand is marked, and its place is left to Now Playing, so no row changes with every ayah; one that can't play with no connection says so.
- **Android Auto** showed all of it in Google's Desktop Head Unit from a cold start with no JavaScript, in Arabic and English and offline, and spoken requests in both languages played what they named. Android Auto reads its buttons from the same place as the phone's lock screen, so the ayah buttons show only while Android Auto is on a car's screen. The Queue button is gone, as there is no queue.
- **CarPlay** is built from the same lists, but can't be seen until Apple grants the entitlement.
- **The lock screen and the car** show the surah's picture and the title «الكهف، الآية ١٠».
- **Siri** finds what was asked with the screens' own search, now also in Swift and Kotlin. On iOS the app's JavaScript starts only when its page comes to the front, so Siri starts the player alone. Siri still waits for a test on your iPhone.
- **Still open:** the streaming fault the Android test saw once didn't come back in twelve tries. And a store build will need Siri turned on for the app's ID and a fresh profile, then CarPlay's once Apple grants it.

A review of the build then found five faults, now fixed:

- **Android stopped at launch on a phone set to Arabic (Saudi Arabia or Egypt), Persian or Bengali**, which write numbers in their own digits: it looked for the surah's picture under those digits.
- **Search:** a surah and a reciter picked together that can't play with no connection did nothing; it says why again.
- **Siri** said a surah played when it couldn't, with no connection and not on the phone; it now refuses, and on iOS 27 says the surah needs a connection.
- **Android Auto's ayah buttons** could stay on the lock screen after the car went, and the car's lists were worked out at every ayah with no car connected.

Links on iOS open the link's surah on the Simulator: from a cold start, on the first launch, and after Siri's way of starting the app in the background. The earlier note that they opened the last surah didn't hold.

Then the car's reciters came in groups, and its Arabic was checked:

- **Reciters in groups**, as the surahs are: your favourites first, then all the reciters in as few groups of up to ten as fit, named by the first letters of their first and last reciters, or by their first words where one letter has more than ten. Today that is six groups in each language, «أ – ب» to «مشاري – ي» and "A – Abdullah" to "S – Z", so six favourites and the six groups fill the twelve rows some cars show while driving. With more favourites, the first six by name show at the top, and every favourite is also in its group.
- **A group open when the language changes**: CarPlay opens it again under its new title. Android Auto can't give an open list a new title, so there the group stays in its language until you leave it.
- **Arabic**: four surah names now write their hamza as the mushaf's headings do («إبراهيم», «الإنسان», «الانفطار», «الانشقاق»), with their pictures drawn again, and a reciter whose name starts with «أبو» is «أبي» after «بصوت» or «تنزيل» and «أبا» after «نزّل».

Then the car's code was untangled (`docs/untangle-decisions.md`, run 5), with what it shows unchanged but for two fixes:

- **Arabic on a phone set to English** already read right to left in Android Auto, «الفاتحة – يونس» and «أ – ب» included. What was off is where a line sat: Android Auto put some Arabic lines on the right beside others on the left. In its lists each now sits where the phone's own lines do. Now Playing, whose title and reciter still sit apart, is left as it was, as its words also go to a car's own displays over Bluetooth, which we can't see; so is CarPlay, until it can be seen.
- **A car asking, offline, for a reciter a refreshed catalog dropped** is refused, where the player failed with an error.

On 12 December the launch was prepared, and the stores set up:

- **The release** is Shawared's: release-please versions the apps, and each version goes to the App Store, Google Play and AppGallery ([releasing](releasing.md)). A dry run builds and signs both apps; its iOS build needed one fix, as fastlane refuses two of its options together.
- **The stores** list Bisawt as «بصوت: استمع إلى القرآن الكريم» in App Store Connect, Google Play and AppGallery Connect, with the listings, the designed screenshots, ratings of 4+ and 3+, all ages, and no data collected. Its first Android build is in Google Play's closed testing, sent to Google's review with Android Auto's.
- **Links to the site** open the app on phones that have it, the copy Google Play installs included. The site offers the app once the stores list it.
- **A blank ayah**, seen once on the Android emulator, was React Native Skia (2.14) losing an ayah's picture: one that reaches a view while it draws its first frame is dropped when that frame ends, and the ayah stays blank. The phones now give each view its picture before it mounts.
- **Still open:** Siri and the links on your iPhone.

On 13 December the closed test was dropped, as Bisawt has no testing: Google Play and AppGallery publish each release once they approve it. The app's setup went back to Google's review without it, and the first Android build goes to review with the first release, Android Auto's review with it. The same day, 0.2.0 went to review in all three stores.

On 14 December the App Store published 0.2.0. AppGallery had tested it on a Windows laptop, as it was listed for Windows alone, and it went back to review listed for phones and tablets. Google Play published it after Android Auto's review. On 17 December Apple granted the CarPlay audio entitlement: every iOS build now carries it, and 0.3.0 brings CarPlay to the App Store.

_Agreed in conversation, 6–8 December 2026. Screens are from the working mocks, with Mishary Alafasy's recitation of Al-Baqarah. The mocks still centre the ayat; v1 justifies them._
