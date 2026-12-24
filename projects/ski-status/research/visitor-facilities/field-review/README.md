# Visitor locations and map accuracy

The [December 20 review](../catalog-review/README.md) completed the audit list below. This page and its measurements describe the earlier baseline.

December 19, 2026 · [Two batches](batches.csv) · [Source links and measurements](locations.csv) · [Four open checks](queue.csv) · [Full history](progress.csv)

**One site moved 12.5 m and five lodging buildings now have individual outlines.** All four original pins still describe general locations. A building outline can help a visitor find a room block while the check-in desk or public entrance remains elsewhere.

| Batch | Area | Acres | What changed | What would settle the remaining question |
| --- | --- | ---: | --- | --- |
| 1 | Homewood | 1,260 | Updated the 2026/27 winter map, removed the winter inference from the summer staging notice and kept the former lodge as a base-area marker. | A signed skier entrance or winter arrival plan for Quail Village. |
| 1 | The Remarkables | 1,109.5 | Moved the approximate Ice Bar site 12.5 m east to the flat between two sets of blocks. | A dated winter view of deployed cabins or an operator waypoint. |
| 2 | Lutsen Mountains | 1,000 | Added selectable buildings B through F to the Eagle Ridge Resort card. Kept the path and registration separate. | A labeled guest arrival plan for doors and other building letters. |
| 2 | Leukerbad | Unranked | Confirmed the parcel and kept the garage marker between the ramps. Added the stair access note. | Posted public entry and exit signs or a ramp plan from the operator. |

The order uses comparable downhill or combined skiable acreage. The last area lacks a comparable figure. The full [coverage table](coverage.csv) counts each original pin once. The catalog still has **412 areas with visitor destinations, 1,508 pins and 1,693 menu entries**. The five new building choices appear within one lodging card. Coverage means at least one supported destination per area with a map reference.

## Evidence behind the four decisions

