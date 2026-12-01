# Amazon Appstore — Hexsweeper (Fire tablet)

**Priority:** Fire tablet. There is no Fire TV build; the sphere is drag-driven
and has no D-pad model.

## Package

| | |
|---|---|
| Application ID | `app.hexodus.ios` |
| Version | `1.0.14 (39)` (live on Amazon since 2026-11-26; 1.0.4 (29) before it) |
| minSdk / targetSdk | 24 / 36 |
| Permissions | `app.hexodus.ios.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` only (Capacitor-generated, self-scoped) |
| Native code | none — universal APK, pure WebView |
| Listing pack | `../app-store/amazon/` |

`supports-screens` covers small, normal, large, and xlarge. minSdk 24 excludes
Fire OS 5 devices (API 22); Amazon filters those out automatically.

Google Play Services is **not** linked. The build does not reference the
`com.google.gms.google-services` plugin and there is no `google-services.json`, so
the APK carries no Play dependency — which is what makes it safe on Fire OS.

Track state: **1.0.14 (39) live on Amazon** since 9:08 PM PST on 2026-11-26
(see "1.0.14 (39) update" below). 1.0.4 (29) went live in September 2026: Amazon
accepted that submission at 08:54 AM PDT on 2026-09-04. Package signing, device targeting, copy, icons,
screenshots, functional checks, direct XL rotation, ambient XL rotation, and
the final stress/soak gates pass on KFRASWI.

## Amazon console

| | |
|---|---|
| SKU | `hexsweeper-fire` |
| Category | Games > Brain & Puzzle |
| Refinements | Indie, Casual |
| Language | English |
| Devices | 12 Fire tablet models; no Fire TV or Automotive targets |
| Availability / price | All Amazon Appstore countries and regions / Free |
| State | Under Review — submitted 08:54 AM PDT on 2026-09-04 |
| Estimated approval | Before 09:00 AM PDT on 2026-09-09 |

## The signing key changed — read this before shipping

Builds 16 through 20, published on dr.eamer.dev, were signed with the generic
**Android debug key** (`CN=Android Debug`). Amazon rejects debug-signed APKs.

Build 26 is the first signed with a real release identity; builds 27 through 29
keep that identity:

```
CN=Hexsweeper Android Release, OU=Android, O=Luke Steuber, C=US
SHA-256 40:4F:D1:3D:59:F9:5B:59:FB:93:42:E2:0E:59:53:B1:56:03:83:2D:DA:8C:A7:51:81:C9:59:B4:1F:B5:D5:92
```

Consequences:

- Anyone with a sideloaded test build installed **cannot update in place**.
  They have to uninstall first. Say so on the download page when 26 goes up.
- There is no Play App Signing enrollment, so this key *is* the signature the
  device checks. It cannot be rotated later without the same break.
- The key and its passwords are kept outside this repository, with a
  verified backup. Losing it means the same break.

## Staged artifacts

```
android/dist/release/
  Hexsweeper-1.0.4-29-release.apk
  SHA256SUMS.txt
  PROVENANCE.txt
```

APK SHA-256:
`297299ddda7630c15e0049711015c327b4624c0299f93d5ae515bc76310ae8d3`.

## Build signed release

Set `HEXSWEEPER_ANDROID_STORE_FILE`, `HEXSWEEPER_ANDROID_STORE_PASSWORD`,
`HEXSWEEPER_ANDROID_KEY_ALIAS` and `HEXSWEEPER_ANDROID_KEY_PASSWORD` from your
own secret store, then:

```sh
cd android
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME="$HOME/Library/Android/sdk"
./gradlew :app:clean :app:lintRelease :app:assembleRelease
```

Without those environment variables Gradle silently produces an **unsigned**
release APK — `hasReleaseSigning` in `app/build.gradle` gates the config.

## Device gate (Fire tablet)

Record model + Fire OS version, then verify:

1. Install the signed APK over ADB and launch it
2. The app opens straight into the sphere and restores an unfinished run
3. Drag to rotate the sphere; tap to clear; long-press or Flag to arm a flag
4. Undo, New sphere, and the mines-left / seconds readout all work
5. Open **?** and walk all four tabs (Play · Themes · Board · Settings)
6. Switch several of the nine themes; change board size and confirm the
   per-size best time follows
