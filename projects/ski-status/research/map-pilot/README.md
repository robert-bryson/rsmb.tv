# Nine-resort winter map pilot

Field review on December 18, 2026 · [Feasibility study](../resort-map-extraction-2026-12-18.md) · [Source manifest](maps.json) · [Measured results](results.json) · [Map data](../../data/resort-places)

**Use the maps to find and verify destinations. Keep a human review step before adding a pin.** The pilot adds 104 geographic sites and 194 searchable entries. At three visitor areas, the review located 57 of 71 priority destinations (80.3%). An exact-name match produced 17 correct suggestions out of 18 (94.4%). Both results fell short of the original 90% recovery and 95% suggestion targets.

## Try it

Open the ski-status map, choose a resort, then **Show runs and lifts**. In the mountain view, **Layers → Resort places** controls the pins. **Go to…** includes crowded places, cafés and services even when their markers are hidden. Select a pin for its location type, check date, source sheet, OpenStreetMap feature and data download. **Escape** clears the card. The map leaves the driving destination unchanged.

- At Sun Peaks, choose **Café Soleil · Village Day Lodge** and then **Parking P5**. The lot outline spans several uses. Only a section allows overnight parking.
- At Snowbird, try **Entry 1** through **Entry 4**. Each pin marks the road junction. At Big White, select **Black Forest parking** to compare the lot and day lodge.
- At Nelson Nordic, choose **Euphrates Rail Trail**. The newly mapped section follows the railway corridor southwest past the A-frame.

## What reached the map

The 104 sites comprise 67 building footprints, 12 lots, 18 mapped points, four road junctions and three approximate sites. There are 85 dining entries, including 49 grouped at another site. Another 41 service entries share a building or site. A site can be an existing base that now has a directory. The counts include these bases once. Only the selected resort's place file loads.

