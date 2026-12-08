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
  Web     favicon/favicon.svg, favicon.ico (16, 32, 48), favicon-32.png and
          apple-touch-icon.png for the web game at /games/hexsweeper/. The tab
          icons crop close to the sphere and use a heavier stroke
          (FAVICON_STROKE), which keeps the rim and mesh visible at 32 px; at
          16 px any weight reads as a gray disc with a dark rim.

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
FAVICON = REPO / 'favicon'
FAVICON_VIEW = '21 21 66 66'
FAVICON_STROKE = '0.8'


def variant(ink=INK, paper=PAPER, view=None, stroke=None):
    svg = SOURCE.read_text()
    if stroke:
        svg, count = re.subn(r'(<g id="ink"[^>]*? stroke-width=")[0-9.]+', lambda m: m.group(1) + stroke, svg)
        assert count == 1, 'app-icon.svg lost its <g id="ink" stroke-width>'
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

    tab = variant(view=FAVICON_VIEW, stroke=FAVICON_STROKE)
    tab = re.sub(r'\s*<!--.*?-->', '', tab, flags=re.S).replace(' width="108" height="108"', '', 1)
    FAVICON.mkdir(exist_ok=True)
    (FAVICON / 'favicon.svg').write_text(tab)
    print((FAVICON / 'favicon.svg').relative_to(REPO))
    save(render(tab, 32), FAVICON / 'favicon-32.png', opaque=True)
    save(render(square, 180), FAVICON / 'apple-touch-icon.png', opaque=True)
    sizes = [render(tab, n).convert('RGB') for n in (48, 32, 16)]  # each size drawn, not scaled
    sizes[0].save(FAVICON / 'favicon.ico', sizes=[(n, n) for n in (48, 32, 16)], append_images=sizes[1:])
    print((FAVICON / 'favicon.ico').relative_to(REPO))


if __name__ == '__main__':
    main()
