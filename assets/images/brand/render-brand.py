#!/usr/bin/env python3
"""Renders every Caja Mate brand bitmap from the vector mark below.

Run from the repo root: python3 assets/images/brand/render-brand.py
Needs rsvg-convert (librsvg2-bin) and convert (ImageMagick).

The mark is drawn in Android's 108-unit adaptive-icon grid: everything that must stay
visible sits inside the 66-unit safe circle centred at (54, 54).
"""
import os
import subprocess
import tempfile

TEAL = '#0F766E'
TEAL_DARK = '#134E4A'
GREEN = '#8DC63F'
CREAM = '#FFF8E7'
GOLD = '#F4D58D'

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
IMAGES = os.path.join(ROOT, 'assets', 'images')
BRAND = os.path.join(IMAGES, 'brand')

GOURD = 'M41,41 C41,47 34,51 34,62 A20,20 0 0 0 74,62 C74,51 67,47 67,41 Z'
BOMBILLA = 'M57,43 L67.5,28.5 L72,27.5'
# Shrinks the drawing about (54, 56) so the bombilla tip stays inside the safe circle.
FIT = 'translate(1.08,1.12) scale(0.98)'


def finder(x, y, color, size=8.0, ring=1.6):
    inner = size - 2 * ring * 2
    return (
        f'<path fill="{color}" fill-rule="evenodd" d="M{x},{y} h{size} v{size} h-{size} Z '
        f'M{x + ring},{y + ring} v{size - 2 * ring} h{size - 2 * ring} v-{size - 2 * ring} Z"/>'
        f'<rect x="{x + 2 * ring}" y="{y + 2 * ring}" width="{inner}" height="{inner}" fill="{color}"/>'
    )


def qr(color):
    cell = 2.0
    modules = [(0, 0), (2, 0), (1, 1), (3, 1), (0, 2), (2, 2), (3, 3), (1, 3)]
    dots = ''.join(
        f'<rect x="{57 + c * cell}" y="{60 + r * cell}" width="{cell}" height="{cell}" fill="{color}"/>'
        for c, r in modules
    )
    return finder(45, 50, color) + finder(57, 50, color) + finder(45, 60, color) + dots


def mark(body=CREAM, rim=GREEN, straw=GOLD, code=TEAL):
    return (
        f'<g transform="{FIT}">'
        f'<path d="{BOMBILLA}" fill="none" stroke="{straw}" stroke-width="3.2" '
        f'stroke-linecap="round" stroke-linejoin="round"/>'
        f'<path d="{GOURD}" fill="{body}"/>'
        f'<rect x="38.5" y="37.5" width="31" height="5.5" rx="2.75" fill="{rim}"/>'
        f'{qr(code)}'
        '</g>'
    )


def background():
    return (
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{TEAL}"/><stop offset="1" stop-color="{TEAL_DARK}"/>'
        '</linearGradient></defs><rect width="108" height="108" fill="url(#bg)"/>'
    )


def svg(content, view='0 0 108 108'):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}">{content}</svg>'


def monochrome():
    # Themed icons tint this layer, so the QR has to be cut out of the gourd, not painted on it.
    return svg(
        '<defs><mask id="m"><rect width="108" height="108" fill="#fff"/>'
        f'<g transform="{FIT}">{qr("#000")}</g></mask></defs>'
        f'<g mask="url(#m)">{mark(body="#fff", rim="#fff", straw="#fff", code="#fff")}</g>'
    )


def zoomed(content, scale):
    offset = 54 - 54 * scale
    return f'<g transform="translate({offset},{offset}) scale({scale})">{content}</g>'


def render(svg_text, out, size, height=None):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg_text)
        path = f.name
    args = ['rsvg-convert', '-w', str(size), '-h', str(height or size), path, '-o', out]
    subprocess.run(args, check=True)
    os.unlink(path)
    print('wrote', os.path.relpath(out, ROOT))


def main():
    os.makedirs(BRAND, exist_ok=True)
    with open(os.path.join(BRAND, 'caja-mate-mark.svg'), 'w') as f:
        f.write(svg(background() + mark()) + '\n')

    render(svg(background()), os.path.join(IMAGES, 'android-icon-background.png'), 512)
    render(svg(mark()), os.path.join(IMAGES, 'android-icon-foreground.png'), 512)
    render(monochrome(), os.path.join(IMAGES, 'android-icon-monochrome.png'), 432)
    # Legacy and store icons are shown unmasked, so the mark can fill more of the square.
    full = svg(background() + zoomed(mark(), 1.2))
    render(full, os.path.join(IMAGES, 'icon.png'), 1024)
    render(full, os.path.join(IMAGES, 'favicon.png'), 48)
    # Android 12+ crops the splash icon to a circle two thirds the width of its box.
    render(svg(mark()), os.path.join(IMAGES, 'splash-icon.png'), 512)


if __name__ == '__main__':
    main()