| Operator | Sites | Menu entries | Lot outlines | Lift names found | Trail names found |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Big White](https://www.bigwhite.com/explore/mountain-info/maps) | 16 | 40 | 4 | 11/16 | 74/114 |
| [Sun Peaks](https://www.sunpeaksresort.com/explore/getting-here-around/village-map) | 23 | 68 | 4 | 6/12 | 103/211 |
| [Snowbird](https://www.snowbird.com/the-mountain/parking/parking-overview/) | 14 | 25 | 0 | 8/13 | 42/191 |
| [Angel Fire](https://www.angelfireresort.com/mountain-stats/) | 5 | 7 | 0 | 4/7 | 22/93 |
| [Mt. Baker](https://www.mtbaker.us/the-mountain/trail-map/) | 4 | 4 | 1 | 5/10 | 28/37 |
| [Cortina](https://skipasscortina.com/) | 14 | 14 | 0 | 27/36 | 17/106 |
| [Val Gardena / Alpe di Siusi](https://www.dolomitisuperski.com/en/live-info/ski-map) | 16 | 16 | 1 | 56/96 | 37/229 |
| [Nelson Nordic](https://nelsonnordicski.ca/trails-facilities) | 5 | 5 | 2 | — | 15/22 |
| [Fernie](https://skifernie.com/discover-fernie/resort-map/) | 7 | 15 | 0 | 10/10 | 100/130 |
| **Total** | **104** | **194** | **12** | **127/200** | **438/1,133** |

**Read the name columns as text overlap.** The denominators are the final local mountain name lists, including trails without animation paths. The search uses the main ski sheet for each area, plus Apex, Busk and Clearwater for Nelson. A normalized full OCR line or native PDF cell must equal the local name. We ignore case, accents, apostrophes and punctuation differences. Numeric-only entries remain in the denominator but cannot match. The English OCR model misses rotated, abbreviated and multilingual labels. Legends and insets also produce hits. A hit supplies neither a route nor an operating status. [All hits and misses](labels.csv) include first-page pixel centers for OCR hits where available.

**Map currency.** The [25 reviewed files](maps.json) include 14 marked 2026/27, nine undated and two older supplements. We used the most recent operator-linked files we could verify by purpose. We replaced the stale Mt. Baker link, added both Big White village sheets and added Cortina. The [Dolomiti Superski panoramas](https://www.dolomitisuperski.com/en/live-info/ski-map) print 2026/27 despite older filenames. The local [Cortina hut directory](https://skipasscortina.com/Doc/Pdf/Cortina_Skimap_web.pdf), Nelson detail maps, Snowbird village and Fernie material include undated sources. Big White Nordic and Fernie multi-use were older supplements. The 2026/27 field in the site files identifies the review season. The dates shown in the cards are review dates.

## How much of the visitor inventory did we recover?

The [manual list](visitor-inventory.csv) covers public day bases, directory food venues, named public parking areas and arrival junctions or check-in points on the selected village and parking sheets. It includes Big White's two outlying parking areas on its alpine sheet. Overnight accommodation, generic symbols, unnamed bus stops, ski-back directions and safety facilities are outside this denominator. Each tenant counts once. A parking zone counts separately only when independently named. The wider pilot also includes amenities verified in operator directories and on mountain sheets.

| Sample | Exact text on sheet | Located after review | Main gaps |
| --- | ---: | ---: | --- |
| Big White | 16/26 | 21/26 | Four food venues and Mountain Check-in |
| Sun Peaks | 7/31 | 30/31 | P6. The [public winter parking list](https://www.sunpeaksresort.com/explore/getting-here-around/parking) excludes P4, which appears on the sheet. |
| Snowbird | 13/14 | 6/14 | Eight parking zones. [Access guidance](https://www.snowbird.com/the-mountain/parking/parking-faq/) confirms the four entry roads. Shared parking polygons cannot resolve the individual zones. |
| **Total** | **36/71** | **57/71** | **9/9 day bases, 36/40 dining, 4/5 access and 8/17 parking** |

[Review outcomes](visitors.csv) show 43 building placements, eight lot outlines, four junctions and two mapped business points. The matched food venues include [The Fat Marmot at the Inn at Big White](https://www.bigwhite.com/explore-big-white/blog/mountain-news/fat-marmot). The three-resort sample was reviewed during development. It cannot establish an independent accuracy rate for other resorts.

The [name-only baseline](name-suggestions.csv) starts with all 71 manually read names. It searches local OSM names without using feature type. Of 20 names with candidates, two also named a bus stop and were ambiguous. Of 18 unique suggestions, 17 identified the correct place or a reviewed tenant. Creekside matched a restaurant when the requested feature was the lodge. The final pin uses the building. This experiment measures identity given a readable name. It is separate from OCR and from the manual placements.

## How close are the pins and lines?

**Buildings.** We checked 58 named OSM points against their mapped host polygons. [55 fell inside](building-checks.csv). The median distance from the single host pin to a named point was **22.2 m**, the 90th percentile **47.0 m**, and the maximum **73.2 m**. A shared pin gives building-level guidance. These comparisons use the same geographic source, so they cannot establish GPS or doorway accuracy.

At Snowbird, [Baked & Brewed](https://www.snowbird.com/dining-shopping/dining/dining-overview/baked-brewed-cafe/) and [Tram Car Pizza](https://www.snowbird.com/dining-shopping/dining/dining-overview/tram-car-pizza/) lie outside the mapped building polygon. The operator places both on level 2 of Snowbird Center. Sun Peaks lists That Churro Place at Umbrella Café. Its food-truck point lies outside, roughly eight metres away. All three disagreements remain in the results. In Italy, two separate tourism records were 21.8 m from the [Emilio Comici](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/smgpoid5ae0185e93711d3a09d006097a8f6ac) pin and 28.4 m from the [Monte Pana](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/smgpoi7ccc23da458842c7915eb8615f783f22) parking pin.

**Italian lift stations.** The two regional feeds supplied 111 records with both stations. A local lift needed one OSM aerialway with both ends within 5 m, in either direction. Its number then had to be unique on both sides within the region. Of 85 resulting pairs, 59 had both ends within 100 m in the supplied order. Ten more met that test only after reversing the station labels. Sixteen remained discrepant. The other 26 records lacked a unique join. Across all 170 ordered endpoint comparisons, the median was **22.5 m** and the 90th percentile **873.4 m**. One Rio Gere endpoint differed by 39.6 km. Numbers alone are unsafe for automatic edits. [Pairs](station-pairs.csv) · [Errors in metres](station-errors.csv) · [Feed queries](sources.json)

**Nelson Nordic.** The club's [October overview](https://api.nordic-pulse.com/static/uploads/2026-10-26T13-22-34-285_Overview_-_digital.png) and [Busk map](https://api.nordic-pulse.com/static/uploads/1793021091340-296405.pdf) both show a railway extension. The original terrain ended early. We added 2.08 km from [OSM way 135137201](https://www.openstreetmap.org/way/135137201), from node 5220282455 to node 1484400038. The underlying way continues well beyond the ski trail. The selected section ends roughly 50 m short of the printed endpoint. The new line carries no live grooming, grade or opening claim. The builder retains the upstream elevation range and checks for overlap on refresh.

The following distances compare unique printed trail vertices with the nearest segment of the full-resolution local Nordic paths. We used the geographic viewport, its control points and the named trail layers. The baseline removes only the new section, keeping vertex detail equal. The final highlights also preserve this detail.

| Sheet | Vertices | Median | 90th percentile | Maximum | Within 20 m |
| --- | ---: | ---: | ---: | ---: | ---: |
| Busk without extension | 527 | 0.3 m | 28.5 m | 1,556.0 m | 459 |
| Busk with extension | 527 | 0.3 m | 14.7 m | 60.8 m | 487 |
| [Clearwater](https://api.nordic-pulse.com/static/uploads/1793021083247-57517.pdf) | 510 | 0.4 m | 5.0 m | 61.7 m | 480 |

Nine of ten hand-read junction or endpoint dots were within 5 m of a path end. The final rail-trail dot was 49.7 m away. The two sheets overlap, and the club overview credits OpenStreetMap. Sub-metre agreement likely reflects shared source geometry. The test cannot prove trail identity, direction, a traversable junction or absolute field accuracy.

**Fernie.** The [older geographic exhibit](https://skifernie.com/wp-content/uploads/2021/06/FAR_Operational_Boundaries.pdf) has ten chair lines. Both endpoints of nine lines were within 100 m of distinct mapped lifts. Their 18 endpoint offsets had a median of **5.0 m**, 90th percentile of **12.7 m** and maximum of **18.0 m**. The unmatched line was 140 and 175 m from the nearest candidate's ends. We kept it in the audit. We withheld Slopeside Lodge and P1/P2 because their relative positions on the [village drawing](https://skifernie.com/wp-content/uploads/2023/10/Fernie-Base-Area-Map_Working-File-22-01.jpg) did not establish the correct footprints.

## What changed and what stays off the public layer

- [Angel Fire](https://www.angelfireresort.com/new-mexico-first-six-pack-chairlift-angel-express/) retired Lift 2. [Snowbird](https://www.snowbird.com/community/press-releases/whats-new-at-snowbird-2026-27/) replaced the Chickadee double with a quad. The terrain build excludes both superseded lifts and their four terminals. It leaves the replacements unplotted until new alignments can be verified. [The Nest](https://www.snowbird.com/dining-shopping/dining/dining-overview/the-nest/) is marked as an approximate site.
- At Cortina, [5 Torri number 4](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/urn%3Aodhactivitypoi%3Adss%3Alift%3A1_217) matches the chair and both endpoints. [Number 5](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/urn%3Aodhactivitypoi%3Adss%3Alift%3A1_218) shares its feed name but describes a different lift. A partial report containing only number 5 cannot color number 4. Duplicate names remain ambiguous.
- We kept patrol, emergency response, closures and operating limits out of this release. [Sun Peaks](https://www.sunpeaksresort.com/contact-us) distinguishes patrol from other medical services. A printed cross cannot establish current staffing. Fernie's older exhibit has separate recreation tenure and resort boundary layers. Neither the old line nor a map-fitting hull establishes today's limits. [Fernie's boundary explanation](https://skifernie.com/discover-fernie/controlled-recreation-area/)
- Prioritize operator parking plans and confirmed replacement terminals next. Before expanding, repeat the benchmark with a second reviewer and unseen resorts. The largest gain here came from checking the operator's directory against real buildings and roads.

## Reproduce the checks

The [audit script](../../scripts/audit-resort-maps.py) checks the SHA-256 of every source sheet. The locally staged cache contains OCR results and OSM extracts. All commands start in the repository root. Set `SKI_ASSETS_ROOT` to the asset folder. Use Python with NumPy, Pillow and pypdf.

```sh
python3 projects/ski-status/scripts/audit-resort-maps.py \
  --assets-root "$SKI_ASSETS_ROOT" \
  --cache .cache/ski-status-map-pilot/2026-12-18 \
  --verify-anchors --out .cache/ski-status-map-pilot/rescore
```

For a fresh OCR pass, choose an empty cache directory, omit `--verify-anchors` and add `--extract` on macOS with Swift and Poppler. The [Vision reader](../../scripts/read-resort-map.swift) uses overlapping tiles and nine angles on 24 first pages. The auxiliary Cortina directory uses native text only. PDF text is also checked for other PDF sheets. Changed editions require a new manifest and a fresh review of layer names, transforms, symbols and directory keys.

The optional anchor pass reads the [OSM queries](sources.json) from local files named after each key with `.osm` and, where listed, `.base` suffixes, plus `extend.osm` for the rail trail. It checks the snapshot, polygon containment, parking vertices, shared road nodes, tenant checks and extension vertices. The local snapshots and operator artwork stay outside Git. The station audit replays the pinned candidate pairs and stops if local endpoints change. New feed snapshots require a fresh candidate match.

Map geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [OpenSkiData](https://www.openskidata.org/) under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Italian comparisons use CC0 records from Dolomiti Superski and LTS via [Open Data Hub](https://tourism.api.opendatahub.com/). Operator artwork remains with the issuers. The [terrain index](../../data/resort-terrain.json) points to the rebuilt PMTiles archive in local staging. Deployment requires the corresponding archive at its checksum path.
