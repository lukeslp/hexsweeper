# Restoring Help after activity recreation

Android can recreate the WebView while the same task and process stay alive.
That used to close Help even when the board restored correctly.

The game saves the active tab, scroll position, focus target and whether
Help is open. It keeps these settings separate from the board autosave.
When Android restores an activity, the native shell tells the page whether
there was a saved activity bundle. The page applies that information once.
A cold start clears stale Help state. Returning from Wheel starts a new page.

## Browser checks

From the repository root with Chrome and Playwright installed, run

```sh
python3 tools/export-collection.py --app
node tools/test-native-ui-session.mjs
```

The test covers reloads, dismissal, focus, scroll and unavailable storage.
[Emulator checks](native-restoration-emulator-20261105.md) cover native activity
recreation. Test physical folds and assistive input on a device separately.
