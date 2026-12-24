# Ski-status resort markers, area search and trail shading

December 17, 2026

The review covered the uncommitted ski-status changes on `feature/ski-status` at `f48cece`.
It included the new [lodge file](../../projects/ski-status/data/resort-lodges.json) and [research batches 131 and 132](../../projects/ski-status/research/data-quality-log.md#batch-131-summary).
The two sections below describe the same changes from different perspectives. Some findings overlap.

## Standards

### Documented requirements

1. **A lodge could hide a winter entrance from area search.**
   The [area search rule](2026-11-21-ski-status-map-area-search.md) includes both the visitor base and the terrain center.
   The original change replaced the base with the lodge when it selected the marker.
   A small view around each of the 412 bases missed 48 entrances and 203 lower lift stations.
   Each test view extended 0.0005 degrees from the base in each direction.
   The [search filter](../../src/features/ski-status/browse.ts) now checks all three points and counts each resort once.
2. **Nine confirmed locations had no source in the visitor panel.**
   The [map guide](../../projects/ski-status/readme.md#find-the-lodge-and-the-entrance) directs visitors to the building name, source and date.
   The panel depended on seasonal access data for markers that kept their original coordinates.
   [Visitor information](../../src/features/ski-status/SkiVisitorInformation.tsx) now shows the facility record independently.

### Engineering judgments

3. **The terrain test depended on another package's installation choices.**
   It imported `featureFilter` from a dependency of MapLibre.
   The [package manifest](../../package.json) now declares the test dependency directly. The locked version stays the same.
4. **A test assumed that the first facility was the main lodge.**
   June Mountain and Alta list their main lodges second. Niseko United lists coordinates for a secondary base.
   The [catalog tests](../../src/test/skiStatusAccess.test.ts) match facility names or mapped features and check selected coordinates independently.
5. **Repeated link logic hid dates and duplicated links.**
   Of the 477 original marker records, 303 had an older seasonal date in the panel. The other 174 had no seasonal date.
   Shared locations now use one map link. Separate entrances and secondary lodges keep their links.
   Each facility can override the file's original review date without changing any other record.
6. **Two validation paths enforced the same license and area rules.**
   The [catalog reader](../../src/features/ski-status/catalog.ts) now checks both sets of points with one function.
   It rejects unknown area IDs and incompatible licenses. A missing ID cannot resolve to an inherited object property.

The [validation tests](../../src/test/skiStatus.test.ts) also cover invalid coordinates, dates, facility types and attribution links.
Source URLs require HTTPS and exclude credentials. The [attribution control](../../src/features/ski-status/mapAttribution.ts) escapes text before it creates HTML.

## Spec

1. **A search at the entrance could give zero results.**
   June Meadows Chalet is about 1.04 km from June Mountain's J1 ticket office.
   A search around J1 now finds the resort even when the lodge and terrain center are outside the view.
   The [browser test](../../tests/e2e/ski-status.spec.ts) repeats the check after a reload.
2. **A terrain update could move a confirmed marker.**
   The original lodge file omitted 113 confirmed facilities because their positions matched existing points.
   The review checked 110 building outlines and three named points against the saved source data.
   Each facility now has its own record, including [Joe Minder Lodge](https://www.openstreetmap.org/way/815765733) at Gore Mountain Nordic Center.
3. **Visitors could mistake the season check for a marker check.**
   The panel now shows the marker date when it differs from the season date or when the season record is absent.
   The [panel tests](../../src/test/skiStatusVisitor.test.tsx) also check approximate locations, common entrances and separate lodges.
4. **One confirmed marker was outside the building.**
   At Spirit Mountain, the winter entrance was about 11 m from the center of [Skyline Chalet](https://www.openstreetmap.org/way/146915066).
   The marker moved inside the chalet. The [winter entrance](../../projects/ski-status/data/resort-bases.json) stayed in place.

### Trail shading

The source contains both trail lines and polygons. A fill could join the ends of an open line and shade the land between them.
The [terrain layer](../../src/features/ski-status/resortTerrain.ts) in the submitted change correctly restricts the fill to polygons.
The [filter test](../../src/test/skiResortTerrainMap.test.ts) checks installation, group changes and a reload.
At the reported Sunlight view, all 15 shaded features were polygons. The trail lines remained visible.
The marker was at the [main lodge](https://www.openstreetmap.org/way/930759680), at longitude −107.33883 and latitude 39.39985.

### Marker coverage

The follow-up covered all 134 open resorts. It identified 124 new positions and confirmed two existing positions.
After the Spirit Mountain correction, 478 markers moved from their original points and 112 confirmed facilities kept their positions.

| Marker location | Resorts |
| --- | ---: |
| Day lodge or trail center | 396 |
| Public skier services | 194 |
| Winter entrance | 3 |
| Lower lift station | 1 |
| Terrain center | 4 |
| **Total** | **598** |

Of the 590 facility markers, 122 have an approximate location.
The [eight open locations](../../projects/ski-status/research/data-quality-log.md#open-locations) retain earlier points until better evidence is available.
The [driving tests](../../src/test/skiStatusDrivingDetails.test.tsx) check that road reports and nearby cameras use access coordinates.

## Verification

Both coverage runs used the same seven revised application modules, 20 test files and V8 coverage.
The baseline used the tests present at the start of the review. The second run added 21 tests.
Node.js was 24.23.0 and npm was 12.2.3.

| Measure | Original tests | Revised tests |
| --- | ---: | ---: |
| Tests passed | 357 | 378 |
| Statements | 705/740 (95.27%) | 717/740 (96.89%) |
| Branches | 925/1,063 (87.01%) | 954/1,063 (89.74%) |
| Functions | 165/174 (94.82%) | 168/174 (96.55%) |
| Lines | 571/587 (97.27%) | 579/587 (98.63%) |

Run the revised tests from the repository root.

```bash
npm run test:coverage -- src/test/ski \
  --coverage.include='src/features/ski-status/{catalog,browse,resortTerrain,mapAttribution,SkiAreaDetails,SkiVisitorInformation,SkiDrivingDetails}.ts*'
```

The [repository checks](../../projects/ski-status/readme.md#local-checks) passed 4,510 Vitest tests and 41 Python tests.
The wider ski-status check covered 49 test files and 882 tests. It measured 83.83% line coverage and 81.23% branch coverage.
Type checking, lint and the local Vite build passed.
The ski browser checks passed 104 Chromium tests and 25 selected WebKit tests with the full terrain archive.
The final browser run used existing flight data after an unrelated download timed out.

The screenshot used port 4397. Its map module lacked both the lodge file and the polygon filter.
The reviewed build on port 4399 included both changes.
The built preview matched all 598 expected marker coordinates at Eagle Point, Sunlight, Maplelag, Wintergreen and Sundance.
This comparison checks the rendered data against the catalog. It cannot establish the exact position of an approximate building.
The live report server rejected the local network origin. The preview could display the map but could not refresh live conditions.

**Standards** had six findings, led by the omitted bases. **Spec** had four findings, led by the failed entrance search.
