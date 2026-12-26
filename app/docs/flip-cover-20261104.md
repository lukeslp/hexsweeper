# Cover display layout

At 399 × 441 CSS pixels, the camera strip can cover the Help button.
The native shell puts the Capacitor view in `GameViewport`, measures the
system bars and display cutout, and gives the game the usable rectangle.
At 399 × 352 the four 52 × 56 controls fit and the sphere stays circular.

To check a layout change, launch on the cover display and open Help.
Resize while the sheet is open. Check the close button, the bottom row
and the scroll position. Repeat with the device unfolded and after
returning to the cover. Check keyboard focus separately from touch.

See [keyboard checks](flip-cover-quiet-checks-20261104.md) and
[Help restoration](native-ui-restoration-20261105.md).
