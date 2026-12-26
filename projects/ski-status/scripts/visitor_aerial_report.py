"""Write a local, standalone review of the published visitor pins against their source imagery."""
import argparse
import base64
import hashlib
import re
from html import escape
from pathlib import Path
from statistics import median

from visitor_facilities import AUDIT, CACHE, DATA, photo_bounds, read, require, require_https, rows
from visitor_snapshots import before_area_parking
from visitor_winter_parking import baseline

FOLDER = AUDIT / 'aerial-review'
STYLE = """
*{box-sizing:border-box}body{margin:0;color:#173841;background:#eff3f0;font:16px/1.5 system-ui,sans-serif}
main{max-width:1060px;margin:auto;padding:28px 18px 80px}h1,h2,h3{line-height:1.15;letter-spacing:-.03em;margin:.45em 0}
h1{font-size:clamp(2rem,5vw,3.6rem)}h2{margin-top:2em}h3{font-size:1.55rem}p{margin:.65em 0}header{max-width:800px}
a{color:#006859;text-underline-offset:3px}small{color:#516a70;font-size:.85rem}nav{display:flex;gap:8px 24px;flex-wrap:wrap}
article{margin:16px 0;padding:20px;background:#fff;border:1px solid #cddbd6;border-radius:12px}
article:target{border-color:#007965}figure{margin:0}svg{display:block;width:100%;border-radius:6px;background:#1c2c31}
figcaption{font-size:.8rem;margin-top:.55em}ol{padding-left:1.35em}li{margin-block:.45em}li::marker{font-weight:700}
li a{display:inline-block}.photo{display:grid;grid-template-columns:minmax(280px,44%) 1fr;gap:24px}
.summary{font-variant-numeric:tabular-nums;font-weight:650;color:#006455}.next{border-top:1px solid #dae5de;padding-top:10px;font-size:.94rem}
@media(max-width:720px){.photo{display:flex;flex-direction:column;gap:14px}article{padding:14px}}
@media print{article{break-inside:avoid}nav{display:none}}
"""


def link(url, label):
    require_https(url)
    return f'<a href="{escape(url)}">{escape(label)}</a>'


def figure(cache, area, entry, places):
    image = entry['imagery']
    west, south, east, north = photo_bounds(image)
    blob = (cache / 'aerial' / area / 'pc.jpg').read_bytes()
    require(hashlib.sha256(blob).hexdigest() == image['sha256'], f'Unexpected image for {area}')

    def project(point):
        lon, lat = point
        return (round(900 * (lon - west) / (east - west), 2), round(900 * (north - lat) / (north - south), 2))

    # Keep the map at a common 200 m span. Frame both markers when a lodge has moved.
    points = [project(place['point']) for place in places]
    parts = []
    for place in places:
        if 'outline' in place:
            ring = [project(p) for p in place['outline']]
            points.extend(ring)
            coords = ' '.join(f'{x},{y}' for x, y in ring)
            parts.append(f'<polygon points="{coords}" fill="#18aefc44" stroke="#a9ebff" stroke-width="2"/>')
    for index, (x, y) in enumerate(points[:len(places)], 1):
        parts.append(f'<circle cx="{x}" cy="{y}" r="11" fill="#003e3c" stroke="white" stroke-width="2"/>'
                     f'<text x="{x}" y="{y+5}" fill="white" text-anchor="middle" font-size="14" font-weight="700">{index}</text>')
    if entry.get('previousLodge'):
        x, y = project(entry['previousLodge']['coordinates'])
        points.append((x, y))
        parts.append(f'<circle cx="{x}" cy="{y}" r="16" fill="none" stroke="#ff9935" stroke-width="4"/>')
    span = max(400, max(max(axis) - min(axis) for axis in zip(*points)) + 70)
    left, top = (max(0, min(900-span, (min(axis)+max(axis)-span) / 2)) for axis in zip(*points))
    top = max(top, image.get('firstFullRow', 0))
    require(all(left <= x < left + span and top <= y < top + span for x, y in points), 'Clipped marker')
    caption = 'North up · USDA NAIP · ' + image['captured']
    return (f'<figure><svg viewBox="{left} {top} {span} {span}" role="img" aria-label="Visitor pins on {caption}">'
            f'<image width="900" height="900" href="data:image/jpeg;base64,{base64.b64encode(blob).decode()}"/>'
            + ''.join(parts) + f'<g transform="translate({left+16} {top+span-16})">'
            '<path d="M0 -5V0H100V-5" stroke="black" stroke-width="6" fill="none"/>'
            '<path d="M0 -5V0H100V-5" stroke="white" stroke-width="3" fill="none"/>'
            '<text x="50" y="-7" fill="white" stroke="black" stroke-width="3" paint-order="stroke" '
            f'text-anchor="middle" font-size="13">50 m</text></g></svg><figcaption>{caption}</figcaption></figure>')


