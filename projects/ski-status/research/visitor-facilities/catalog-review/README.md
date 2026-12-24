# Visitor positions across 162 ski areas

The [winter review](../winter-review/README.md) revisited the 28 cases left open here. The [entrance review](../entrance-review/README.md) followed up on nine. The [arrival review](../arrival-review/README.md) covers the last six. See the [current 265 results](../arrival-review/current.csv) and [five open positions](../arrival-review/remaining.csv). This page preserves the earlier measurements.

December 20, 2026 · [17 batches](batches.csv) · [Area totals](coverage.csv) · [All 265 checks](locations.csv) · [28 moves](corrections.csv) · [28 open cases](remaining.csv) · [Roof comparison](roof-comparison.csv)

**209 pins were supported in place, 28 moved at 22 ski areas and 28 remained unchanged pending evidence at 26 areas.** The first two groups account for 237 of 265 checks (89.4%). That is the share of flagged cases with a supported placement decision. These cases were deliberately selected for uncertainty and cannot estimate the accuracy of the entire catalog.

The catalog still covers 412 of 412 mapped areas with 1,508 pin records, 1,693 searchable destinations, 183 parking outlines and eight approximate parking areas. A pin may share coordinates with a host or an adjacent resort. Six changes also moved the primary record in `data/resort-lodges.json`. Existing approximate designations, lot boundaries, road approaches and routing points were preserved.

## What changed

