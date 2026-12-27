# Release

## No-guess Sphere · 2026-12-27

Android 1.0.26 (51), for the direct download. Sphere deals only boards that can
be cleared by the numbers alone (issue #84, PR #85). The payload source is
`81eb649`: the 1.0.25 source `0c9bf4c` plus that one engine change. Classic,
Infinite and the Water Wheel still deal at random. The iPhone app and the F-Droid
build (`www-fdroid/`) do not have it yet. Not published; waits for the owner's
phone test.

## Shared menus · 2026-12-25

iOS 1.0.11 (85), Android 1.0.25 (50). The menus use bundled Atkinson
Hyperlegible. More games opens the native picker on iOS and the games
index in the browser on Android. Check both Settings and Help in each
available theme. Check the website and Bluesky links separately.

This menu-only snapshot uses the shipped Sphere source at 7e96252. It keeps the native tutorial, photo policy and Water Wheel unchanged. The public web exporter has a separate baseline. See WWW_SOURCE.txt for the reproducible menu export.

## Menu correction · 2026-12-25

iOS 1.0.11 (84), Android 1.0.24 (49). On iOS, More games opens the existing tray. Android keeps the full games index.
The picker replaces the web index in the leading slot. The website and
Bluesky keep separate touch targets at the other end of the menu.

## Settings links · 2026-12-25

iOS 1.0.11 (83), Android 1.0.23 (48). Open the games index,
lukesteuber.com or Bluesky from the game menu. Apps keeps the native game
picker available on iOS.

## Identity

| Thing | Value |
|---|---|
| App Store name | **Hexsweeper 3D** (`Hexsweeper` and `Hexsweep` are both taken) |
| Home-screen name | **Hexsweeper** (`CFBundleDisplayName`; independent of the listing) |
| iOS bundle id | `app.hexodus.ios` (inherited; do not "fix") |
| Android application id | `app.hexodus.ios` (shared Capacitor id; unusual but valid) |
| ASC app id | `6768871973` |

Build numbers start at 7; builds 1–6 belong to the retired Hivescape app on
this same record. The checked-in iOS project is `1.0.4 (72)` and Android is
`1.0.21 (46)`, the F-Droid build of December 1, 2026, the commit to tag
`v1.0.21`; the direct, Google Play and Amazon build of the same source is
`1.0.20 (45)`, built from the commit before it, never from a commit that sets
46. (Before it: F-Droid `1.0.19 (44)`, tagged `v1.0.19` on `94c1c5b`, and the
direct `1.0.18 (43)` from `1d3fa9f`.) Check the store's latest uploaded build before incrementing or
uploading; checked-in versions do not establish current remote store state.
(App Store Connect enforces a per-app daily
upload cap; error 90382 after ~15 uploads on 2026-08-18; it cleared within
the hour.)

iOS 1.0.2 (70) was uploaded on November 14, 2026, approved, and was ready
for distribution on November 17. 1.0.3 (the project's build 71) followed with
the November 16 payload (the rim, reflection-loop and storage fixes) and the
November 17 far-side fix; the App Store has served it since November 17.
1.0.4 (72) is the next version: the trackball drag and Undo after a mine.
Build 72 was signed on November 29, 2026 and is in TestFlight's external
"Hive game" group, waiting for Apple's beta review. 1.0.4 has not been
submitted to App Review. To ship it, create version 1.0.4 on App Store
Connect, attach 72, take What's New from
`app-store/metadata/en-US/release_notes.txt` and submit. 1.0.2 and 1.0.3 are
released: never attach a build to them. The next iOS upload takes build 73
or higher.

## Current payload (2026-12-22)

`WWW_SOURCE.txt` pins game commit `7e96252` and `WWW_SOURCE_FDROID.txt` pins
`513c423`: the December 1 lines below plus main's fixes for issues 50, 53 and
67. No build carries them yet; 1.0.22 (47) and everything before it have the
December 1 payload or an older one, so don't tell a player those fixes are in
an app release until a build made from this payload is out. The next numbers
are 1.0.23 (48) for the direct, Google Play and Amazon build and 1.0.24 (49)
for F-Droid. The iOS payload is the same `www/`, so an iOS archive made from
here on carries them too.

The December 1 payload pinned `e31f14c`, a maintenance line on the
October 7 `c91cd20` snapshot: the November 17 line (`92b3aca`: the November
12 line `42a1ae6`, three fixes from the web game of November 16 and main's
far-side fix `a36e14b`, without the Minesweeper screenshot at the owner's
instruction), then main's Android feel fix (PR 43, `42edf16`) and main's
trackball drag (PR 47, `9511303`, the payload of iOS 1.0.4 (72) and Android
1.0.18 (43)), then the folded iPhone Duo centering of November 30 (`38a07af`, in iOS
build 73) and the system light and dark default of December 1 (`e31f14c`),
the payload of Android 1.0.20 (45). `WWW_SOURCE_FDROID.txt` pinned `703badc`,
the F-Droid line (`8c93811`) plus the same eight fixes, the payload of
F-Droid 1.0.21 (46); F-Droid 1.0.19 (44) was built from `3b03a13`.
[The README](../README.md#updating-the-games) lists what it adds. The app opens straight to the board and keeps its short
tutorial behind ? → Play (**Show the tutorial**); the web game opens the
board too and has no tutorial. Both use the same ? settings sheet.

Complete `docs/DEVICE_VERIFY.md` against the candidate binary
before treating those browser/source checks as device acceptance.

## Archive → TestFlight

```bash
KEY="$ASC_KEY_ID"        # your App Store Connect API key ID
ISS="$ASC_ISSUER_ID"     # your App Store Connect issuer ID

cd ios/App
xcodebuild -project App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath ~/hexsweeper-build/Hexsweeper.xcarchive \
  -allowProvisioningUpdates \
  -authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_$KEY.p8 \
  -authenticationKeyID $KEY -authenticationKeyIssuerID $ISS archive

xcodebuild -exportArchive \
  -archivePath ~/hexsweeper-build/Hexsweeper.xcarchive \
  -exportPath ~/hexsweeper-build/export \
  -exportOptionsPlist ~/hexsweeper-build/export.plist \
  -allowProvisioningUpdates \
  -authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_$KEY.p8 \
  -authenticationKeyID $KEY -authenticationKeyIssuerID $ISS

xcrun altool --upload-app -f ~/hexsweeper-build/export/Hexsweeper.ipa -t ios \
  --apiKey $KEY --apiIssuer $ISS
```

**`uploadSymbols` must be `false` in the export plist.** With it enabled the
dSYM copy fails and export dies with a bare "Copy failed"; the error names no
cause, so it costs an hour if you have not seen it before. Crash reports lose
symbolication as a result; upload dSYMs separately if that matters.

## Android builds

Capacitor 8 supports API 24+. Install Node 22+, Android Studio 2025.2.1+, and
an Android SDK. The build wrapper selects JDK 21 on macOS and syncs the sealed
payload before Gradle runs:

```bash
pnpm android:build:debug       # android/app/build/outputs/apk/debug/app-debug.apk
pnpm android:bundle:release    # android/app/build/outputs/bundle/release/app-release.aab
```

The checked-in Android identity is `versionCode 46`, `versionName 1.0.21`,
targeting API 36 with minimum API 24: the F-Droid build of December 1, 2026,
the commit to tag `v1.0.21`. The direct, Google Play and Amazon files come
from the commit before it, which sets `1.0.20 (45)` and carries the same
payloads (37, 38, 40, 41, 42, 44 and 46 are the F-Droid build's; a direct
build at 46 would give one code two files). The direct download serves
`1.0.20 (45)`, dated December 1, 2026; Amazon serves `1.0.14 (39)`; the
September 4 Amazon submission recorded below was `1.0.4 (29)`.

F-Droid 1.0.22 (47) and iOS 1.0.7 (79), stamped at archive like 1.0.5 (76)
and 1.0.6 (78), carry the line-sphere icon of PR 68 (December 8, 2026). On
December 9, 2026 Luke asked for the earlier icon back: the black sphere
close-up with red tiles (`tools/assets/hexsweeper-logo.png`), which the F-Droid
and Amazon listings never stopped showing. iOS 1.0.8 (80), stamped at archive
from 5b6f93f, carries it: IPA SHA-256 5f7c4d3f…81ec, uploaded and VALID on
December 9, 2026, in internal testing and "Hive game" (Beta App Review submitted), and App Store
version 1.0.8 (release after approval) submitted for App Review the same day. 1.0.7 (79) was never
submitted. The next Android build, 1.0.23 (48), carries it too.

1.0.20 (45) and 1.0.21 (46) bring the payloads pinned above to Android: Light
and Dark follow the system until a theme is picked. The folded iPhone Duo
centering in the same payloads changes nothing on Android, where the shell
keeps the page clear of cutouts and system bars, apart from the bar sitting
2 px wider and 2 px lower. The More games links of the same day are in the
iOS shell only.

The owner signed the December 1 builds the same day, outside this repository,
with the same release certificate.

| File | Version | Built from | SHA-256 |
|---|---|---|---|
| `hexsweeper-1.0.20-45.apk` (direct download, Amazon) | 1.0.20 (45) | `bc1af5f` | `0a1d6b50038700a7b9dd089a3e68fd8a35b59ecf952b56db8fddf4e800ca4c26` |
| Google Play bundle | 1.0.20 (45) | `bc1af5f` | `9ec6ac0c8d08edd87dd134ebed199ee479c9ef508a0b0abac77be152213441c1` |
| `hexsweeper-1.0.21.apk` (F-Droid, on the `v1.0.21` release) | 1.0.21 (46) | `95f0275` | `706c1e1c8fc8730a94b1defc3410e4412d88d4069f35eccd845ac84e714730f3` |

The unsigned F-Droid build of `95f0275` is
`04eed0704bf560f3d4304e006578dbdbe4067b51d2fad373e9e630fc61387240`, the same
on the build machine and in this repository's CI. On December 1 the direct
download and the project's own F-Droid repository moved to 1.0.20 (45), the
GitHub release `v1.0.21` was published (which made the tag), and the Play
bundle was staged for the owner's upload.

The owner signed the November 26 builds on November 29, 2026, outside this
repository. All three Android files carry the release certificate, SHA-256
`404fd13d59f95b59fb9342e20e5953b15603832dda8ca75181c959b41fb5d592`
(F-Droid's `AllowedAPKSigningKeys`).

| File | Version | Built from | SHA-256 |
|---|---|---|---|
| `hexsweeper-1.0.18-43.apk` (direct download) | 1.0.18 (43) | `1d3fa9f` | `0136db12b2c3e0200acedb9ee00129704f8f70ab78d55d7bdfd23370f0a76f44` |
| Google Play bundle | 1.0.18 (43) | `1d3fa9f` | `27c62f152179970942d3053bd6512b5ab378f7fb65dd2aa285d64c3a9bf8a965` |
| `hexsweeper-1.0.19.apk` (F-Droid, on the `v1.0.19` release) | 1.0.19 (44) | `94c1c5b` | `ff84720ba581a3f63459bb6c226840e57102fd8c2742894b2c3268dab7910c8a` |

The unsigned F-Droid build of `94c1c5b`, the file F-Droid's rebuild has to
match, is `e0597e929f5597a5fb69595fe68f8ffc06b779185cdb62d55676212430498b43`.
The Play bundle is staged for the owner's upload. iOS 1.0.4 (72) was signed
the same day; see Identity above.

Artifact, certificate, checksum, listing, and physical Fire-tablet evidence
live in `android/AMAZON-RELEASE.md`. Verify the served APK and store console
when preparing the next release; the current source payload is newer than
those recorded binaries. The curated download page
and `catalog.json` are patched in place, never regenerated; see
the note beside them on the web server; each publish leaves an
`index.html.bak-before-…` beside the page. The Play release AAB remains
deliberately unsigned. Create and
retain the Play signing key outside this repository, then use Android Studio's
**Build → Generate Signed App Bundle** for the first store upload. Do not commit
keystores, passwords, `local.properties`, APKs, or AABs.

Before Google Play staging:

- Complete the Android rows in `docs/DEVICE_VERIFY.md`, including TalkBack,
  system Back, gesture insets, rotation, and process-restart persistence.
- Run the whole app in airplane mode; any in-app network request is a defect.
- Increment `versionCode` for every upload.
- Create the Play listing and complete Data safety as **no data collected**.
- Keep login, signing, upload, pricing, testing-track selection, and publication manual.

## Listing

The record was inherited but turned out to be **empty**, not wrong; every
field was null, so this was fill-in rather than cleanup.

Done (updated 2026-08-11, through the App Store Connect API):

- [x] Name **Hexsweeper 3D**: `Hexsweeper`, `Hexsweep`, `Hex Sweeper`,
      `Hex Sweep`, `Hexasweeper`, `Hivesweeper` and `Hexhive` are all taken.
      Every bare form is gone; `Hexsweeper` + any qualifier was free.
- [x] Subtitle `Minesweeper on a sphere` (was `Hex minesweeper, flat or round`)
- [x] Description, keywords (94/100), and promotional text: rewritten 2026-08-18
      for the sphere-only app (nine looks, undo, autosave, offline)
- [x] Support + marketing URLs → the live web game
- [x] Privacy policy → `privacy.html`, added to the hexsweeper repo and
      deployed to the web server
- [x] Age rating: every content question NONE, every behavior flag false
- [x] Screenshots: replaced 2026-08-18 with six 6.9" iPhone (1320×2868) and
      six 13" iPad (2064×2752) captures of the sealed sphere, captioned;
      the old picker-era device captures are gone from ASC
- [x] Build 8 processed, validated, and attached to the 1.0 version. Nothing
      submitted for review
- [x] Build 37 uploaded to TestFlight on 2026-08-14 and processed as VALID
- [x] Build 38 uploaded to TestFlight on 2026-08-17 (three-hex launcher root;
      vendored from hexsweeper `d1f79a4`)
- [x] Build 39 uploaded to TestFlight on 2026-08-17: the app opens straight
      into Sphere, a resume gate asks about saved runs, the three-hex launcher
      sits behind the Games pill, and Mercury ships as a sphere theme
      (vendored from hexsweeper `feab6e5`)
- [x] Build 40 uploaded to TestFlight on 2026-08-17: no resume prompt at
      launch (Sphere restores its own run), and the receded dock stays
      tappable so Undo acts on the first tap (vendored from hexsweeper
      `05ef85b`)
- [x] Build 41 uploaded to TestFlight on 2026-08-18: sphere-only payload (no
      Games pill, no launcher, no Infinite/Classic), corner Menu glyph, Theme
      tile reaching Glow and Mercury, touch-sized help sheet, larger sphere on
      phones (vendored from hexsweeper `eb7b7fa`)
- [x] Build 42 uploaded to TestFlight on 2026-08-18: Stratosphere (light) and
      Amber Cells (dark) join Mercury in the flower's theme cycle, Glow drops
      out of it; their textures are sealed into the payload (vendored from
      hexsweeper `7c241e8`)
- [x] Build 43 uploaded to TestFlight on 2026-08-18: Ion Storm replaces Amber
      Cells as the dark material (payload 679KB)
- [x] Build 44 uploaded to TestFlight on 2026-08-18: Aurora, Galaxy, Gilded
      Ribbon, Heat Lightning join the flower cycle (nine themes; payload
      857KB)
- [x] Build 45 uploaded 2026-08-18: launch image is now a still of the Light
      sphere at first-frame size (was a dug Infinite plate); payload unchanged
- [x] Build 46 uploaded and attached to 1.0 on 2026-08-18: the flower sits
      below the sphere (beside it in landscape) with no scrim blur, so theme
      taps preview on the live board (vendored from hexsweeper `e7585a0`).
      Screenshot 03 regenerated to match. ASC has no What's New on a first
      version; release notes stay drafted in app-store/metadata
- [x] Build 47 uploaded and attached to 1.0 on 2026-08-18: the menu is seated
      on the sphere's own faces (Face Takeover, productionized — labeled,
      finger-sized, board rotatable while open); vendored from hexsweeper
      `8a8e925`. Screenshot 03 recaptioned "The menu lives on the sphere"
- [x] Build 48 uploaded and attached to 1.0 on 2026-08-18: legible labels on
      the face-menu tiles and a nine-swatch Theme grid in the Help sheet
      (vendored from hexsweeper `008e18b`)
- [x] Build 49 uploaded and attached to 1.0 on 2026-08-18: the sphere zooms
      in when the menu opens (real faces at finger size, labeled) and Theme
      fans nine swatch faces across the surrounding ring; zoom restores on
      close (vendored from hexsweeper `184058d`)
- [x] Build 50 uploaded and attached to 1.0 on 2026-08-18: the hex menu is
      gone — quiet bar (Undo, New sphere, Flag, ?) plus the ? settings
      sheet (theme, size, warnings, invert, effects, tutorial relaunch);
      themed dig cores and flag sheens on every material; first-launch
      tutorial; end-of-game banner as a labeled card; Share hands the card
      to the native HexShare plugin as an image (vendored from hexsweeper
      `ac4b869`)
- [x] Build 51 uploaded and attached to 1.0 on 2026-08-18: interiors turn
      with the shell (solid metals / nuclei) or open into it (hollow shells:
      Stratosphere, Aurora, Galaxy); themes own depth/seams/marks and the
      Warnings group leaves the sheet; long-press flag paints during the hold
      on mirror themes; "clear" replaces "dig" (vendored from hexsweeper
      `8579d79`). **Regressed on device:** Mercury's interior painter had
      been deleted, so the first clear threw inside the frame loop and the
      sphere stopped answering touch.
- [x] Build 52 uploaded and attached to 1.0 on 2026-08-18: Mercury interior
      restored (grain follows the shell) and the frame loop survives a
      painter exception; the app contract clears/flags/drags on every theme
      with uncaught exceptions captured, and a Playwright WebKit probe covers
      the engine iOS runs; best times per board size (sheet + win banner);
      the Water Wheel ships as a hidden second sphere (`www/wheel.html`, hold
      the mine count) — the payload is now three files (vendored from
      hexsweeper `12f9cec`). **On device Mercury's cleared faces had lost
      their liquid-metal wells** — the interiors pass had replaced every
      mirror core, not just fixed the crash.
- [x] Build 53 uploaded and attached to 1.0 on 2026-08-18: theme rendering
      rolled back to build 50's dig cores (Mercury liquid metal, sky glass,
      plasma, curtains, star field, gold, magma — the reference); the ?
      sheet is tabbed Play, Themes, Board, Settings (vendored from
      hexsweeper `f32a0b2`)
- [x] Build 54 uploaded and attached to 1.0 on 2026-08-18: only Mercury
      (liquid metal) and Galaxy (star field) keep a dig core; Stratosphere,
      Ion Storm, Aurora, Gilded Ribbon and Heat Lightning clear to matte
      wells with depth + seams; Gilded Ribbon flags are red, Heat Lightning
      flags blue (vendored from hexsweeper `027d005`)
- [x] Build 55 uploaded and attached to 1.0 on 2026-08-18: interiors —
      Stratosphere porcelain, Ion Storm cobalt, Gilded Ribbon gold, Heat
      Lightning ivory (all seamless decals with depth); Galaxy's black hole
      seen through the cleared faces; Heat Lightning's bolts (vendored from
      hexsweeper `5a2a2e5`). **On device the black hole bled past the rim
      while spinning** (edge-on windows).
- [x] Build 56 uploaded and attached to 1.0 on 2026-08-18: interiors round
      two — Galaxy black hole larger, no star arcs, an infalling star, B&W
      ring counts; Aurora curtains; Ion Storm plasma filaments over cobalt;
      Stratosphere sky + clouds; Heat Lightning cloud deck lit by sheet
      flashes; interior effects clip to the sphere disc and only use faces
      with z > 0.22 (rim bleed fixed). Water Wheel floats (bob/sway
      physics), its tutorial page-2 art redrawn, and the sheet's Board tab
      carries a wave button that opens it (vendored from hexsweeper
      `0da1e04`)
- [x] Build 57 uploaded and attached to 1.0 on 2026-08-18: Stratosphere
      flags red; Ion Storm (cobalt), Aurora (verdigris) and Heat Lightning
      (copper) back to plain seamless metals with depth — their interior
      effects unmapped; Galaxy's black hole and Stratosphere's sky stay
      (vendored from hexsweeper `77ec5ed`)
- [x] Build 58 uploaded and attached to 1.0 on 2026-08-18: drag
      sensitivity follows the sphere's screen size (~1.3× finger tracking;
      direction unchanged — the face follows the finger on both axes),
      same in the Wheel (vendored from hexsweeper `fd781ee`)
