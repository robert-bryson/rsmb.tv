# Aerial photography and winter satellite imagery for ski-status

December 18, 2026 · [Mountain view](../../projects/ski-status/readme.md#mountain-view) · [Earlier terrain study](2026-12-17-ski-status-terrain.md)

**Terrain is the default.** Open **Layers → Resort imagery** in mountain view to change the background.
The contiguous U.S. option pairs a [cached USGS overview](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer)
with [USDA NAIP detail](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer) from zoom level 14.
[Mapterhorn](https://mapterhorn.com/data-access/) supplies a global mosaic. Both options work without an API key.

[Esri World Imagery](https://developers.arcgis.com/maplibre-gl-js/maps/raster-tile-basemaps/display-multiple-basemap-layers/) is available with a configured key.
It combines aerial photos and satellite images. None of the 24 [sampled points](#what-a-global-basemap-actually-shows) had a local winter capture.

For winter snow, choose [Sentinel-2](https://documentation.dataspace.copernicus.eu/Data/SentinelMissions/Sentinel2.html). The map opens the newest qualifying capture.
Use **Capture date** to compare earlier conditions. A low cloud percentage can still mean a cloudy resort.
For winter detail at a specific lift or building, [license a selected photograph](#how-to-get-a-dated-winter-photograph).

![Three overhead maps of Heavenly with seven lift lines. The two snowy maps show ski runs through the trees. Only the aerial close-up resolves individual buildings at California Lodge.](2026-12-18-ski-status-resort-imagery/heavenly.webp)

Each column covers the same ground. At California Lodge, the USGS catalog lists [60 cm aerial photography from August 13, 2022](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/query?where=Category%3D1&geometry=-119.940345%2C38.934883&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=Name%2Cacquisition_date%2CYear%2CState%2Cresolution_value&returnGeometry=false&f=pjson).
That date applies to the lodge. The [USGS mosaic](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/) combines multiple photographs.
The [February 4](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_11SKD_20260204_0_L2A) and [December 14](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_11SKD_20261214_0_L2A) satellite views show different snow patterns just ten months apart.
Both have only 72 source pixels across the 720 m detail view.

## What fits the resort view

I ran the [camera calculation](../../src/features/ski-status/mountainView.ts) for the 530 downhill or mixed areas with a [mapped network](../../projects/ski-status/data/resort-mountains.json).
The full [catalog](../../projects/ski-status/data/areas.json) has 598 entries.
The values below measure ground distance per screen pixel at the center of a fitted 2D map.

| Map size in CSS pixels | Median | Heavenly | Whistler Blackcomb | Whaleback | At least 10 m per pixel |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phone, 390 × 341 | 10.75 m | 25.49 m | 38.11 m | 4.62 m | 283/530 |
| Desktop, 1022 × 790 | 4.04 m | 9.59 m | 14.34 m | 1.74 m | 80/530 |

At the [maximum zoom of 16](../../src/features/ski-status/skiMapArea.ts), Heavenly needs about **0.93 m per CSS pixel**.
A 10 m satellite pixel then spans almost 11 screen pixels. Aim for 1 m or finer at close range.
The difference between 30 cm and 50 cm matters less at this zoom than the date, shadows and alignment.

### The same slope in 3D

| Growing-season aerial photography | Winter satellite imagery |
| --- | --- |
| [![Heavenly's lift lines and runs cross a green and brown hillside, with bare clearings beside the trees.](2026-12-18-ski-status-resort-imagery/aerial-3d.webp)](2026-12-18-ski-status-resort-imagery/aerial-3d.webp) | [![The same runs and lifts cross a snowy hillside. Trees and buildings have less detail.](2026-12-18-ski-status-resort-imagery/winter-3d.webp)](2026-12-18-ski-status-resort-imagery/winter-3d.webp) |

These local MapLibre renders use the project's [run and lift styles](../../src/features/ski-status/resortTerrain.ts), [terrain archive](../../projects/ski-status/data/resort-terrain.json) and [Mapterhorn elevations](https://mapterhorn.com/attribution/).
The aerial export samples 4 m per pixel. The winter scene samples 10 m.
Both views use zoom 14.05, bearing 160°, pitch 40° and true terrain height.
The dark outlines keep gold lifts visible on snow. The aerial view shows more detail along the tree line.
The experiment omits road labels, live reports, motion and app controls.

**Allow space beyond the ski area.** A 10.24 km square image covered the network but left empty corners in both fitted views.
Heavenly's rotated phone view needs about 12.3 × 11.6 km in a north-up rectangle.
A smaller winter photograph can cover part of the map. Use continuous imagery or shaded terrain outside its boundary.
Keep the date attached to the area it describes.

## What a global basemap actually shows

I queried [Esri's source metadata](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/11) at the [arrival marker](../../src/features/ski-status/catalog.ts) and the highest mapped lift's upper terminal.
These are source pixel sizes. The delivered tile and screen resolutions depend on zoom.
The 12 deliberately varied resorts give a spot check. They cannot establish coverage across the catalog.

| Resort | Arrival capture | Upper lift capture | Source pixel size, arrival / upper |
| --- | --- | --- | ---: |
| [Heavenly](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/11/query?f=json&geometry=-119.902416,38.917384&geometryType=esriGeometryPoint&inSR=4326&outFields=*&returnGeometry=false) | Sep 23, 2021 | Same | 31 cm |
| Mammoth Mountain | Oct 26, 2025 | Same | 50 cm |
| Breckenridge | Jul 27, 2025 | Same | 34 cm |
| Mt. Baker | Sep 30, 2024 | Same | 50 cm |
| Killington | Apr 23, 2024 | Same | 30 cm |
| Whaleback | Apr 14, 2025 | Same | 31 cm |
| [Whistler Blackcomb](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/11/query?f=json&geometry=-122.877235,50.090843&geometryType=esriGeometryPoint&inSR=4326&outFields=*&returnGeometry=false) | Jul 7, 2025 | Same | 34 cm |
| Lake Louise | Jul 8, 2024 | Same | 46 cm |
| 3 Zinnen Dolomites | Sep 30, 2024 | Sep 20, 2025 | 31 / 20 cm |
| [Niseko United](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/11/query?f=json&geometry=140.662403,42.870818&geometryType=esriGeometryPoint&inSR=4326&outFields=*&returnGeometry=false) | Oct 10, 2024 | Sep 15, 2023 | 31 / 50 cm |
| Perisher | Dec 23, 2025 | Same | 31 cm |
| Coronet Peak | Jan 4, 2025 | Same | 31 cm |

**0 of 24** fell in December–February in the north or June–August in the south.
This tests the season of capture. Spring photographs can still show snow.
Only the two Perisher points were less than a year old on the review date.
Two resorts changed dates between the arrival and upper lift.
[Esri also changes sources with zoom](https://support.esri.com/en-us/knowledge-base/faq-can-the-date-of-an-image-be-determined-from-the-wor-000012181).
Use “Dates vary” on a mosaic unless the dates of all visible sources are known.
[Wayback release dates](https://www.esri.com/arcgis-blog/products/arcgis-living-atlas/imagery/create-more-with-world-imagery-wayback) identify map editions. A January edition can contain summer photography.

## Options for a public map

These USD prices use each provider's published rates on the review date. The hosted map prices use monthly tile requests.
None of the general basemaps below offers a guaranteed snowy capture date for every resort.

| Source | Detail and timing | Cost and fit |
| --- | --- | --- |
| [Esri World Imagery](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) | 1 m or finer in many locations. The spot check found 20–50 cm source data. | [2 million tiles free, then $0.15 per 1,000](https://developers.arcgis.com/pricing/). Best first choice for global close-ups. Use the authenticated [MapLibre example](https://developers.arcgis.com/maplibre-gl-js/maps/raster-tile-basemaps/display-multiple-basemap-layers/). |
| [Mapbox Satellite](https://docs.mapbox.com/data/tilesets/reference/mapbox-satellite/) | 1–2 m globally, 30–60 cm regionally, finer in some places. Updates have no fixed schedule. | [Raster Tiles API](https://docs.mapbox.com/api/maps/raster-tiles/) works with other renderers. [750,000 free, then $0.25 per 1,000 through 2 million](https://www.mapbox.com/pricing). Include the [logo and credits](https://docs.mapbox.com/help/dive-deeper/attribution/). |
| [MapTiler Satellite](https://docs.maptiler.com/schema-raster/satellite/) | 5–50 cm in much of the US and Western Europe. Some areas use 2 m data. [Winter](https://www.maptiler.com/maps/winter/) is a styled ski map. | [Free for eligible noncommercial use, Flex from $30/month](https://www.maptiler.com/cloud/pricing/). Check request limits and logo requirements. |
| [Google 2D satellite tiles](https://developers.google.com/maps/documentation/tile/2d-tiles-overview) | Aerial and satellite imagery. The [session options](https://developers.google.com/maps/documentation/tile/session_tokens) do not include capture dates. | [100,000 free, then $0.60 per 1,000 through 1 million](https://developers.google.com/maps/billing-and-pricing/pricing). Extra work for sessions, [attribution and caching rules](https://developers.google.com/maps/documentation/tile/policies). |
| [Mapterhorn Imagery](https://mapterhorn.com/data-access/) | [10 m globally](https://mapterhorn.com/). [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) provides 10 cm in major Swiss valleys and 20–25 cm in the Alps. | Public 512 px tiles on an [existing host](../../customHttp.yml). [Source licenses apply](https://mapterhorn.com/faq/). The [global archive](https://download.mapterhorn.com/imagery/download_urls.json) ends at zoom 13. |
| [USDA National Agriculture Imagery Program (NAIP)](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) | Mainly 60 cm, growing season, contiguous US. That region contains 280 of the 530 mapped downhill or mixed entries. | [Public-domain downloads](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/). Good for self-hosted aerial detail. Budget for tiling, hosting and updates. |
| [Copernicus Sentinel-2](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S2L2A.html) | 10 m color, 20 m classification. Select dated scenes worldwide. | [Open data with attribution](https://ewds.climate.copernicus.eu/licences/ec-sentinel). Best open winter option. Processing and delivery still cost time and storage. |
| [PlanetScope](https://docs.planet.com/data/imagery/planetscope/) | 3 m, [near-daily collection](https://www.planet.com/pricing/?tab=monitoring). Clouds still matter. | [Metered streaming](https://docs.planet.com/platform/monitoring-credits/). Ask for a public display quote if 10 m looks too coarse. |

**Tile requests per visit.** In a local Chromium test, a simulated 256 px source requested 6 tiles on the phone and 33 on desktop.
Both started at Heavenly's fitted 2D camera. The closer 3D view above requested 40.
These are cold starts without camera animation, panning or later zooms. Actual use will vary.
For example, 10,000 visits at 100 requests each would use 1 million tiles.
At that volume, Esri would cost $0, Mapbox $62.50 and Google $540, assuming unused allowances and standard US pricing.
The test counted local requests. It did not use paid tiles or benchmark provider latency.

## How recent is a usable winter view?

[Sentinel-2](https://documentation.dataspace.copernicus.eu/Data/SentinelMissions/Sentinel2.html) has a nominal two-satellite revisit of five days at the equator and two to three days at middle latitudes.
Clouds, shadows and gaps can keep the last useful picture much older.
[OpenSnow](https://support.opensnow.com/feature-guides/recent-satellite-maps) combines multiple passes and displays date ranges. For a small resort, one clear scene keeps the date unambiguous.

I checked nine scenes from [Earth Search](https://registry.opendata.aws/sentinel-2-l2a-cogs/) against the [mapped outlines](../../projects/ski-status/data/resort-mountains.json).
The first column links to the original records. The local percentages use the [20 m scene classification](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S2L2A.html).

| Location and capture in 2026 | Cloud across source tile | Cloud, cirrus or cloud shadow inside outline | Snow or ice flag inside outline |
| --- | ---: | ---: | ---: |
| [Heavenly, Feb 4](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_11SKD_20260204_0_L2A) | 0.05% | 0% | 68.4% |
| [Heavenly, Dec 14](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_11SKD_20261214_0_L2A) | <0.01% | 0% | 50.0% |
| [Heavenly, Dec 16](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_10SGJ_20261216_0_L2A) | 3.75% | 0.4% | 51.2% |
| [Whistler Blackcomb, Jan 17](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_10UEA_20260117_0_L2A) | 0.18% | 0% | 27.4% |
| [Whistler Blackcomb, Dec 15](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_10UDA_20261215_0_L2A) | 22.30% | 12.4% | 21.0% |
| [Killington, Feb 15](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_18TXP_20260215_0_L2A) | 7.65% | 6.9% | 78.6% |
| [Killington, Dec 17](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_18TXP_20261217_0_L2A) | 2.18% | **50.4%** | 20.5% |
| [Niseko United, Feb 25](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2B_54TVN_20260225_0_L2A) | 41.66% | 86.0% | 13.8% |
| [Niseko United, Dec 7](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2C_54TVN_20261207_0_L2A) | 64.11% | 100% | 0% |

**Check the mountain itself.** A 5% whole-tile cloud filter would accept the December 17 Killington image.
Even excluding cloud shadows, the local cloud and cirrus flags covered 48.8% of its outline.
The January Whistler scene had no local cloud flags, but the classifier marked 59.6% as dark.
Trees, rock, shadows and classification errors affect the snow flags. These counts cannot establish snow depth, skiable acreage or open runs.
Only the two illustrated Heavenly scenes received a visual check.

For a pilot, review an image after each pass.

1. Prefer full coverage with less than 5% local cloud and cloud shadow.
2. Inspect the entrances, upper lifts and shaded terrain.
3. Skip obscured scenes even if they pass the percentage test.
4. Keep a separate winter favorite.
5. Show the capture date on each image.
6. Remove the “recent” label after seven days without a clear image.

These thresholds are proposals. The sample does not measure how often a resort would qualify.

## How to get a dated winter photograph

An **orthophoto** is a photograph corrected for terrain and aligned to a map.
**Ask the resort for an existing winter orthophoto first.**
[AVT](https://avt-as.eu/en/products/winterorthophoto/) makes February flights for ski operators when snow extends to the valley.
[RealityMaps](https://www.realitymaps.app/en/3d-winterkarte/) lists winter aerial surveys in the Dolomites and Engadine.
For North America, [Whympr](https://get.whympr.com/en/blog-articles/from-the-alps-to-the-rockies-the-hd-winter-satellite-map-is-now-available-for-30-destinations) shows winter satellite imagery at Whistler and in Colorado.
Its subscription page does not grant reuse in another map.

**For a commercial archive search, try Mt. Baker Ski Area.** Its [mapped outline](../../projects/ski-status/data/resort-mountains.json) fits a rectangle about 2.62 × 1.65 km.
Adding 500 m on each side brings it to 9.6 km². The same calculation gives 43.1 km² for Heavenly and 104.9 km² for Whistler Blackcomb.
These are estimates for the ski network. Measure the full camera footprint before ordering.

1. Search [Airbus OneAtlas](https://api.oneatlas.airbus.com/guides/oneatlas-data/g-search/) or [SkyWatch Explore](https://explore.skywatch.com/) for January–March 2026. Baker's padded bounds in west, south, east, north order are `[-121.69121, 48.842855, -121.64175, 48.866692]`.
2. Check the [preview](https://docs.skywatch.com/docs/archive/archive-workflow/) for snow, cloud and shadow. Request the capture date and a full-resolution sample. Compare lift terminals and buildings against the map. For example, [Pléiades Neo](https://docs.up42.com/data/pleiades-neo) has 30 cm pixels but lists 5 m absolute positional accuracy at 90% confidence directly below the satellite.
3. **Check public display rights before buying.** Airbus offers a [Background Layer license](https://space-solutions.airbus.com/legal/licences/). Its [US terms, articles 1, 2 and 7](https://storage.googleapis.com/p-ssp-iep-prod-8ff-strapi-uploads/Background_Layer_End_User_Licence_Agreement_ADSGI_April2024_FINAL_a521aa4573/Background_Layer_End_User_Licence_Agreement_ADSGI_April2024_FINAL_a521aa4573.pdf) allow credited pan and zoom for customers under a sublicense. The application must prevent extraction and reconstruction. Confirm anonymous access, reprojection, 3D display, tile hosting, caching and retention in writing. Keep restricted source files out of public downloads.

### Acquisition costs

These are illustrative imagery prices in USD. A usable Baker scene and the price of public display rights remain unverified.

| Product | Archive | New capture |
| --- | --- | --- |
| [Airbus SPOT, 1.5 m via SkyWatch](https://skywatch.com/geospatial-data-providers/airbus/) | $2.50/km², about $25 for 10 km² | $3.50/km² |
| [Airbus Pléiades, 50 cm via SkyWatch](https://skywatch.com/geospatial-data-providers/airbus/) | $10/km², about $100 for 10 km² | $20/km² |
| [Airbus Pléiades Neo, 30 cm via SkyWatch](https://skywatch.com/geospatial-data-providers/airbus/) | $22.50/km², about $225 for 10 km² | $32.50/km² |
| [SkyFi Planet Select, 50 cm](https://skyfi.com/en/products/planet-select) | From $150 per image | From $300 per image, seven-day window |

[SkyWatch's June 2026 catalog](https://skywatch.com/geospatial-data-providers/airbus/) lists minimum orders of 1, 1 and 5 km² for SPOT, Pléiades and Neo respectively.
The following estimates apply the archive rates to one date per resort, with the 5 km² Neo minimum on individual orders.
They exclude display rights, hosting and any volume discounts. Totals use unrounded areas.

| Coverage | Approximate area | Pléiades 50 cm | Pléiades Neo 30 cm |
| --- | ---: | ---: | ---: |
| Median mapped network with buffer | 10.1 km² | $101 | $228 |
| Mt. Baker | 9.6 km² | $96 | $216 |
| Heavenly | 43.1 km² | $431 | $969 |
| Whistler Blackcomb | 104.9 km² | $1,049 | $2,361 |
| All three named resorts | 157.6 km² | $1,576 | $3,546 |
| All 530 networks ordered separately | 17,099 km² | $171,000 | $390,800 |

**The full map can cost much more than the runs.** At Heavenly, the fitted 390 × 341 phone view covers about 9.94 × 8.69 km.
At a 160° bearing, the enclosing north-up rectangle is about 12.32 × 11.57 km. Buying that rectangle would cost about $1,425 at 50 cm or $3,200 at 30 cm.
A polygon order or terrain around the edges could cut that cost. Panning or tilting the camera can expose more ground.
For the first purchase, I would prioritize a clear, well-aligned 50 cm image with winter snow over the extra resolution at 30 cm.

For comparison, [UP42 bills new Pléiades Neo acquisitions](https://docs.up42.com/data/pleiades-neo) for at least 100 km² at 2,600 credits/km² or more, [from €2,600](https://up42.com/pricing).
[SkyFi's standard license, §§1–2](https://skyfi.com/en/end-user-license-agreement), limits online imagery to promotional extracts with downloads prohibited.
A public resort layer needs separate terms.

Another lead is [Vantor's February 8, 2026 image of Cortina's downhill course](https://vantor.com/blog/2026-satellite-imagery-spatial-intelligence-year-in-review/).
Vantor [lists a Background Layer license](https://vantor.com/legal/). Confirm the scene boundary and terms.
For a new aerial survey, check the operator's flight rules. [Mt. Baker prohibits drones](https://www.mtbaker.us/safety-education/mountain-safety/no-drone-policy/).

## Implementation and limits

The [Layers control](../../src/features/ski-status/SkiLayerPanel.tsx) requests photography only in a focused [resort view](../../src/features/ski-status/SkiStatusMap.tsx).
The [raster layer](../../src/features/ski-status/skiMapOverlays.ts) sits above elevation colors and below snow depth, ski lines, closures and labels.
The 3D surface uses its own elevation source.
The map checks for visible tiles for up to 15 seconds after each move.
If some requests fail, the map keeps the tiles it can display.
If all requests fail, the map removes the capture date and offers a retry.

**Esri.** The [browser key](https://developers.arcgis.com/documentation/mapping-apis-and-services/security/security-best-practices/) goes in `VITE_ARCGIS_API_KEY` at build time. Restrict it to basemaps and allowed referrers.
The [source](../../src/features/ski-status/resortImagery.ts) uses [Esri's MapLibre tile order and credits](https://developers.arcgis.com/maplibre-gl-js/maps/raster-tile-basemaps/display-multiple-basemap-layers/).
Browser tests use intercepted tiles. Live service access requires a configured key.

**Sentinel-2.** The browser searches [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/docs/) for images from the past year near the catalog point.
The search returns up to 500 scenes. Each scene can have up to 20% cloud cover.
It keeps one scene per local date and requests red, green and blue bands from that item for every tile. The [Copernicus credit](https://ewds.climate.copernicus.eu/licences/ec-sentinel) is in **Map sources and data**.
The date describes the satellite pass. [Operating reports](../../projects/ski-status/readme.md#operating-status-and-terrain) have their own timestamps.
Choosing a date puts the scene identifier into the link. If it ages out of the search, the map prompts for a new selection.

The live December 18 test returned 87 dates at Heavenly and 40 at Whistler Blackcomb. The latest were December 16 and November 17 respectively.
Whistler still had clouds over the mountain. The earlier local cloud analysis illustrates how to improve this filter.
[Microsoft's preview terms](https://planetarycomputer.microsoft.com/terms) provide no uptime guarantee. Keep the terrain fallback.
For higher traffic or long-lived links, consider versioned tiles from the [open imagery archive](https://registry.opendata.aws/sentinel-2-l2a-cogs/).
Keep the bounds, date and source identifier for each capture.

![The resort view at Heavenly, showing Sentinel-2 imagery, mapped runs and lifts, and the February 4, 2026 capture date.](2026-12-18-ski-status-resort-imagery/heavenly-sentinel-view.webp)

Local browser test with a neutral background, the project's [ski terrain fixture](../../projects/ski-status/readme.md#terrain-fixture), [Mapterhorn elevations](https://mapterhorn.com/attribution/) and the [February 4 capture](https://planetarycomputer.microsoft.com/api/stac/v1/collections/sentinel-2-l2a/items/S2B_MSIL2A_20260204T184439_R070_T11SKD_20260205T000945). Contains modified Copernicus Sentinel data 2026.

<details>
<summary>Measurement method and map sources</summary>

- **Map size.** Use the [map dimensions from the earlier study](2026-12-17-ski-status-terrain.md#what-the-original-view-missed). Select entries with a network and a skiing type of `downhill` or `both`, including suspended entries. Run `mountainView` and `mountainCamera` in 2D. Calculate `40,075,017 × cos(center latitude) / (512 × 2^zoom)` in meters per CSS pixel. The calculation ignores terrain slope and device pixel ratio.
- **Area.** Take each network outline's minimum and maximum coordinates. Use 111.2 km per degree of latitude. Multiply that scale by the cosine of the midpoint latitude for longitude. Add 1 km to both dimensions before multiplying.
- **Esri.** Use the [point query](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/11/query) with longitude and latitude in EPSG:4326. Read `SRC_DATE` and `SRC_RES` at `skiAreaMapPoint(area)` and `network.lifts[0].path.at(-1)`. [Metadata layer 11](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/11) covers [tile level 17](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer). That corresponds to [MapLibre zoom 16 with 256 px tiles](https://github.com/maplibre/maplibre-gl-js/blob/v6.20.0/src/geo/projection/covering_tiles.ts#L173-L179). Live results can change.
- **Sentinel-2.** Search the [Earth Search archive](https://registry.opendata.aws/sentinel-2-l2a-cogs/) near each upper terminal for January–February and December 1–17, 2026.
  The table links to selected scenes.
  Use the projected coordinates of each scene to locate the network outline.
  Include cells whose centers fall inside the outline.
  Compare the local cloud and shadow percentage with `eo:cloud_cover` for the whole scene.
  Classes 3, 8, 9 and 10 indicate local cloud or shadow.
  Class 11 indicates snow or ice. Class 2 indicates dark pixels.
  The denominator includes missing coverage. The December Whistler tile missed 0.02% at the edge.
- **Overhead comparison.** Use [USGS aerial imagery](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage) and Sentinel-2 bands B04, B03 and B02 in UTM zone 11N, EPSG:32611. For each color channel, the display value is `255 × min(1, √(stored value / 10000))`. The overview bounds are `[244180,4310640,250980,4317440]` at 680 × 680. The lodge bounds are `[244780,4313410,245500,4313910]`. The 1 m aerial export and 10 m satellite cells cover identical extents. The satellite enlargement preserves the cell boundaries.
- **3D comparison.** The standalone MapLibre test used a 1080 × 675 viewport centered at `[-119.928,38.932]`. It placed each photograph by its four corners and used cached zoom 12 elevation tiles. The [raster settings](https://maplibre.org/maplibre-style-spec/layers/) used saturation −0.22 and maximum brightness 0.86. The aerial export bounds were `[243300,4309100,250500,4315400]` at 1800 × 1575. The February satellite bounds were `[240940,4307880,251180,4318120]` at 1024 × 1024. Reproject the full raster before production use. These illustrations do not test survey accuracy.
- **Credits.** USDA NAIP via USGS. Contains modified Copernicus Sentinel data 2026. [OpenSkiData / OpenSkiMap.org](https://www.openskidata.org/#license), [© OpenStreetMap contributors (ODbL)](https://www.openstreetmap.org/copyright), [Skimap.org](https://skimap.org/), [Who's On First](https://whosonfirst.org/) and [© Mapterhorn](https://mapterhorn.com/attribution/).

</details>