def destination(site, sources):
    def evidence(name):
        code = site.get('tenantSheets', {}).get(name, site['sheet'])
        return link(sources[code], name)
    precision = dict(site='Approximate site', lot='Lot outline', point='Mapped point', building='Building')[site['precision']]
    tenants = [evidence(name) for name in site.get('food', []) + site.get('services', [])]
    extra = '<br>' + ' · '.join(tenants) if tenants else ''
    return f'<li><b>{evidence(site["name"])}</b> · <small>{precision}</small>{extra}</li>'


def render(cache):
    audit = read(FOLDER / 'review.json')
    scores = rows(FOLDER / 'coverage.csv')
    names = {a['id']: a['name'] for a in read(DATA / 'areas.json')}
    for row in scores:
        area = row['area']
        require(re.fullmatch(r'[a-z0-9-]+', area) and area in names and area in audit, 'Invalid report area')
    sample = [r for r in scores if r['afterRoofM']]
    pins = sum(int(r['pins']) for r in scores)
    added = sum(int(r['newPins']) for r in scores)
    changed = [r['area'] for r in sample if float(r['movedM'])]
    jumps = ''.join(f'<a href="#{area}">{escape(names[area])} ↓</a>' for area in changed)
    yield f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'">
<title>Ski area facility review</title><style>{STYLE}</style><main id="top"><header><small>SKI STATUS　 /　 AERIAL REVIEW　 /　 18 DEC 2026</small>
<h1>Visitor facilities from above</h1><p class="summary">{len(scores)} areas · {pins} pins · {added} additional locations · {len(changed)} lodge corrections</p>
<p>Numbers locate the entries beside each photo. An orange ring marks the earlier lodge position.
Blue shading shows an outlined lot. Other parking pins indicate the general area.</p>
<p>Across {len(sample)} U.S. roofs the median offset changed from {median(float(r['beforeRoofM']) for r in sample):.1f} m
to {median(float(r['afterRoofM']) for r in sample):.1f} m. Roof centers are visual estimates. They do not measure door or GPS accuracy.
For Canada and Japan, open the linked imagery to inspect the base.</p>
<nav><b>Jump to corrections</b>{jumps}</nav></header>"""
    originals = baseline()
    for index, row in enumerate(scores):
        area = row['area']
        entry = audit[area]
        data = before_area_parking(area, originals)
        require(len(data['places']) == int(row['pins']), f'Changed aerial inventory at {area}')
        image = entry['imagery']
        if index % 10 == 0:
            yield f'<h2>Batch {int(row["group"])}</h2>'
        photo = figure(cache, area, entry, data['places']) if row['captured'] else ''
        yield f'<article id="{area}" class="{"photo" if photo else ""}">{photo}<div>'
        acreage = f"{float(row['acres']):,.2f}".rstrip('0').rstrip('.') + ' acres' if row['acres'] else 'Unranked'
        yield f'<small>{index+1:02d}　/　{acreage}　/　{link(image["url"], image["provider"])}</small>'
        yield f'<h3>{escape(names[area])}</h3>'
        if row['afterRoofM']:
            earlier = f"{float(row['beforeRoofM']):.1f} m → " if float(row['movedM']) else ''
            yield f'<p class="summary">Roof offset　{earlier}{float(row["afterRoofM"]):.1f} m</p>'
        yield f'<p>{escape(entry["observed"])}</p><ol>'
        yield from (destination(place, data['sources']) for place in data['places'])
        yield f'</ol><p class="next"><b>Next check</b>　{escape(row["nextCheck"])}</p>'
        yield '<nav><a href="#top">Back to top ↑</a>'
        for n, url in enumerate(entry.get('support', []), 1):
            yield link(url, f'Reference {n}')
        yield '</nav></div></article>'
    yield ('<footer>Map features © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · '
           '<a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a> · Microsoft Building Footprints. '
           'USDA NAIP imagery via Microsoft Planetary Computer. Visual checks via Esri World Imagery and GSI Japan.</footer></main></html>')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--cache', type=Path, default=CACHE)
    cli.add_argument('--output', type=Path, default=CACHE / 'aerial-review.html')
    args = cli.parse_args()
    args.output.write_text('\n'.join(render(args.cache)) + '\n', encoding='utf-8')