- [x] Build 59 uploaded and attached to 1.0 on 2026-08-18 (after the daily
      cap cleared): Aurora, Ion Storm, Gilded Ribbon, Heat Lightning,
      Stratosphere clear to mono wells with depth + seams on the Light/Dark
      model; only Mercury's liquid metal and Galaxy's black hole remain as
      interiors; horizontal drag mirrored by default (Invert X = finger-
      following; stored prefs migrate v1→v2); the Board-tab Wheel door is
      icon-only (vendored from hexsweeper `c5a8a9c`)
- [x] Build 60 uploaded and attached to 1.0 on 2026-08-18: rotation fix —
      the canvas backing store now heals itself whenever it stops matching
      its element, so a landscape trip no longer leaves the board stretched
      in portrait (iOS drops or mis-times the orientation resize); the
      mirror canvas carries the same guard (vendored from hexsweeper
      `9db1a58`)
- [x] Build 61 uploaded and attached to 1.0 on 2026-08-19: theme roster
      converges on the canonical nine (Shell/Ink/Float/Card/Earth/Moon/Glow
      shelved from the cycle); help sheet documents the real keys (T, S/M/L;
      dead C removed) (vendored from hexsweeper `da4194e`). Android test 17
      ships the same payload. Archived, exported and uploaded from a local
      terminal, where codesign can reach the login keychain
      (`errSecInternalComponent` appears over a remote shell). Processing
      took ~40 minutes. Screenshots regenerated at 61 and uploaded (six 6.9"
      iPhone, six iPad 13"), replacing the build-51 sets; description,
      keywords and promotional text pushed. No What's New — App Store
      Connect has no such field for a first release.
- [x] Build 62 uploaded and attached to 1.0 on 2026-08-19: chording on the
      sphere — double-tap a number whose flags are all placed and the rest of
      its neighbors clear at once. Matches the flat game: it goes by the
      flags, not the board, so a misplaced one detonates and the mine that
      blows becomes the detonator. Zeros cascade through the flood, and the
      whole chord is one undo step. Help sheet documents it under Play
      (vendored from hexsweeper `d0a91f7`). Android versionCode 18 ships the
      same payload. Processed in ~3 minutes. Screenshots unchanged — chording
      alters no visuals. Supersedes 61.
- [x] Build 63 uploaded and attached to 1.0 on 2026-08-19 — release candidate:
      chording on both spheres and in flag mode, since a flag on an open face
      does nothing and flags-then-clear is the sequence it exists for. On the
      Wheel a chord onto a bad flag arms the mine instead of ending the run,
      and drowned mines count alongside flags because they cannot be flagged.
      The Wheel drops its tutorial entirely — it is an easter egg. Fixes a
      native-bundle escape: the bloom's Home did a bare `location.href = '../'`,
      which from the payload root stranded the WebView with no way back; Home
      now reads `HEXSWEEPER_HOME_HREF` and the exporter refuses to ship a bare
      climb (vendored from hexsweeper `4c04cab`). Android test 19 ships the
      same payload. Screenshots unchanged. Supersedes 62.
- [x] 1.0 (63) approved and Ready for Sale on 2026-09-01 after 13 days in
      Waiting for Review; an expedited-review request was filed that evening
      through the App Review contact form, and a pending program agreement had
      been accepted the same day.
- [x] Build 64 (1.0.1) uploaded 2026-09-01 and attached to the new 1.0.1
      version (What's New set from `app-store/metadata/en-US/release_notes.txt`;
      not submitted). Invert prefs move to a v4 key with no migration so every
      device starts finger-following on both axes; Ion Storm, Gilded Ribbon and
      Heat Lightning clear to seamless cobalt, gold and copper cores; Stratosphere
      keeps porcelain wells and its cliff walls take the light fill; app icon is
      a straight crop of an Ion Storm TestFlight screenshot (vendored from
      hexsweeper `d9a75aa`). Android test 20 (versionName 1.0.1-test) ships the
      same payload and is live at dr.eamer.dev/downloads/apps/hexsweeper/.
      Screenshots unchanged.
- [x] Build 65 (1.0.1) uploaded 2026-09-01 and attached to 1.0.1 in place of
      64: same payload, new icon — a tight surface crop of the Gilded Ribbon
      board (`scripts/generate-icon.py --source` plus a full-bleed 1024 for the
      iOS slots). Android versionCode 21 (not published; test 20 stays on the
      download page). App Previews rendered with `scripts/store-preview.mjs`
      (24 s, 886x1920 and 1200x1600, H.264 30 fps) from the sealed payload.
- [x] Build 66 (1.0.1) uploaded 2026-09-02 and attached to 1.0.1 in place of
      65: icon is now the Dark-theme board sitting low in the frame, earthrise
      style (`scratch: earth-dark-b-rise`; composed from a `store-shots` render,
      not `generate-icon.py`'s own render). Android versionCode 22, unpublished.
      Previews for both families are uploaded and processed on 1.0.1 with the
      poster frame at 13 s.
- [x] Build 67 (1.0.1) uploaded 2026-09-02 and attached to 1.0.1 in place of
      66: same earthrise icon, limb raised to the top third with a red flag in
      frame (`scratch: earth-dark-a-third`). Promotional text refreshed for
      1.0.1. Android versionCode 23, unpublished.
- [x] Build 68 (1.0.1) uploaded 2026-09-02 and attached to 1.0.1 in place of
      67: icon is a centered 78% crop of the Heat Lightning board (copper metal
      core, blue flag) — the mono earthrise reads too austere. Android
      versionCode 24, unpublished.
- [x] Build 69 (1.0.1) uploaded 2026-09-02 and attached to 1.0.1 in place of
      68: icon is the Dark board with its center on the bottom-right corner of
      the frame (radius 1.08× the icon), limb arcing across the top-left with
      the red flag pair on the edge (`scratch: corner-dark-a-br-108`). Android
      versionCode 25, unpublished.
- [x] **1.0 submitted for App Store review on 2026-08-19** with build 63
      attached. ASC reports `WAITING_FOR_REVIEW`, release type
      `AFTER_APPROVAL`. What is live on dr.eamer.dev and what is in the
      submitted binary are the same payload, hexsweeper `4c04cab`.

Still owed:

- [ ] **App Privacy nutrition labels: must be done in the ASC web UI.** The
      API has no endpoint for them (`appPrivacyDetails` → "URL path is not
      valid"). Answer: no data collected, of any kind. Apple gates submission
      on this section, so 1.0 reaching `WAITING_FOR_REVIEW` implies it was
      answered; the API cannot confirm it, so this box stays for a human to
      tick after checking the web UI.
- [ ] `docs/DEVICE_VERIFY.md` signed on hardware
- [x] iPad screenshots: done 2026-08-18 (six at 2064×2752, uploaded)
- [x] The ASC device capture `02-sphere.png` (HUD caught mid-render) is gone
      with the old set

Export compliance is already answered: `ITSAppUsesNonExemptEncryption = false`.

### Screenshot capture

The base iPhone 17 sim is 1206×2868; **not** an accepted size. Create a Pro
Max, which is exactly the 6.9" requirement:

```bash
xcrun simctl create "Shots" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max \
  com.apple.CoreSimulator.SimRuntime.iOS-26-5
xcrun simctl io <udid> screenshot shot.png      # 1320x2868
```

Upload is a three-step dance per image: reserve (`POST /v1/appScreenshots`),
PUT each `uploadOperations` chunk, then commit with the file's **MD5** in
`sourceFileChecksum`. Set type `APP_IPHONE_67` covers 6.9".

## Amazon Appstore (Fire tablets)

Assets staged under `app-store/amazon/`:

- `images/icon-512.png` and `images/icon-114.png` show the same sphere close-up
  as the App Store master icon, resized for Amazon.
- `images/feature-1024x500.png`: landscape crop of the Mercury store
  capture (real gameplay, no text overlay).
- `en-US/`: listing copy adapted from the iOS metadata. The plain name
  "Hexsweeper" is expected to be available on Amazon; the "3D" suffix was
  an Apple name-collision workaround only.

Amazon accepted the signed and verified `1.0.4 (29)` release for review at
08:54 AM PDT on 2026-09-04. That console receipt reported **UNDER REVIEW** and estimated
approval before 09:00 AM PDT on 2026-09-09. The submitted targeting is 12 Fire
tablet models, all Amazon Appstore countries and regions, free pricing, and no
Fire TV or Automotive devices.

The submission includes the completed content rating, no-data-collection
answers, reviewer instructions, export-compliance certification, English copy,
three consistent landscape screenshots, both icons, and the promotional image.
The physical Fire-tablet functional, direct/ambient XL performance, soak, and
final foreground stress evidence remains in `android/AMAZON-RELEASE.md`.

On November 29, 2026 Amazon still served `1.0.14 (39)`. The signed
`1.0.18 (43)` APK is its next update and needs the Fire-tablet checks first.

## iOS 1.0.10 (82), prepared 2026-12-22

More games gains Bridges, Galaxies and Folding: three rows in `MoreGames.all`, their link schemes under
`LSApplicationQueriesSchemes`, and their icons. Every icon in the sheet is now the game's current app icon
(the earlier ones were the colored icons the apps had before 2026-12-09). Each row's line is the game's App
Store subtitle. The game itself is unchanged.
The build number is one above the highest App Store Connect held on 2026-12-22.

The same build adds the system rating prompt (iOS only). The app counts cleared spheres and asks at 2, 6 and 15:
the second win (the first can be luck on the smallest sphere), then the sixth and the fifteenth. It asks two seconds after the solve, never with a sheet up, and the
system decides whether the prompt shows (at most three times a year). The counts live in `RatingPrompt.moments`
(`ios/App/App/AppDelegate.swift`); they start from this version, so earlier solves are not counted. Android has no
prompt: the Play one needs a Google library that F-Droid builds cannot carry.
