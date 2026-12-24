"""Optional extraction from archived USGS, LidarBC and Kartverket data.

Requires NumPy, pyproj, laspy[lazrs] and tifffile. The normal facility build
only needs the small, checksum-verified extracts. No network requests here.
"""
import argparse
import gzip
from datetime import datetime, timedelta, timezone
import hashlib
from pathlib import Path

from visitor_facilities import AUDIT, CACHE, read, require


def extract(survey, paths):
    import numpy as np
    from pyproj import Transformer

    lon, lat = survey['origin']
    local = Transformer.from_crs(4326, f'+proj=aeqd +lon_0={lon} +lat_0={lat} +datum=WGS84 +units=m',
                                 always_xy=True)
    inverse = Transformer.from_crs(survey['epsg'], 4326, always_xy=True)
    cx, cy = inverse.transform(lon, lat, direction='INVERSE')

    def offsets(x, y):
        return local.transform(*inverse.transform(x, y))

    width = survey['radius']
    if survey['epsg'] == 25832:
        import tifffile
        surface, ground = (tifffile.imread(path) for path in paths)
        require(surface.shape == ground.shape == (180, 180), 'Expected centered 1 m Kartverket grids')
        row, col = np.indices(surface.shape)
        x, y = offsets(cx + col - 89.5, cy + 89.5 - row)
        values = np.stack([x, y, surface, surface-ground], -1).reshape(-1, 4)
    else:
        import laspy
        blocks = []
        for path in paths:
            with laspy.open(path) as reader:
                for cloud in reader.chunk_iterator(600000):
                    near = ((np.abs(np.asarray(cloud.x) - cx) < 1.7*width) &
                            (np.abs(np.asarray(cloud.y) - cy) < 1.7*width))
                    if not near.any():
                        continue
                    part = cloud[near]
                    x, y = offsets(np.asarray(part.x), np.asarray(part.y))
                    # These LAZ files use adjusted GPS seconds. The project year
                    # can differ from the local flight by a year or more.
                    local_time = part.gps_time[(np.abs(x) <= survey['window']) & (np.abs(y) <= survey['window'])]
                    if len(local_time):
                        for value in (min(local_time), max(local_time)):
                            gps = datetime(1980, 1, 6, tzinfo=timezone.utc) + timedelta(seconds=1e9 + float(value))
                            leap = 15 if gps.year == 2012 else 18  # local flights are June 2012 or 2017–22
                            require((gps - timedelta(seconds=leap)).date().isoformat() == survey['captured'],
                                    f'Recheck flight date at {path}')
                    blocks.append(np.stack([x, y, part.z, part.classification,
                                            part.return_number, part.number_of_returns], 1))
        require(blocks, 'No cloud coverage at pin')
        pts = np.concatenate(blocks)
        pts = pts[(abs(pts[:, :2]) < width).all(1)]
        ground = pts[pts[:, 3] == 2, :3]
        require(len(ground) > 42, 'Too few ground returns')
        # Canopy often dominates first returns. Retain intermediate returns
        # where the roof itself gives multiple reflections. Fit the
        # local ground in 4 m cells using at least 43 nearby class-2 samples.
        if survey.get('returns', 'last') == 'last':
            pts = pts[pts[:, 4] == pts[:, 5]]
        pts = pts[:, :3]
        cell = np.floor(pts[:, :2]/4)
        height = np.zeros(len(pts))
        for ix, iy in np.unique(cell, axis=0):
            block = (cell[:, 0] == ix) & (cell[:, 1] == iy)
            dist = (ground[:, 0]-4*ix-2)**2 + (ground[:, 1]-4*iy-2)**2
            zone = ground[dist <= max(25, np.partition(dist, 42)[42])]
            plane = np.linalg.lstsq(np.c_[zone[:, :2], np.ones(len(zone))], zone[:, 2], rcond=None)[0]
            height[block] = pts[block, 2] - np.c_[pts[block, :2], np.ones(block.sum())] @ plane
        values = np.c_[pts, height]
    samples = values[(abs(values[:, :2]) <= survey['window']).all(1)]
    require(len(samples) > 0 and np.isfinite(samples).all(), 'Missing height samples')
    # Store integer millimetres for deterministic comparisons. This is storage
    # resolution only and says nothing about the accuracy of a survey.
    return ''.join('%d,%d,%d,%d\n' % tuple(row) for row in np.rint(samples * 1000).astype(int)).encode()


def rebuild(folder, cache):
    catalog = read(AUDIT / 'site-review/surveys.json')
    cache.mkdir(parents=True, exist_ok=True)
    for key, survey in catalog.items():
        paths = []
        for entry in survey['files']:
            path = folder / survey['area'] / entry['name']
            with path.open('rb') as handle:
                require(hashlib.file_digest(handle, 'sha256').hexdigest() == entry['sha256'], f'Changed {path}')
            paths.append(path)
        blob = extract(survey, paths)
        require(hashlib.sha256(blob).hexdigest() == survey['sha256'], f'Recheck samples for {key}')
        (cache / (key + '.csv.gz')).write_bytes(gzip.compress(blob, mtime=0))
        print(key, blob.count(b'\n'), 'height samples')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('raw', type=Path, help='Staged site-surveys directory containing area folders')
    cli.add_argument('--cache', type=Path, default=CACHE / 'site-review')
    args = cli.parse_args()
    rebuild(args.raw, args.cache)
