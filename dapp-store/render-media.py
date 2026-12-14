#!/usr/bin/env python3
"""Renders the dApp Store listing media: 512 icon, 1200x600 banner and framed 1080x1920 screenshots.

Run from the repo root: python3 dapp-store/render-media.py
Needs rsvg-convert, ImageMagick's convert and the Inter font (fonts-inter).
Raw captures are 1080x2400 emulator screenshots in dapp-store/media/raw/.
"""
import importlib.util
import os
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MEDIA = os.path.join(ROOT, 'dapp-store', 'media')
RAW = os.path.join(MEDIA, 'raw')

spec = importlib.util.spec_from_file_location('brand', os.path.join(ROOT, 'assets', 'images', 'brand', 'render-brand.py'))
brand = importlib.util.module_from_spec(spec)
spec.loader.exec_module(brand)

FONT_BOLD = 'Inter-Bold'
FONT_REGULAR = 'Inter-Regular'

SCREENSHOTS = [
    ('01-cobrar.png', 'cobrar-qr.png', 'Charge in pesos.\nGet paid on Solana.'),
    ('02-cobrado.png', 'cobrado-notificacion.png', 'It rings the second\nthe payment lands.'),
    ('03-otro-token.png', 'otro-token-bonk.png', 'Another token?\nCoinGecko vets it.'),
    ('04-cierre.png', 'cierre.png', 'Close the day:\npesos then and now.'),
]


def run(*args):
    subprocess.run(args, check=True)


def gradient(out, width, height):
    run('convert', '-size', f'{width}x{height}', f'gradient:{brand.TEAL}-{brand.TEAL_DARK}', out)


def icon():
    out = os.path.join(MEDIA, 'icon-512.png')
    brand.render(brand.svg(brand.background() + brand.zoomed(brand.mark(), 1.2)), out, 512)
    run('convert', out, '-background', brand.TEAL, '-alpha', 'remove', '-alpha', 'off', out)


def banner():
    out = os.path.join(MEDIA, 'banner-1200x600.png')
    mark = '/tmp/caja-mate-banner-mark.png'
    brand.render(brand.svg(brand.zoomed(brand.mark(), 1.25)), mark, 460)
    gradient(out, 1200, 600)
    run(
        'convert', out,
        mark, '-geometry', '+70+70', '-composite',
        '-font', FONT_BOLD, '-fill', brand.CREAM, '-pointsize', '96', '-annotate', '+560+275', 'Caja Mate',
        '-font', FONT_REGULAR, '-fill', brand.CREAM, '-pointsize', '38',
        '-annotate', '+564+345', 'Charge in pesos.',
        '-annotate', '+564+395', 'Get paid in USDC on Solana.',
        '-fill', brand.GREEN, '-pointsize', '28', '-annotate', '+564+465', 'Prices by CoinGecko',
        '-alpha', 'off', out,
    )
    print('wrote', os.path.relpath(out, ROOT))


def screenshot(name, raw, caption):
    out = os.path.join(MEDIA, 'screenshots', name)
    shot = '/tmp/caja-mate-shot.png'
    # Rounded phone screen with a soft shadow, scaled to leave room for the caption.
    run(
        'convert', os.path.join(RAW, raw), '-resize', '648x1440!',
        '(', '-size', '648x1440', 'xc:black', '-fill', 'white', '-draw', 'roundrectangle 0,0 647,1439 44,44', ')',
        '-alpha', 'off', '-compose', 'CopyOpacity', '-composite',
        '(', '+clone', '-background', 'black', '-shadow', '45x24+0+16', ')', '+swap',
        '-background', 'none', '-compose', 'Over', '-layers', 'merge', '+repage', shot,
    )
    gradient(out, 1080, 1920)
    run(
        'convert', out,
        '-font', FONT_BOLD, '-fill', brand.CREAM, '-pointsize', '72', '-interline-spacing', '8',
        '-gravity', 'north', '-annotate', '+0+110', caption,
        shot, '-gravity', 'south', '-geometry', '+0+-10', '-composite',
        '-alpha', 'off', out,
    )
    print('wrote', os.path.relpath(out, ROOT))


def main():
    os.makedirs(os.path.join(MEDIA, 'screenshots'), exist_ok=True)
    icon()
    banner()
    for name, raw, caption in SCREENSHOTS:
        screenshot(name, raw, caption)


if __name__ == '__main__':
    main()
