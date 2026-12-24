# A clearer mountain view for ski-status

December 17, 2026 · Design research and local map experiments

This study compares the original ski map with several design options.
For current controls and status rules, see [Mountain view](../../projects/ski-status/readme.md#mountain-view).

**Show the whole ski area when the skier selects “Show runs and lifts”.**
First, fit the starting point and the high ground on the screen.
Draw dark valleys and pale ridges under the trails.
Label bases and upper stations. Use arrows to show which way the lifts climb.
Offer 3D for a closer look at one face.

![The same phone map at Heavenly. The current view shows parts of several trails. The concept fits the network and labels California Lodge, Village Gondola, Sky Express and Monument Peak.](2026-12-17-ski-status-terrain/phone-comparison.png)

Both panels use the same **390 × 341 CSS pixels** and mapped Heavenly trails. The left shows the original app on its neutral test background. The right is a MapLibre rendering with a hand-selected bearing and hand-placed labels. Controls are hidden in both to isolate the map. [Turning on the original relief layer](2026-12-17-ski-status-terrain/current-relief.webp) brings out some ridges but leaves the lodge and peak offscreen.

**Fix framing first.** At zoom 13, the phone cropped the network at **317 of 530** downhill or mixed areas.
The sample included 81 areas with both a visitor marker and a peak on the trail map.
Only **14** showed both points inside the map. These counts ignore label collisions.

[Full mountain](#how-the-mountain-should-read) · [Trail detail](#what-a-run-feels-like) · [Build order](#what-to-build-first) · [Measurements and reproduction](#how-to-repeat-the-checks)

## What the original view missed

The [resort marker](../../src/features/ski-status/catalog.ts) uses the lodge, the base or the area point, in that order.
The original [Show runs and lifts control](../../src/features/ski-status/SkiStatusMap.tsx) centered the map on the area point.
It kept the current angle. It used zoom 13 or the existing zoom if that was higher.
At Heavenly, California Lodge fell 149 px beyond the left edge. Monument Peak fell 49 px below the bottom edge.

The [shortcut](../../src/pages/SkiStatus.tsx) enabled the ski lines. [Terrain relief](../../src/pages/SkiStatus.tsx) was off by default.
[Stations](../../src/features/ski-status/resortTerrain.ts) appeared as identical gold dots at 24% opacity at zoom 13.
The [peak layer](../../src/features/ski-status/skiPeakLayers.ts) included peaks within 10 km of any catalog area.
A skier had to tap or point at a peak to see its elevation. No symbol indicated the uphill direction.

| Browser size | Measured map | Part of network outside | Visitor marker outside | Marker and ≥1 peak inside, of 81 | Full fit below zoom 11 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1440 × 900 | 1022 × 790 | 136 | 32 | 56 | 16 |
| 1280 × 800 | 909 × 690 | 161 | 39 | 50 | 24 |
| 390 × 844 | 390 × 341 | 317 | 141 | 14 | 70 |
| 320 × 780 | 320 × 308 | 352 | 164 | 11 | 88 |

The first three result columns assume the usual north-up, unpitched arrival at zoom 13. The final column models fitting the network and marker with 32 px on all sides. Each row uses the same 530 areas. [Method and inputs](#how-to-repeat-the-checks)

**A different fixed zoom still fails at both ends.** Zoom 12 would crop 173 networks on the 390 px phone. On the 1022 px desktop map, zoom 13 leaves 236 networks occupying under 40% of the frame in both dimensions. Whaleback's entire network spans about 121 × 139 px at zoom 13. Whistler Blackcomb's spans 1,528 × 1,491 px. They need different cameras.

## How the mountain should read

![Heavenly facing south-southeast. Four named bases lead to an upper ridge. The top of Sky Express is distinct from Monument Peak.](2026-12-17-ski-status-terrain/heavenly.webp)

Compare the [north-up plan](2026-12-17-ski-status-terrain/north-up.webp), [40° tilt](2026-12-17-ski-status-terrain/tilted.webp) and [expanded phone](2026-12-17-ski-status-terrain/expanded-phone.webp). The concepts share the same mountain and trail data. They are static studies. Label placement, controls and gestures still need testing together.

### Start with the places a skier needs

At Heavenly, the line across the middle is a long ride from the village. The two arms of the trail network lead toward California Lodge and the Nevada bases. That pattern is easier to pick out when the main ridge is above the entrances. [Heavenly identifies four bases](https://www.skiheavenly.com/explore-the-resort/about-the-resort/choose-a-base-area) and describes [the services at each](https://www.skiheavenly.com/explore-the-resort/about-the-resort/getting-here-and-parking.aspx).

| Landmark | Display rule | Heavenly example |
| --- | --- | --- |
| Arrival | Use a building symbol and a name. Use “Base” only for a known ski base. Keep approximate locations qualified. | [California Lodge](../../projects/ski-status/data/resort-lodges.json). The [resort-wide 6,657 ft figure](../../projects/ski-status/data/areas.json) stays in details. |
| Lower lift station | Mark where a particular lift starts. Keep other entrances visible. | [Heavenly Gondola, 6,285 ft](https://epqs.nationalmap.gov/v1/json?x=-119.942679&y=38.956815&units=Feet&wkid=4326&includeDate=true) at the village. |
| Upper lift station | Give the lift its name and a gold ring. Reserve “Highest lift” for a reviewed match. | [Sky Express, 9,962 ft](https://epqs.nationalmap.gov/v1/json?x=-119.902416&y=38.917384&units=Feet&wkid=4326&includeDate=true). Both terminal heights are rounded USGS ground estimates checked at the recorded coordinates. |
| Summit | Give a geographically verified peak a triangle and its own height. Keep unrelated summits quiet. | [Monument Peak, 10,067 ft](../../projects/ski-status/data/resort-peaks.json), 105 ft above the Sky Express terminal. [Operator map](https://www.skiheavenly.com/the-mountain/about-the-mountain/trail-map.aspx) |

These distinctions matter across the catalog. Among the 598 [area records](../../projects/ski-status/data/areas.json), summit and highest lift elevations differ in **99 of 183** comparable pairs. Base and lowest lift elevations differ in **95 of 144**. Summit minus base differs from published vertical in **240 of 528** complete triples. Scope and rounding can differ. Preserve the published values and label their scope.

[Breckenridge](https://www.breckenridge.com/the-mountain/about-the-mountain/mountain-info.aspx) lists a 12,998 ft peak and the Imperial SuperChair at 12,840 ft. At [Snowshoe](https://blog.snowshoemtn.com/discover-snowshoe/your-first-time-at-snowshoe-the-complete-guide/) visitors arrive at the top. Its [village entrance](../../projects/ski-status/data/resort-bases.json) belongs on the ridge. For a Nordic center, frame the trailhead and loops. For an indoor slope, omit outdoor relief.

### Choose the view by how the lifts climb

Of 61 mapped downhill or mixed areas with a single linked peak, **38 have that peak south of the visitor marker**. On a north-up map it appears lower on the screen. A named peak may also be off the ski network. The useful orientation comes from the skiable face.

1. On an explicit terrain request, fit the selected area's main lift and trail network plus its relevant arrivals. Compute the extent at import time from complete geometry. A visible tile query can only describe the part already loaded. Only 416 of 530 areas have a footprint in the zoom 13 scan.
2. For a clear front face, test a bearing that puts the major uphill lifts toward the top. Begin with reviewed bearings, such as **160° at Heavenly**. For each bearing, count the long lifts that rise on screen. Measure the space between the base and the upper terminal. Check the space for labels. Reject candidates that clip key points. Give short carpets and traverses little influence.
3. Keep north up where lifts disagree, as on opposite faces, or a visitor starts on the ridge. Offer named sectors for disconnected areas. [Lake Louise](https://www.skilouise.com/explore-winter/winter-ski-ride/lift-runs-parks-status/) offers separate front and back views alongside its 3D map. At Whistler Blackcomb, test **Whole area**, **Whistler** and **Blackcomb**.
4. Keep **North up**, **Refit mountain** and **Previous view** within reach. Only reorient on request. Ordinary pan and zoom should retain the user's heading. A compass is essential here. The [original controls](../../src/features/ski-status/SkiStatusMap.tsx) disabled drag rotation and [hid the compass](../../src/features/ski-status/SkiStatusMap.tsx).

### Show height, shape and direction separately

| Question | What to draw | What the evidence supports |
| --- | --- | --- |
| Which way is uphill? | Put one clear uphill chevron on a long lift, a second on a long gondola. Place arrows away from crossings. Suppress them on flat, ambiguous and transfer links. | In [Janssen's SkiWelt study](https://cartographymaster.eu/wp-content/theses/2020_Janssen_Thesis.pdf#page=64), 40 of 212 comments about difficulty concerned unclear direction, 27 on the shaded plan and 13 on the panorama. [85 people participated](https://cartographymaster.eu/wp-content/theses/2020_Janssen_Thesis.pdf#page=48) and could comment more than once. The arrow design remains a proposal. [Mountainmapper](https://mountainmapper.app/en/) uses arrows on pistes. Give ours one meaning in the key. |
| Where is the high ground? | Use a continuous, muted blue-gray ramp with lighter high terrain. Keep the shades local to the selected resort and fixed as the user pans. Add spot heights in the chosen units. | [Ordnance Survey](https://docs.os.uk/more-than-maps/geographic-data-visualisation/guide-to-cartography/relief-representation) distinguishes the shape visible in shadows from the altitude communicated by elevation tint and spot heights. A sunny valley wall can be brighter than a summit in shade. |
| Where are the bowls and ridges? | Add directional relief over the tint. Soften shadows until black trails and junctions remain clear. Retain lakes, forest edges and main access roads where present. | [Landform perception research](https://isprs-archives.copernicus.org/articles/XLII-4/101/2018/) supports lighting from near the top of the image to reduce inverted relief. [MapLibre's default](https://maplibre.org/maplibre-style-spec/layers/#hillshade-illumination-direction) of 335° relative to the viewport is a good starting point. |
| Which trails connect? | Keep runs crisp, with light outlines on dark runs and dark outlines on bright runs. De-emphasize adjacent areas, minor roads and the dashed extent. Give lift names priority over run names at overview scale. | A small [eye-tracking study by Balzarini and Murat](https://isprs-archives.copernicus.org/articles/XLI-B2/361/2016/isprs-archives-XLI-B2-361-2016.pdf#page=5) found strong attention on trail lines and junctions. Preserve [local grading conventions](../../src/features/ski-status/resortTerrainData.ts), difficulty symbols and text on selection. |
| Where does the grade change? | Show a profile for the selected trail. Offer sparse, numbered contours on closer inspection. Keep slope angle and aspect in separate optional views with their own keys. | [Contour spacing conveys steepness](https://docs.os.uk/more-than-maps/geographic-data-visualisation/guide-to-cartography/relief-representation). [OpenSnow](https://support.opensnow.com/feature-guides/slope-angle-aspect) separates angle and aspect. Its slope colors already mean something different on a trail map. |

Keep one short, sourced description in the details if it helps someone recognize the place. At Heavenly, try “The village gondola climbs to the middle of the trail network. Ridge Run follows the high terrain, with steep skiing in Mott and Killebrew canyons.” [Operator terrain description](https://www.skiheavenly.com/the-mountain/about-the-mountain/trail-map.aspx) · [Base records](../../projects/ski-status/research/resort-access-2026-27.json)

### Where 3D earns its place

A painted trail map can show several sides at once. [James Niehues explains how he changes perspective](https://jamesniehues.com/pages/about). [Degener and Klein's Sölden example](https://cg.cs.uni-bonn.de/backend/v1/files/publications/paper_variational.pdf-aa7de89dc783c2076b8e0494598108ec.pdf#page=2) shows an entire glacier sector disappearing behind a ridge in ordinary perspective. Rotating a geographic map keeps distances and positions intact. Tilting it can hide a return trail.

Start with the overhead relief view. Let **3D** tilt toward a chosen face at roughly 35–45° with true vertical scale and an obvious return to **2D**. Check projected endpoints after elevation loads. Never move a route to make it visible. Keep the [official trail map](../../src/features/ski-status/SkiVisitorInformation.tsx) one action away. Test imagery separately for identifying clearings or buildings. Seasonal imagery can obscure narrow lines or imply snow conditions that the map has no way to confirm.

## What a run feels like

![A highlighted line on Big Dipper with an elevation profile. The first marked 200 m section drops about 60 m and the second drops about 14 m.](2026-12-17-ski-status-terrain/big-dipper.png)

**One intermediate run contains very different pitches.** On this mapped Big Dipper line the overall descent averages roughly 10°. Two 200 m sections average about 17° and 4°. The point of the graphic is to show *where* the change happens. It is easy to miss in a list of mountain statistics.

On tap, keep the selected run bright and soften the rest. Link a movable profile cursor to the corresponding point on the trail, with tap and keyboard alternatives to dragging. Include mapped length, drop and a text description of the steep and gentle sections. [Slopes](https://news.getslopes.com/slopes-app-3d-release/) supports individual run profiles. Several participants in the small [SkiVis evaluation](https://scibib.dbvis.de/uploadedFiles/SkiVis_2023_VIS__preprint.pdf#page=7) valued seeing even short uphill sections within a run.

For the illustration, I traced Big Dipper in Heavenly's zoom 13 tiles.
I sampled the [Mapterhorn elevation grid](https://mapterhorn.com/data-access/) every 10 horizontal meters with bilinear interpolation.
I divided the drop by the horizontal distance along the line. The arctangent of that ratio gave the slope angle.
The line spans 1,986 m horizontally with 356 m net drop. Sections A and B start 200 m and 1,600 m along that line. The grid spacing at this latitude and zoom 12 is about 15 m. Extra samples smooth the curve without adding terrain detail.

These are illustrative ground estimates. They describe one mapped line, can miss short rolls, and say nothing about current snow, grooming, openings or safety. Keep the operator's grade. Avoid claiming an instantaneous maximum or treating the steepest surrounding hillside as the run's pitch. Use the original unsplit route for production. [OpenSkiData](https://www.openskidata.org/#whats-in-the-data) explains why a signed trail may have several features.

## What to build first

### 1. Frame the mountain and name the bases and upper lifts

The camera, labels and lift arrows can work even if every elevation tile fails.

- Extend the [terrain build](../../projects/ski-status/scripts/build-resort-terrain.py) with a small, versioned per-area index. Store the main network bounds, optional sectors, reviewed bearing and priority points with their role, source, precision and date. Include boarding stations, nearby arrivals and the actual named summits used by that area. Flag detached features for review. Avoid stretching the view to an unrelated peak or a distant Nordic loop. Keep shared groups visible once.
- Use [MapLibre’s cameraForBounds](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/#cameraforbounds) after the details panel docks. Pass bearing, maximum zoom and asymmetric padding for actual controls. Check the projected label rectangles too. On a short phone screen, put **Previous view**, **North up** and **Layers** in a compact toolbar outside the drawing. Let the skier collapse details to the resort header. At 341 px, 70 areas needed a zoom below 11. At 490 px, that count fell to 50.
- **Handle wide resorts before enabling automatic fit.** The [archive](../../projects/ski-status/data/resort-terrain.json) starts runs and lifts at zoom 11 and stations at 13. At zoom 11 the [line fade](../../src/features/ski-status/resortTerrain.ts) starts at 18%. Keep the selected mountain's main lines legible from first appearance. Below zoom 11, show the main lifts and sector labels. Another option is to open a named sector with a **Whole area** control. Changing a style threshold alone cannot reveal data absent from the tiles.
- **Distinguish arrival from elevation.** Of 530 areas, 529 have a lodge or base point. Both base and summit elevations exist for 525 areas. The catalog links 81 areas to named peaks. Of these, 63 have peak heights. For an unlocated summit, show its statistic in the panel. For an inferred lower station, use “Mapped lift base.” For an approximate lodge, keep the approximation visible. The [point selection](../../src/features/ski-status/catalog.ts), [base records](../../projects/ski-status/data/resort-bases.json) and [peak rules](../../projects/ski-status/readme.md#mountain-peaks) already separate these roles.
- **Recover lift direction before tiling.** The [base finder](../../projects/ski-status/scripts/build-resort-terrain.py) already reads endpoint heights and bottom stations. The [tile writer](../../projects/ski-status/scripts/build-resort-terrain.py) flattens geometry and omits station position. Preserve upper, lower and intermediate roles plus access and boarding evidence where available. Confirm direction against the original line and elevation difference. Omit uncertain arrows. Do not infer direction from a clipped line's vertex order.
- **Start with 39 review candidates.** The [catalog’s highest-terminal source notes](../../projects/ski-status/data/areas.json) include 34 USGS and five Japanese GSI point queries with coordinates. All 39 were within 10 m of a lift line fragment endpoint in their area's zoom 13 tiles. Of those, 32 have no linked named peak. Check each against the full line and lift identity before promotion. Clipping can create false endpoints. Store reviewed points explicitly. Avoid parsing URLs in the app.

### 2. Give ski terrain its own relief style

Use the [existing digital elevation model (DEM)](../../src/features/ski-status/skiMapOverlays.ts) to drive [color relief](https://maplibre.org/maplibre-style-spec/layers/#color-relief-color) and [hillshade](https://maplibre.org/maplibre-style-spec/layers/#hillshade-method). Both rendered locally in the project's [MapLibre GL JS 6.20.0](../../package-lock.json). No new terrain provider is needed for this treatment.

| Draw order, bottom to top | Starting treatment |
| --- | --- |
| Elevation tint | Anchor the ramp to a stable, checked terrain range for the area. Heavenly used deep slate at 1,870 m, blue-gray at 2,550 m and ice at 3,010 m. Limit contrast on small hills. Mute adjacent areas. |
| Shading and context | Compare the default 335° light with the illustrated three directions of 335°, 290° and 25°. The example uses multidirectional hillshade at 0.42 strength, translucent navy shadows and soft highlights. Keep water and access roads above the tint. Hide coarse snow-depth shading in this view unless deliberately requested. |
| Ski network | Give the selected area's groups full contrast. Fade neighboring groups. The [original filter](../../src/features/ski-status/SkiStatusMap.tsx) combines both, so isolate shared group IDs before styling. Keep local run colors and opposing outlines. Try 2.4 px runs, 4.4 px outer strokes and 2.25 px gold dashed lifts on desktop. Reduce clutter before thinning lines further on phones. |
| Labels | Replace the selected logo with an arrival label. Reserve space for verified landmarks first, then lift names, then trail names. Try [variable placement](https://maplibre.org/maplibre-gl-js/docs/examples/variable-label-placement/) and short leaders. Drop lesser labels before covering junctions. Pair color with role text and shape. |

Use the explicit terrain action to enter this style. Keep ordinary browsing unchanged. Keep relief off if the user disabled it. Show the network and landmark labels immediately. Start shading when the tiles arrive. Retain the plain map on failure. [Current overlay loading](../../src/features/ski-status/skiMapOverlays.ts) · [Layer switches](../../src/features/ski-status/SkiLayerPanel.tsx)

For a contour test, begin with a few labeled lines at close zoom. Hide lines that are too close together. The [MapLibre example](https://maplibre.org/maplibre-gl-js/docs/examples/add-contour-lines/) and [maplibre-contour implementation](https://github.com/onthegomap/maplibre-contour#how-it-works) show on-device generation and the extra neighbor tiles it needs. Review worker, memory and network cost first.

### 3. Add trail profiles and optional 3D

Retain a link from a drawn segment to its full profile in the [source data](https://www.openskidata.org/#downloads). Verify the snapshot schema before assuming that every GeoJSON profile field exists in the GeoPackage. Keep large profiles out of repeated vector tiles. Load a profile on selection. Use source identifiers to match profiles across builds. [OpenSkiData ID and format notes](https://www.openskidata.org/#whats-in-the-data)

For 3D use a displacement source in addition to the shading source, as in [MapLibre's terrain example](https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/). The table counts local terrain files requested in one render per view. Byte counts sum each distinct compressed elevation tile once. They exclude the basemap, ski archive and application.

| Heavenly study | Zoom and pitch | Distinct elevation tiles | Compressed size |
| --- | --- | ---: | ---: |
| Phone, 390 × 341 | 11.36, 0° | 4 | 270 KiB |
| Desktop, 1022 × 790 | 12.58, 0° | 7 | 551 KiB |
| Desktop, 1022 × 790 | 12.70, 40° | 15 | 1,428 KiB |

The counts reflect the settings in this experiment. The two desktop cameras differ slightly in zoom. The tilted study used true scale and a separate 256 px surface source. The tint and hillshade source used 512 px. Both used the same [512 px Terrarium tiles](https://mapterhorn.com/data-access/) up to zoom 12. Measure actual transfer, frame time and memory on devices before choosing defaults.

### Check that it works

1. **Compare three versions with skiers.** Compare the original view with two fitted views. Add labels and relief to both fitted views. Point one north and the other uphill. Vary the order of unfamiliar resorts. After five seconds, ask participants to point to a starting base and the highest lift. Ask them to show the uphill direction on a selected lift. Ask where a run steepens and which sector is hidden by a tilt. Record first-point accuracy, time and wrong-base selections separately from visual preference. A proposed target is 9 in 10 correct on the first two tasks without a tap. No skier test has been run.
2. **Test difficult shapes.** Test a small hill at Whaleback and a remote gondola at Banff Sunshine. Compare multiple bases at Heavenly with the back bowls at Lake Louise. Check the link between mountains at Whistler Blackcomb. Test the summit entrance at Snowshoe and a trailhead at a Nordic center. Check missing heights, disabled peaks, slow or failed elevation and shared terrain.
3. **Protect navigation.** Keep the [existing camera](../../src/maps/mapCamera.ts) and the new focus mode distinct in shared links. Restore the previous center, zoom, pitch, bearing and layer choices on exit. Preserve browser history, filters and the applied search boundary. Use an instant transition for reduced motion. Change [fixed zoom assertions](../../tests/e2e/ski-status.spec.ts) to test visible landmarks, usable labels and return behavior. Retain the [independent archive check](../../scripts/release-ski-terrain.ts).
4. **Test touch and keyboard controls.** Show landmark names and heights in the details panel. Provide a keyboard control to highlight a lift or run. Check text over the lightest and darkest ridges. Target 4.5:1 for normal text and 3:1 for essential graphical cues. Check grayscale and color vision simulations. [W3C color guidance](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) · [Text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Graphical contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## How to repeat the checks

The December 17 working tree at `f48cece` included local lodge and marker edits. Counts use the files on disk, including 590 records in `resort-lodges.json` (SHA-256 prefix `13599bf465a5`). The [terrain manifest](../../projects/ski-status/data/resort-terrain.json) identifies the December 13 archive by digest. Its 574 mapped areas include 502 downhill and 28 mixed areas under the [catalog definition](../../src/features/ski-status/catalog.ts).

I opened Heavenly locally in Chromium, activated **Show runs and lifts** and measured the canvas with details open. The original app used the [browser test background](../../tests/e2e/ski-status.spec.ts) with real ski tiles. The studies used an isolated MapLibre canvas, the same terrain archive, cached elevation tiles and custom labels. They omit CARTO roads, place names and live feeds. The full control layout, automatic placement, performance on physical phones and competing basemap labels remain untested.

I scanned all 2,291 zoom 13 tiles and joined each run and lift to its areas through the manifest's groups. A network counts as cropped when any vertex falls outside the centered, north-up map rectangle, even a small fragment. This includes associated Nordic trails at mixed areas. A visitor marker uses the same lodge, base or area fallback as the app. A visible peak means its coordinate falls inside the frame. Controls and symbol collisions can hide additional features. The fit estimate uses the union of network and marker bounds with a 32 px margin. The displayed concepts use hand-tuned framing.

<details>
<summary>Reproduce the framing counts with Node from the repository root</summary>

Set `SKI_ASSETS_ROOT` to the [local assets directory](../../projects/ski-status/readme.md#local-assets). Run the following with `node --input-type=module` on standard input using the project's locked packages. Each row starts with map width, height and sample size. The next four values count cropped networks, offscreen markers, visible marker and peak pairs, and eligible areas. The last value counts fits below zoom 11. Zoom 11 covers four times the span of zoom 13.

```js
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { PMTiles, FileSource, tileIdToZxy } from 'pmtiles'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

const read = name => JSON.parse(readFileSync('projects/ski-status/data/' + name + '.json', 'utf8'))
const { groupsByArea, archiveSha256 } = read('resort-terrain')
const data = readFileSync(process.env.SKI_ASSETS_ROOT + '/runtime/terrain/' + archiveSha256 + '/resort-terrain.pmtiles')
if (createHash('sha256').update(data).digest('hex') !== archiveSha256) throw Error('Archive mismatch')
const pm = new PMTiles(new FileSource(new File([data], 'resort-terrain.pmtiles')))
const h = await pm.getHeader()
const byGroup = new Map()
async function scan(offset, length) {
  for (const e of await pm.cache.getDirectory(pm.source, offset, length, h)) {
    if (!e.runLength) await scan(h.leafDirectoryOffset + e.offset, e.length)
    for (let i = 0; i < e.runLength; i++) {
      const [z, x, y] = tileIdToZxy(e.tileId + i)
      if (z !== 13) continue
      const { data } = await pm.getZxy(z, x, y)
      const { runs, lifts } = new VectorTile(new PbfReader(new Uint8Array(data))).layers
      for (const layer of [runs, lifts].filter(Boolean)) {
        for (let j = 0; j < layer.length; j++) {
          const f = layer.feature(j), k = f.properties.group
          if (!byGroup.has(k)) byGroup.set(k, [])
          const [a, b, c, d] = f.bbox().map(v => v * 512 / f.extent)
          byGroup.get(k).push([x*512+a, y*512+b], [x*512+c, y*512+d])
        }
      }
    }
  }
}
await scan(h.rootDirectoryOffset, h.rootDirectoryLength)
const project = ([lon, lat]) => [
  2**22 * (lon+180)/360, 2**21 * (1 - Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)
]
const { lodges } = read('resort-lodges'), { bases } = read('resort-bases')
const locations = new Map(read('locations').locations.map(p => [p.id, p]))
const peaks = read('resort-peaks')
const rows = read('areas').filter(a => groupsByArea[a.id] && ['downhill', 'both'].includes(a.skiing ?? 'downhill'))
for (const [w,h] of [[1022,790], [909,690], [390,341], [320,308]]) {
  let cropped = 0, markerOff = 0, both = 0, eligible = 0, below11 = 0
  for (const { id } of rows) {
    const center = locations.get(id), [cx,cy] = project(center.coordinates)
    const marker = project((lodges[id] ?? bases[id] ?? center).coordinates)
    const points = groupsByArea[id].flatMap(k => byGroup.get(k) ?? [])
    const outside = ([x,y]) => Math.abs(x-cx) > w/2 || Math.abs(y-cy) > h/2
    if (points.some(outside)) cropped++
    if (outside(marker)) markerOff++
    const linked = peaks.filter(p => p.trailMaps.some(t => t.areaId === id))
    if (linked.length && (lodges[id] || bases[id])) {
      eligible++
      if (!outside(marker) && linked.some(p => !outside(project(p.coordinates)))) both++
    }
    points.push(marker)
    const span = i => Math.max(...points.map(p => p[i])) - Math.min(...points.map(p => p[i]))
    if (span(0) > 4*(w-64) || span(1) > 4*(h-64)) below11++
  }
  console.log(w, h, rows.length, cropped, markerOff, both, eligible, below11)
}
```

</details>

### Figure credits

Ski geometry and locations from [OpenSkiData](https://www.openskidata.org/#license) / [OpenSkiMap.org](https://openskimap.org/), [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) ([ODbL](https://opendatacommons.org/licenses/odbl/1-0/)), [Skimap.org](https://skimap.org/), [Who's On First](https://whosonfirst.org/) and [© Mapterhorn](https://mapterhorn.com/attribution/). Relief from Mapterhorn. Landmark details from [Heavenly](https://www.skiheavenly.com/the-mountain/about-the-mountain/mountain-info.aspx), [USGS](https://epqs.nationalmap.gov/) and the linked catalog records. Rendered with [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/).