7. Hold the mine count until the water rises, reach the Water Wheel, and
   return via the Sphere pill with the run intact
8. **Rotate the tablet** — Amazon test criteria require both orientations to
   stay functional and require respecting an orientation lock. The manifest
   sets no `screenOrientation`, so the sphere will reflow; confirm the bottom
   bar and the **?** sheet are still reachable in both
9. Confirm the app fills at least 80% of the screen, centered
10. Frame rate: Amazon wants 25 fps minimum, 55–60 preferred. The sphere is the
    heaviest thing here — watch the largest board size on the weakest tablet
11. Home → resume; sleep/wake; a long run without a crash

Capture 3–5 listing screenshots at an Amazon-accepted size from this exact
signed build.

### Current device evidence — 2026-09-04

- **KFRASWI** (`raspite`), Fire OS 8.0 / Android 11 (API 30), 800×1280 native,
  213 dpi, arm64-v8a. Real multitouch (`touchscreen.multitouch.jazzhand`).
- Signed `1.0.4 (29)` installed over USB ADB and launched; `MainActivity` took
  and held focus. Package flags confirm it is not debuggable. No FATAL, no ANR,
  and no AndroidRuntime errors appeared in logcat.
- True immersive full-screen passes in portrait and landscape: neither the
  status bar nor the navigation bar consumes app space, and the controls remain
  inside the display bounds.
- Horizontal drag follows the finger by default after the versioned preference
  migration. The Invert X control still lets a player choose the old direction.
- Tutorial card opens from **?** (Show the tutorial) and dismisses via **Play**.
- Tap cleared a region with correct flood-fill and 1/2/3 neighbor counts;
  the timer started on that first clear; drag spun the sphere; Undo enabled
  itself after the first move.
- The **?** sheet opens and all four tabs (Play · Themes · Board · Settings)
  are reachable. All nine themes are listed; switching to Aurora applied
  immediately and survived Done.
- **Rotation passes.** Forced to portrait (`accelerometer_rotation 0`,
  `user_rotation 0`) the window resized 1280×800 → 800×1280, the board state
  and the running timer both survived, and the bottom bar and **?** stayed
  reachable. Note: an earlier portrait attempt appeared to fail only because
  `accelerometer_rotation` had been re-enabled and the sensor was holding
  landscape — the app itself never locks orientation (`mOrientation=-1`).
- **Sleep/wake passes.** The revealed board and running timer remained intact
  through screen-off, wake, and unlock; animation resumed without an error.
- A representative 1,002-face board with Heat Lightning and automatic effects
  sustained about 29 animation callbacks per second during repeated drags;
  reduced effects sustained about 32. Android frame statistics recorded zero
  missed-vsync and zero frame-deadline events. Before the Fire-specific renderer
  work, the same interaction was roughly 9 fps.
- The listing screenshots remain the native signed-`1.0.2 (27)` captures at
  1280×800 and 800×1280. Candidate 28 changes only the transient drag path;
  its settled Light frame was checked on-device against those captures.

- **Largest-board gate passes in `1.0.4 (29)`.** Automatic motion on the XL
  2,252-face Light board produced 574 frames in 12 seconds at a 6 ms median,
  9 ms 90th percentile, and no missed vsync. Direct XL rotation then produced
  208 frames at a 7 ms median and 11 ms 90th percentile.
- A five-minute foreground-guarded XL stress pass issued 55 repeated drags and
  produced 2,271 frames at a 13 ms median, 18 ms 90th percentile, and 20 ms
  95th percentile, with no missed vsync, crash, ANR, or process restart.
- Candidate 28 supplied a separate 31-minute process/lifecycle soak (an
  8-minute foreground interval, background/resume, then 22 continuously
  foregrounded minutes) with no crash, ANR, restart, or missed vsync. It also
  exposed the idle-rendering issue that candidate 29 fixes.
- The APK pulled back from `/data/app` after the final stress pass hashes to
  `297299ddda7630c15e0049711015c327b4624c0299f93d5ae515bc76310ae8d3`,
  exactly matching the staged candidate.
