#!/usr/bin/env python3
"""Draw every Hexsweeper app icon from the one vector source.

By Luke Steuber. The icon is the game's sphere as black line work on white
paper (app/design/icon/app-icon.svg, written by scripts/sphere-icon-svg.mjs).
Each size is rendered from the vector, never scaled from another PNG.

    python3 app/scripts/draw-icons.py      (from the repository root)

Writes:
  iOS     AppIcon-512@2x.png (light), AppIcon-dark.png, AppIcon-tinted.png
  Android mipmap-*/ic_launcher_foreground.png  ink on clear, 108 dp layer
          mipmap-*/ic_launcher_monochrome.png  white on clear: themed icons
                                               and the Android 12+ splash
          mipmap-*/ic_launcher.png, ic_launcher_round.png  before Android 8
  Store   fastlane icon.png (F-Droid listing), Amazon icon-512 and icon-114

The adaptive icon's paper is @color/ic_launcher_background. Needs resvg
(`brew install resvg`) and Pillow.
"""

import re
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

APP = Path(__file__).resolve().parents[1]
REPO = APP.parent
SOURCE = APP / 'design' / 'icon' / 'app-icon.svg'
ICON_SET = APP / 'ios' / 'App' / 'App' / 'Assets.xcassets' / 'AppIcon.appiconset'
RES = APP / 'android' / 'app' / 'src' / 'main' / 'res'
LISTING_ICON = REPO / 'fastlane' / 'metadata' / 'android' / 'en-US' / 'images' / 'icon.png'
AMAZON = APP / 'app-store' / 'amazon' / 'images'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
INK, PAPER = '#111', '#fff'
# Square icons crop the 108 canvas to 92 so the sphere fills about two thirds,
# as the Minimal Primitives icon did.
SQUARE_VIEW = '8 8 92 92'


def variant(ink=INK, paper=PAPER, view=None):
    svg = SOURCE.read_text()
    if paper is None:
        svg, count = re.subn(r'\s*<rect id="paper"[^>]*/>', '', svg)
        assert count == 1, 'app-icon.svg lost its <rect id="paper">'
    else:
        svg = svg.replace(f'fill="{PAPER}"', f'fill="{paper}"', 1)
    assert f'stroke="{INK}"' in svg, f'app-icon.svg no longer draws in {INK}'
    svg = svg.replace(f'stroke="{INK}"', f'stroke="{ink}"')
    if view:
        svg = svg.replace('viewBox="0 0 108 108"', f'viewBox="{view}"', 1)
    return svg


def render(svg, size):
    with tempfile.TemporaryDirectory() as tmp:
        src, out = Path(tmp) / 'icon.svg', Path(tmp) / 'icon.png'
        src.write_text(svg)
        subprocess.run(['resvg', '--width', str(size), '--height', str(size), str(src), str(out)], check=True)
        image = Image.open(out)
        image.load()
    return image


def save(image, dest, opaque=False):
    if opaque:  # store icons must have no alpha channel
        image = image.convert('RGB')
    dest.parent.mkdir(parents=True, exist_ok=True)
    image.save(dest, optimize=True)
    print(dest.relative_to(REPO))


def main():
    square = variant(view=SQUARE_VIEW)
    save(render(square, 1024), ICON_SET / 'AppIcon-512@2x.png', opaque=True)
    save(render(variant(ink='#f2f2f2', paper='#000', view=SQUARE_VIEW), 1024), ICON_SET / 'AppIcon-dark.png', opaque=True)
    save(render(variant(ink='#fff', paper='#000', view=SQUARE_VIEW), 1024), ICON_SET / 'AppIcon-tinted.png', opaque=True)
    save(render(square, 512), LISTING_ICON, opaque=True)
    save(render(square, 512), AMAZON / 'icon-512.png', opaque=True)
    save(render(square, 114), AMAZON / 'icon-114.png', opaque=True)

    foreground, monochrome = variant(paper=None), variant(ink='#fff', paper=None)
    for density, scale in DENSITIES.items():
        folder = RES / f'mipmap-{density}'
        layer = round(108 * scale)
        save(render(foreground, layer), folder / 'ic_launcher_foreground.png')
        save(render(monochrome, layer), folder / 'ic_launcher_monochrome.png')
        legacy = round(48 * scale)
        save(render(square, legacy), folder / 'ic_launcher.png', opaque=True)
        disc = render(square, legacy)
        mask = Image.new('L', (legacy * 4, legacy * 4), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, legacy * 4 - 1, legacy * 4 - 1), fill=255)
        disc.putalpha(mask.resize((legacy, legacy), Image.LANCZOS))
        save(disc, folder / 'ic_launcher_round.png')


if __name__ == '__main__':
    main()
