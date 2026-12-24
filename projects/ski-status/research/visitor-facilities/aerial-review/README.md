# Aerial checks of the last 21 ski areas

December 18, 2026 · [Area results](coverage.csv) · [Batch results](batches.csv) · [Decisions, imagery and follow-ups](review.json) · [All expansion areas](../coverage.csv)

All **412 areas with a map reference** now have at least one searchable visitor destination, up from 391. The full inventory has **1,693 entries on 1,509 pins**. Eleven of these last 21 areas gained an additional location. The other ten gained searches at existing sites. Coverage counts areas with a result. There is no reliable total of all facilities at these resorts.

| Batch | Coverage after batch | Menu entries added | Additional locations | Linked to primary marker | Outlined lots | Approximate parking |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 · Pebble Creek to Powder Ridge | 401/412 | 49 | 7 | 10 | 1 | 4 |
| 2 · Snowstar to Steamboat Ski Touring | 411/412 | 27 | 6 | 8 | 1 | 4 |
| 3 · Turpin Meadow Ranch | 412/412 | 2 | 0 | 1 | 0 | 0 |
| Total | 412/412 | 78 | 13 | 19 | 2 | 8 |

The [village queue](../village-review/coverage.csv) supplies the original 21 held rows. The project ranks downhill and mixed skiing by published acreage first. The twelve ranked resorts start with Pebble Creek (1,100 acres), Sunlight (730) and Baldy (600). Specialty areas such as Silverton (freeride), Nordic centers and areas without comparable acreage follow in area ID order. Seven base views work without terrain networks. No trails, lifts, emergency points, roads or driving destinations were added here.

## How to read the counts

- **32 visitor pins** comprise six building locations, one named dining point, two lot outlines and 23 approximate sites. The latter include 15 building or complex markers and eight parking points. Of the 13 additional locations, ten are parking areas, two are Hidden Valley buildings and one is the Powder Max dining room at Blue River. The count compares with the corrected primary lodge marker at each resort.
- **46 more searches** lead to those same pins, including 19 dining and 27 service entries. A restaurant, rental counter or shop shares its host marker. [Asessippi](https://asessippi.com/test-page-visitors-guide/) and [White Pia](https://whitepia.jp/floorguide/) are good examples. [Black River Chalet](https://www.snowriver.com/mountain-info/hours-of-operation) has separate dining options from Sugar Maple Chalet.
- **32 entries** have direct map or floor plan evidence. The other **46** use access records, operator directories or visitor guides. The two classifications overlap. No cited sheet in this pass carries an explicit 2026/27 edition. The review date says when the evidence was checked. Check the operator for current hours and access.
- **183 outlined lots** now appear across the inventory. Only the main lodge lot at Hidden Valley and the clubhouse lot at Haymaker received new outlines. The eight approximate parking points have no polygon or route. At [Silverton](https://silvertonmountain.com/a-standard-guided-day-at-silverton-mountain/), the [published base coordinates](https://silvertonmountain.com/town/directions/) and a [winter account of roadside parking](https://www.washingtonpost.com/archive/travel/2010/11/28/a-mountain-haven-for-hard-core-ski-bums/5e256948-f82d-11df-9d58-bd7b81952065/) agree with the widened area by the creek. The summer image cannot establish the tent position or plowed edge. Follow parking staff.

## Position checks

| Distance between lodge marker and visually selected roof center | Median | 90th percentile | Maximum |
| --- | ---: | ---: | ---: |
| Prior markers, 12 U.S. roofs | 2.6 m | 15.8 m | 51.2 m |
| Current markers, same roofs | 1.8 m | 5.1 m | 15.8 m |

These are **alignment checks**. The reviewer could see prior markers, and the same evidence informed both corrections. The small sample excludes parking, the seasonal Silverton tent and all eight non-U.S. areas. It cannot establish GPS accuracy, entrances, the correct tenant or a facility-wide error rate. Pixel selection, roof size, image age and displacement all matter. The stored decimals support aggregation and do not imply survey precision.

- **Hidden Valley, Missouri** moved 51.2 m north, from [the rental building](https://www.openstreetmap.org/way/442464620) to [the main lodge](https://www.openstreetmap.org/way/442464622). The [base plan](https://www.hiddenvalleyski.com/-/aemasset/sitecore/hidden-valley/maps/20220107_HI_baseareamap_001.pdf) and [winter plan](https://www.hiddenvalleyski.com/-/aemasset/sitecore/hidden-valley/maps/winter-2025-2026/20251121_HI_winter-trail_map_001.pdf) agree with the three roofs. The old location remains searchable for rentals.
- **Antelope Butte** moved 12.9 m into the [lodge footprint](https://www.openstreetmap.org/way/880151464) between the lifts, using the [operator plans](https://www.skiantelopebutte.com/maps). The offset to the visible roof center fell from 13.6 m to 0.7 m.
- **Haymaker** has the largest remaining offset. Its point lies inside the [clubhouse](https://www.openstreetmap.org/way/241882954), near its south edge. The [Nordic operator](https://nordicski.net/haymaker-nordic-center/) confirms the address. Moving the point to a roof center would say little about the winter desk.
- **Turpin Meadow Ranch** has a restaurant node about 93 m away in open space. The [Nordic guide](https://turpinmeadowranch.com/adventures/nordic-ski/) and [dining directory](https://turpinmeadowranch.com/dining/) support the historic lodge. Trails End shares that marker. Dryden's grassy parking perimeter and the six numbered lots at Cupid Valley remain open checks.

## Imagery and geometry

For the 13 U.S. bases, the review used the newest available [USDA NAIP](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) items returned for each base by Microsoft Planetary Computer. Acquisition dates span September 2023 through September 2025. Each 900 × 900 north-up crop spans roughly 450 m. Ground sampling at capture was 30 or 60 cm. The URL encodes the item and geographic bounds. The ledger records the date, digest, roof sample and parking observations. Coordinates use longitude first. Map artwork supplies names and relative order only.

[Geospatial Information Authority of Japan imagery](https://maps.gsi.go.jp/development/ichiran.html) and [Esri World Imagery](https://www.arcgis.com/home/item.html?id=2a060171c43e44888911e0d89145fd0c) supplied visual checks for three Japanese and five Canadian locations. These live views can change. Their capture dates remain unverified and no coordinates were traced from them. The map uses existing [Overture](https://docs.overturemaps.org/attribution/) and Microsoft Building Footprints anchors, reviewed [OpenStreetMap features](https://www.openstreetmap.org/copyright) under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) and the eight NAIP parking points. The card distinguishes a named source, a building reference and the imagery.

## Reproduction

Run from the repository root with the [map archive, OCR and geographic inputs](../README.md#continuing-the-review). Restore the dated NAIP crops from the checkpoint's `inputs/aerial/<area>/pc.jpg` under `.cache/ski-status-facilities/aerial/<area>/pc.jpg`. Exact crop URLs and SHA-256 values are also in [review.json](review.json). The verifier rejects changed crops and moved anchors.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_checks.py
python3 -B projects/ski-status/scripts/visitor_aerial_report.py
```

The local report at `.cache/ski-status-facilities/aerial-review.html` embeds the 13 U.S. crops with numbered pins and the two outlines. Orange rings mark earlier lodge coordinates. The other eight cards link to the visual checks. The web app fetches only the reviewed JSON for the selected area. Use the per-area next checks to guide the next review. Preserve the original village scorecard and the pre-correction lodge records when refreshing the data.