- The failed `1.0.2 (27)` baseline was 89 ms median portrait and 77 ms median
  landscape on XL. The fix removes the full retained hit-test projection from
  touch-move events after a gesture becomes a drag; the compact batched drag
  renderer is now the only projection painted during direct rotation.
- Candidate 28's soak also showed that the stopped sphere kept repainting an
  unchanged full-detail canvas. Candidate 29 gives ambient motion the compact
  renderer and parks the static frame loop until input, resize, or animation;
  two screen captures two seconds apart were byte-identical after motion ended.

### Note on portrait layout

In portrait the sphere occupies roughly the middle half of the screen with
large empty bands above and below. The app window still fills the display, so
Amazon's 80%-of-screen criterion is met, but the composition is loose. Worth a
look before leaning on portrait screenshots in the listing.

## Listing pack state

`../app-store/amazon/` already holds icons, copy, and a feature graphic:

| Amazon field | File | State |
|---|---|---|
| Small icon | `images/icon-114.png` | ready, 114×114 |
| App icon | `images/icon-512.png` | ready, 512×512 |
| Promotional image | `images/feature-1024x500.png` | ready, 1024×500 |
| Copy | `en-US/*.txt` | ready, all within limits |
| Reviewer instructions | `en-US/reviewer_instructions.txt` | ready |
| Screenshots | `screenshots/*.png` | ready — 5 native Fire tablet captures |

`en-US/feature_bullets.txt` contains **five** bullets, within Amazon's three-to-
five limit.

The frames in `app-store/screenshots/en-US/` are iPhone and iPad sizes and match
no Amazon-accepted dimension; they are not reused. The four in
`app-store/amazon/screenshots/` were captured on 2026-11-26 from the signed
1.0.14 (39) build on the KFRASWI tablet, on one medium board with a flag placed,
and are the five shots live on the listing:

| File | Size | Shows |
|---|---|---|
| `01_light-1280x800.png` | 1280×800 | Light theme, cleared region and a flag |
| `02_mercury-1280x800.png` | 1280×800 | Mercury theme, same board |
| `03_aurora-1280x800.png` | 1280×800 | Aurora theme |
| `04_heat-lightning-1280x800.png` | 1280×800 | Heat Lightning theme |
| `05_dark-800x1280.png` | 800×1280 | Dark theme, portrait |

They replace the September set (in git history), whose `05_stratosphere` frame
showed a theme the app no longer has.

## 1.0.14 (39) update, November 26, 2026

On the owner's instruction ("bring hexsweeper up to date on amazon"), the signed
direct-download file `hexsweeper-1.0.14-39.apk` (SHA-256
`1a1e078e0554f7d576f7d55ba190d6feaf082874a5bf8b31e3fdc2db8398573f`) went up as
an upcoming version of the existing record, replacing 1.0.4 (29). Same twelve
Fire tablets, no Fire TV or automotive, DRM off. Copy now says seven themes and
drops the warning-style setting; the five screenshots above replaced the old
three. Submitted 12:27 PM PST; live at 9:08 PM PST the same day, 100% rollout.

Fire HD 8 checks on the exact file before submitting: in-place upgrade from
1.0.6 (31) kept the saved game and best time; tap, drag, long-press flag, the
XL board, Home and return, Back closing the sheet, both orientations and all
seven themes; 15 minutes of play at 222 to 236 MB with no crash. Not done: a
full hour, hands-on VoiceView, and a check of the copy Amazon delivers (it
carries Amazon's signature). 1.0.18 (43), which adds the Android feel fix and
the trackball drag, had not been sent to Amazon by November 30. The next Amazon update is 1.0.20
(45), which also has Light and Dark follow the system; whether Fire OS's
WebView reports the system setting has not been checked.

## Amazon submission receipt (1.0.4, September 2026)

Amazon accepted the complete submission at 08:54 AM PDT on 2026-09-04. The
console reports **UNDER REVIEW** with estimated approval before 09:00 AM PDT
on 2026-09-09. The submitted release contains the verified
`Hexsweeper-1.0.4-29-release.apk`, the English listing, three landscape Fire
tablet screenshots (`01`, `03`, and `05`), both icons, the promotional image,
the completed content rating and privacy answers, reviewer instructions, and
the accepted export-compliance certification.
