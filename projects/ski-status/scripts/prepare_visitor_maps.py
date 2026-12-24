"""Rebuild local label candidates from the checked map archive. Requires Poppler, Pillow and macOS Vision."""
import argparse
import hashlib
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image
from visitor_facilities import ASSETS, AUDIT, CACHE, require, rows

Image.MAX_IMAGE_PIXELS = 280_000_000


def render(document, base, folder):
    if document.suffix.lower() == '.pdf':
        meta = subprocess.check_output(['pdfinfo', document], text=True)
        pages = int(re.search(r'^Pages:\s+(\d+)', meta, re.M)[1])
        subprocess.run(['pdftotext', '-layout', document, folder / 'native'], check=True)
        subprocess.run(['pdftoppm', '-scale-to', '3000', '-jpeg', '-jpegopt', 'quality=94', document, base], check=True)
        return pages
    with Image.open(document) as image:
        image.draft('RGB', (3000, 2200))
        image.thumbnail((3000, 3000))
        if image.mode in ('RGBA', 'LA', 'P'):
            image = image.convert('RGBA')
            bg = Image.new('RGB', image.size, 'white')
            bg.paste(image, mask=image.getchannel('A'))
            image = bg
        image.convert('RGB').save(str(base) + '-1.jpg', quality=94)
    return 1


def scan(sheet, assets, cache, reader):
    source = assets / sheet['asset']
    folder = cache / 'text' / sheet['sha']
    count = int(sheet['pages'])
    if (folder / 'complete').exists() and len(list(folder.glob('*.json'))) == count:
        return
    require(hashlib.sha256(source.read_bytes()).hexdigest() == sheet['sha'], f'Changed source {source}')
    folder.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as tmp:
        pages = render(source, Path(tmp) / 'page', folder)
        files = sorted(Path(tmp).glob('page-*.jpg'))
        require(len(files) == pages == count, f'Page count mismatch in {source}')
        for file in files:
            target = folder / (str(int(file.stem[5:])) + '.json')
            with Image.open(file) as page:
                page.thumbnail((940, 940))
                page.save(target.with_suffix('.jpg'), quality=82)
            subprocess.run([reader, '--horizontal', file], check=True)
            shutil.copyfile(str(file) + '.json', target)
        (folder / 'complete').write_text(str(count))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--reader', required=True, type=Path, help='Compiled read-resort-map.swift')
    cli.add_argument('--assets', type=Path, default=ASSETS)
    cli.add_argument('--cache', type=Path, default=CACHE)
    cli.add_argument('--area', help='Refresh one area')
    args = cli.parse_args()
    for item in rows(AUDIT / 'maps.csv'):
        if item['sha'] and (not args.area or args.area == item['id']):
            scan(item, args.assets, args.cache, args.reader.resolve())