| Example | Shift | Evidence and limits |
| --- | ---: | --- |
| Park City · RockResorts Spa | 325.7 m | [The resort](https://www.parkcitymountain.com/explore-the-resort/during-your-stay/spa.aspx) places it in Grand Summit Hotel. The separate menu entry uses the hotel coordinate. It does not identify an exterior spa door. |
| Verbier · Office du Tourisme | 37.1 m | The [French](https://www.verbier.ch/decouvrir/pause-activites-indoor-wellness/office-du-tourisme-de-verbier-verbier-fr-2788505/) and [English](https://www.verbier.ch/en/discover/pause-indoor-activities-wellness/verbier-tourist-office-verbier-en-2788505/) winter listings retrieved for this review and the Swiss address register support number 61. A [separate contact entry](https://www.verbier.ch/offices-du-tourisme/) gives 88. The card flags the discrepancy. |
| Killington · K-1 | 32.4 m | [The rebuild](https://killington.com/our-history) explains why the old building polygon, an older lidar survey and the August 2025 roof disagree. |
| Marble Mountain · Main Lodge | 28.1 m | [The resort](https://skimarble.com/amenities/) places Knotty Pine Lounge in the lodge. Both venue records point into the larger eastern building. |
| Kicking Horse · three lodges | 19.4–20.5 m | The [base plan](https://kickinghorseresort.com/wp-content/uploads/2025/12/KHMR_base_map-2025.pdf) and Cache Close addresses distinguish [Vagabond](https://www.vagabondlodge.ca/info), [Copper Horse](https://www.copperhorselodge.ca/getting-here) and [Winston](https://www.winstonlodge.com/about). All three pins moved off parking or drives. |
| Loup Loup · Wolf Den | 19.6 m | The [rebuilt day lodge](https://skitheloup.org/plan-your-visit/wolf-den-day-lodge/) is visible north of the original outline. The current roof agrees with the newer footprint and elevation evidence. |
| Cherry Peak and Big Rock | 17.4 and 14.0 m | Two aerials per site show planted dividers. Both revised parking positions remain within the original lot boundaries. |

The other shared primary corrections are Historic Lodge at Lookout Pass, Showdown's main lodge and Bolton Valley's main base lodge. Every move has old and new longitude and latitude, displacement in metres, a finding and references in [corrections.csv](corrections.csv). The median displacement was about 14 m.

## How to interpret the measurements

| Comparison | Before | After | How to use it |
| --- | ---: | ---: | --- |
| Inside the selected Microsoft outline for the 24 moves with one | 4/24 | 24/24 | A consistency check. The reviewer used those outlines when choosing the new positions. |
| Median distance to a prior roof pick | 3.8 m | 3.7 m | Same 152 measured primary markers. |
| 90th percentile distance to a prior roof pick | 10.8 m | 9.0 m | Same method and original points of comparison. |
| Largest distance to a prior roof pick | 32.4 m | 27.4 m | Sugar Bowl's long lodge contains both positions. |
| More than 15 m from a prior roof pick | 6 | 5 | A review threshold. A large or connected roof can easily exceed it. |

The [roof sample](roof-comparison.csv) retains the 35 exclusions from the original 187. Five measured markers moved. Some edits used the earlier picks, including Killington and Showdown, so this comparison is not independent validation. At Bolton Valley the difference grew from 11.5 m to 20.6 m. The old comparison point is in a courtyard with mostly ground returns. The reviewed coordinate is on the roof. The other four offsets over 15 m are Winter Park, Sugar Bowl, Snow King and Spirit Mountain.

The 25 building shifts have saved comparison polygons. The other three moves use two dated parking comparisons and one explicit hotel association. Signed margins are positive inside a polygon and negative outside. For unchanged sites a nearby polygon can belong to a neighbor. The directory and address columns describe candidates near the original pin. A distance to any of these measures agreement with that reference, not an observed positioning error. Neither an outline nor a roof proves an entrance, tenant, opening date or public access.

## Sources and scope

The frozen [priority list](../field-review/audit-priorities.csv) includes 247 earlier edge grades, four site grades, eight parking points without outlines and six previously aligned locations flagged by geometry. The 122 areas with comparable skiable acreage came first in descending order. The remaining 40 were ordered by area ID. Groups contain ten areas except the last two-area group. Each check belongs to one group. The two Andermatt records share the same station.

- The 17 batch files contain the references for 14 countries. All 265 checks have a local view. 171 have multiple image or map references, which can include a cadastral layer or another rendering of the same flight.
- The [Overture building](https://docs.overturemaps.org/guides/buildings/) and place extracts use the December 16, 2026 release. Searches used the local tile. An empty result cannot rule out a nearby feature across its edge. Geometry providers are retained so OpenStreetMap and Microsoft shapes seen again in Overture count only once.
- [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) supplied extracts for 260 cases and candidate shapes for 208 non-parking checks. The source file and local index identify each candidate. © OpenStreetMap contributors, Microsoft and Overture Maps Foundation. See [OpenStreetMap licensing](https://www.openstreetmap.org/copyright) and [Overture attribution](https://docs.overturemaps.org/attribution/).
- The review also used 16 French IGN building comparisons, 48 nearby public address records including the [Swiss register](https://www.swisstopo.admin.ch/en/official-directory-of-building-addresses), regional orthophotos, resort directories and the [UTA transit feed](https://gtfsfeed.rideuta.com/GTFS.zip). Of 42 [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) samples, 40 had local returns within 3 m. Lidar arrays give total, ground-class and building-class counts. Missing samples are blank. Unclassified returns do not establish building use or height.
- The map uses the current `point`. A separate `positionCheck` holds the dated outcome, finding and any original coordinate. The earlier aerial result and source stay available for historical replay. Do not sum past review stages as separate pins.

## Follow-up queue from this pass

The [follow-up list](remaining.csv) gives a specific next source for each of the 28 unresolved locations. The counts are nine dining, nine parking, six lodging, two access, one service and one shelter. Prioritize current operator evidence for Snowbird's Cliff Lodge uphill stop. The December 2026 UTA feed has no stop within 250 m. Snowbird Center stop 18323 is within 4 m of its existing pin. Neither observation settles private shuttle service.

For the other open cases look for numbered winter lot and ramp plans, tenant directories, registration or kiosk signs, and dated winter images or field waypoints for seasonal huts. The four earlier site cases at Homewood, The Remarkables, Lutsen and Leukerbad are included once. A useful independent accuracy check would collect dated, mapped entrance or building reference points across a sample of moved, unchanged and previously unflagged sites without showing the reviewer the current pins.

## Reproduce

Use the [existing review cache](../README.md) and run these commands from the repository root. The first command replays the historical audits, reconstructs the priority queue, checks the current positions and compares every scorecard. Add `--write` to regenerate the visitor files and CSVs from the reviewed decisions. The second command verifies the staged files and compares the extracted geometry, listings, addresses, transit record and lidar counts. The last builds the local comparison page. The optional archive and viewer commands require NumPy and pyproj respectively.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_catalog_archive.py
python3 -B projects/ski-status/scripts/visitor_catalog_report.py
```

The default asset manifest is `.cache/ski-status-nas/assets/manifests/20261220T194010Z.json`. Pass `--manifest` when using a restored archive. The local viewer at `.cache/ski-status-facilities/catalog-review.html` reads the archived image files by relative path. Its 501 usable frames include 484 distinct files. One smaller secondary crop omits the new hotel location and is excluded from the two-position view. Remote images and raw survey files stay outside the published application.