**Homewood.** The [regional plan, page 22](https://www.trpa.gov/wp-content/uploads/HomewoodMasterPlanDraft_clean_241121.pdf#page=22) documents the 2016 fire. TRPA imagery shows the roof in 2015 and a clearing in 2018. The 2024 NAIP crop still shows the clearing. The [winter map](https://skihomewood.com/wp-content/uploads/2026/12/Homewood-Trail-Map-2026-2027-full.jpg) locates Quail Village. The [parking page](https://skihomewood.com/parking/) puts the staging restriction under summer parking and names Madden Village as the main lot. The [construction timeline](https://skihomewood.com/future/) records gondola completion. None establishes a winter entrance at the former building. The live map reference now uses the December JPEG. The original PNG remains in the historical map inventory.

**The Remarkables.** The [operator](https://www.theremarkables.co.nz/mountain-info) places the seasonal bar off Curvey. The [concession, page 72](https://www.fasttrack.govt.nz/__data/assets/pdf_file/0018/29160/D.06A-DOC-Concession-No-96118-SKI-Remarkables-Ski-AreaRedacted.pdf#page=72) describes two portable cabins on a flat above Colosseum. The [2025 survey](https://data.linz.govt.nz/layer/122156-otago-02m-rural-aerial-photos-2025/) and the [2025–26 draft](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/otago/otago_2025-2026_0.15m/rgb/2193/collection.json) both show eight blocks on the flat. The association with the cabins is inferred. The two block centers agree to 0.1 m. That measures repeatability on the same physical features. Neither view shows the winter setup. The 2021 Queenstown elevation tile has no measurement at this spot.

[Review inputs](review.json) record two 108 m crops of CC11_5000_0308 in NZTM2000. Pixel offsets start at the upper left of each tile. Controls are WGS84 pixel centers. For a tile pixel (x, y) at resolution r, easting is 1268800 + (x + 0.5) × r and northing is 5002800 − (y + 0.5) × r. The 15 cm draft supplies the point. The 20 cm image is a repeat check. The archive preserves the exact byte ranges used from each cloud-optimized TIFF, the tile metadata and the publisher’s whole-file checksum. Imagery © Otago Regional Council, captured by Landpro, supplied through Toitū Te Whenua LINZ under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The viewer crops and overlays these images.

**Lutsen.** Select **Go to → Eagle Ridge Resort**, then a building letter. Select it again for the grounds. [Five Cook County records](eagle-addresses.json) from [Minnesota's open address service](https://enterprise.gisdata.mn.gov/aghost/rest/services/us_mn_state_mngeo/loc_addresses_open/FeatureServer/0) explicitly identify B through F at 445 Ski Hill Road. Each point and two roof picks from 2023 and 2025 land inside the same distinct OpenStreetMap footprint. The center-to-address differences are 1.6–2.8 m and the ten center-to-image differences are 1.2–4.2 m. [Building measurements](buildings.csv) use the same order as the address extract. Older county edit dates make the photo checks important. The [operator](https://www.lutsen.com/plan-purchase/lodging-at-lutsen/eagle-ridge-resort-at-lutsen-mountains) places check-in at 450 Ski Hill Road with the ticket office. The lettered group excludes A because the address extract does not give it a building letter.

**Leukerbad.** The pin is 7.9 m inside parcel 624 and 4.3 m inside the mapped garage. [Swiss building addresses](https://www.swisstopo.admin.ch/en/official-directory-of-building-addresses-20240407) place numbers 322, 324 and 326 in building 914195. The driveway endpoints are 40.5 m apart. A [street photograph](https://www.skiresort.ch/fileadmin/_processed_/8f/fa/a1/1f/c3dd4f6306.jpg) identifies Parkhalle 1, while a [guest listing](https://www.airbnb.ch/rooms/806452036769898205) describes an assigned space. The [village plan](https://www.leukerbad.ch/assets/content/documents-website/Karten/Map-Leukerbad.pdf) index and street numbers cannot establish entry direction. The [accessibility guide](https://leukerbad.ch/fr/voyager-sans-barriere) identifies stairs between the parking and the lift. Visitors should follow the local parking signs.

## Checking the rest of the catalog

- **Parking.** All 183 pins with outlines are inside their own polygons. Five have under 5 m of clearance. Eight other parking sites lack an outline. The [parking checks](parking.csv) cover 191 pins at 91 areas. Containment tests internal consistency. It cannot establish a public entrance, a winter policy or lot ownership.
- **Roof locations.** The [roof comparison](roofs.csv) reuses the earlier dated sample against the live primary markers. Of 187 candidates, 152 were measurable and 35 have a stated exclusion. The median difference is 3.8 m and the 90th percentile is 10.8 m. Among 143 with a usable source outline, all 143 pins and 134 image picks fall inside. The pin often comes from that same outline. This is a diagnostic sample with no independent ground-truth error rate.
- **Imagery dates.** 601 of 1,508 visitor pins have an explicit acquisition date on the linked image. The other 907 lack that field. A review date alone does not date a photograph.
- **Repeated aerial grades.** Across the 391-area expansion, 1,476 active visitor pins comprise 1,211 aligned, 14 corrected, 247 near an edge and four site-level results. The separate 21-area review adds 32 pins. The [progress table](progress.csv) also reports the original 1,592 observations including primary markers and a retirement. The broader catalog uses approximate site precision on 72 pins for a variety of source types.

The [audit list](audit-priorities.csv) contains 265 distinct leads at 162 areas, largest first. It includes the four current cases, 247 edge results across 148 areas, eight parking sites without outlines and other records flagged by geometry. The screening thresholds of 5 m near a parking boundary, 15 m from a roof pick or 5 m beyond a footprint are review priorities. They do not automatically trigger moves.

| Primary marker | Distance to roof pick | Interpretation and next evidence |
| --- | ---: | --- |
| Winter Park · Balcony House | 15.9 m | Several roof wings. Verify which wing contains skier services. |
| Sugar Bowl · Main Lodge | 27.4 m | Both points lie in the same large outline. Check the signed entrance. |
| Killington · K-1 Lodge | 32.4 m | The pick extends 12.8 m beyond the outline. [Killington reports demolition in 2022](https://killington.com/our-history). Obtain the replacement footprint. |
| Snow King · Rafferty Center | 17.1 m | The outline covers a small part of a complex. Verify the service wing. |
| Bolton Valley · Main Base Lodge | 11.5 m | The pick appears to be in a courtyard, 7.8 m outside the outline. Repeat the image measurement. |
| Loup Loup · Wolf Den | 15.8 m | The pick extends 10.9 m beyond the outline. The [operator describes a rebuilt lodge](https://skitheloup.org/plan-your-visit/wolf-den-day-lodge/). Check a current building polygon. |
| Spirit Mountain · Skyline Chalet | 16.7 m | The two points straddle a roof connector. Look for a visitor entrance plan. |

These seven comparisons leave the live pins unchanged. A useful next sample would independently check both flagged and apparently aligned sites. Choose a mix of countries, facility types, imagery dates and resort sizes before measuring. Have a reviewer mark the intended roof or entrance without seeing the live pin. Record wrong buildings, closed facilities and access mistakes separately from offsets. Report exclusions, sample sizes, median and 90th-percentile distance by group.

Prefer local addressing and permit drawings for identity, [USGS lidar point clouds](https://www.usgs.gov/faqs/what-types-elevation-datasets-are-available-what-formats-do-they-come-and-where-can-i-download), [LINZ imagery](https://www.linz.govt.nz/products-services/data/types-linz-data/aerial-imagery/access-aerial-imagery) or [SWISSIMAGE history](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) for roof changes, and current operator parking, accessibility and guest plans for entrances. Two products derived from the same mapping database or flight count as one source of positional evidence.

## Replay

Restore the [previous cache and archived maps](../access-review/README.md#coverage-and-replay). Run the following from the repository root. The full replay checks the decisions and regenerates the tables when passed `--write`. The original map inventory and prior image picks stay fixed. The earlier follow-up table takes its evidence link from the live source directory.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_checks.py
npm run test:ski-terrain
```

The local comparison viewer is in `.cache/ski-status-facilities/field-review.html`. The second batch snapshot includes the viewer and the scripts used to prepare it. The [batch log](../../data-quality-log.jsonl) identifies the snapshots. Map outlines © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
