# Base and village maps, second pass

This page describes the original second pass. The [later aerial checks](../aerial-expansion/README.md) corrected Donner, narrowed the claim for Homewood and moved Sundance ticketing to a shared marker. The updated CSVs now show 333 pins and seven additional searches at existing hosts for these same 340 destinations.

December 18, 2026 · [123 area results](coverage.csv) · [13 groups](batches.csv) · [Placement evidence](evidence.csv) · [Visual checks](spot-checks.csv) · [Map editions and URLs](../maps.csv)

**62 ski areas gained at least one location beyond the existing base marker.** Another 40 gained searchable entries at locations already marked. The remaining 21 were held at the end of this pass and subsequently covered in the [aerial review](../aerial-review/README.md). All 123 began this review with zero visitor pins. The [first pass](../README.md) and [pilot](../../map-pilot/README.md) are separate baselines.

| Measure | Before | After |
| --- | ---: | ---: |
| Areas with visitor places among 412 with map references | 289 (70.1%) | 391 (94.9%) |
| Pins in area views | 1,143 | 1,477 |
| Searchable destinations | 1,275 | 1,615 |
| Outlined parking areas | 106 | 181 |
| Areas awaiting a first visitor pin | 123 | 21 |

Coverage means that a visitor can select at least one place. A single searchable base building qualifies. The proportion of all real facilities found is unknown. Within this review, **33 areas gained a new location tied directly to a map**. The other 29 areas with additional locations relied on directory evidence for those additions. A place may also have a geographic record at another resort. Across the entire inventory, 1,477 area pins represent 1,475 distinct geographic features.

## What changed on the map

In **Go to…**, try Main Lot at [Tamarack](https://tamarackidaho.com/getting-here), Les Cortillets at [Les 7 Laux](https://www.les7laux.com/hiver/la-station/presentation/plan-de-station/), T-Bar Pub at [Castle Mountain](https://www.skicastle.ca/villagemaps/) or Médran Café in [Verbier](https://www.verbier.ch/brochures/). The source link identifies the map or directory. The OSM link identifies the geographic feature.

- **334 pins** comprise 246 beyond the primary feature and 88 at or inside one. Of the 246, 188 have map evidence and 58 have directory evidence. Of the 88, 32 retain their prior approximate status. Of the 40 areas with existing locations only, 18 have an approximate reuse.
- **340 destinations** include 75 parking areas, 68 dining options, 56 services, 55 accommodations, 52 base or lodge entries and 34 access points. Six businesses share host pins. The three [Alpental dining venues](https://www.summitatsnoqualmie.com/alpental/dining) fall within the lodge footprint.
- **224 names** come from maps at 44 areas. Of these names, 79 are on sheets explicitly marked for the local season, 97 are from another dated edition and 48 have no edition. The remaining 116 names come from directories, including 104 seasonal records and 12 directly reviewed operator listings. At 58 areas, all entries rely on directories.
- The first group starts at 7,413.2 acres with La Thuile, followed by Les 7 Laux and Castle Mountain. It adds 40 locations and seven linked pins. Discovery's lodge was already marked. All ten now have searchable visitor places. None of this group's 41 map readings is on a sheet explicitly dated for this winter.

## Batch results

The [queue](baseline.csv) preserves the first-pass counts and order for 78 areas ranked by published downhill acreage and 45 unranked areas ordered by ID. Each row below counts areas in the first four numeric columns. New locations exclude previously marked bases. The lot count is part of the pin count. The [full scorecard](batches.csv) also separates map editions and catalog agreement for every group.

| Group | Areas | Gained locations | Existing only | Held | New locations | Linked pins | Lots | Menu entries |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 10 | 9 | 1 | 0 | 40 | 7 | 10 | 47 |
| 2 | 10 | 5 | 3 | 2 | 8 | 8 | 2 | 19 |
| 3 | 10 | 4 | 4 | 2 | 13 | 7 | 10 | 20 |
| 4 | 10 | 3 | 7 | 0 | 31 | 9 | 12 | 42 |
| 5 | 10 | 7 | 3 | 0 | 9 | 7 | 3 | 17 |
| 6 | 10 | 6 | 2 | 2 | 8 | 7 | 5 | 15 |
| 7 | 10 | 4 | 3 | 3 | 4 | 6 | 4 | 10 |
| 8 | 10 | 2 | 5 | 3 | 3 | 6 | 2 | 9 |
| 9 | 10 | 6 | 3 | 1 | 28 | 8 | 8 | 36 |
| 10 | 10 | 7 | 1 | 2 | 14 | 6 | 7 | 20 |
| 11 | 10 | 5 | 4 | 1 | 19 | 9 | 9 | 28 |
| 12 | 10 | 1 | 4 | 5 | 14 | 5 | 0 | 19 |
| 13 | 3 | 3 | 0 | 0 | 55 | 3 | 3 | 58 |
| **Total** | **123** | **62** | **40** | **21** | **246** | **88** | **75** | **340** |

## Source review

The search covered operator homepages, trail maps, directions, facilities and directory links, including local-language plans and tourism sites. The [discovery log](pages.csv) lists 546 successfully parsed area-page pairs for 119 areas. Failed page fetches and direct document reads are outside that count. The [map inventory](../maps.csv) records the discovery page, direct URL, edition, local archive path and SHA-256. The 48 supplementary references across 36 areas have sheet IDs beginning with the area ID followed by `-base`. They represent 47 distinct documents, 46 new to the inventory. Twenty-eight sheets contributed 182 accepted labels at 25 areas. Other plans helped rule out matches or show what remains missing. Availability of a PDF or an image does not establish that it is the latest edition.

Examples of differences that matter for placement follow.

- The [La Thuile town directory](https://www.lathuile.it/en/the-village) names restaurants missing from the main piste map. The [Prapoutel plan](https://www.les7laux.com/hiver/la-station/presentation/plan-de-station/) labels residential blocks that share names with lifts. Reading the adjacent buildings distinguishes them.
- The [Tamarack parking aerial](https://tamarackidaho.com/wp-content/uploads/2024/01/PARKING-1024x485.webp) identifies the Main and Arling lots on opposite sides of a roundabout, the Trillium rows and the more distant Aspen lot. Only the southern Trillium section has a defensible outline.
- At [Mount Cain](https://www.mountcain.com/village-map/), the mapped shop lies west of the ticket booth. The north-up diagram puts it east. Only Kapitany Lodge and the ticket booth were retained. Likewise, the [Smugglers’ Notch village plan](https://www.smuggs.com/resort-info/resort-map/) assigns the grille to the Village Center, while the point falls inside a building named Meeting House. The grille was withheld.
- The 2026/27 [Zao shuttle plan](https://zaomountainresort.com/wp-content/uploads/2026/12/2026_ZAO_SHUTTLE_BUS.pdf) distinguishes the bus terminal and two ropeway stations. The [Muica facilities directory](https://www.muikamachi.com/ski/facility.php) locates a dining room within Sanroku Lodge. The nearby hotel cannot establish the separate day center location.

For each accepted row, join [evidence.csv](evidence.csv) to [review.csv](../review.csv) by area and OSM reference. The latter gives the source, page or directory index, label method and any host. A visual decision can use a map symbol, an alias, the position of a building relative to another feature or the lot's location along a road. Names in parentheses can distinguish separate mapped sections. Seasonal directory references are zero-based indices into the area's lodge or parking records. Direct operator listings have a URL in the sheet column. A map symbol gives context. It never supplies the runtime coordinates.

## Placement checks

The [geographic inventory](../geography.json) records the original named-feature queries and 26 supplementary queries at the same OpenStreetMap snapshot, December 17, 2026 at 21:20:51 UTC. The additional survey includes unnamed buildings and parking footprints in windows extending 950 m on each axis from the first 20 bases and 650 m for the rest. Three 1,250 m parking searches cover outlying lots at Afton Alps, Kashimayari and Maloja. Only reviewed features can enter the visitor layer. A lot needs a closed parking polygon and an interior point. Private and prohibited features are excluded. A mapped footprint does not establish public entry, fees or individual stall availability. The work leaves routes, primary markers, terrain, operating status and emergency locations unchanged. Geographic data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

**Same-feature comparison.** For 54 non-approximate primary features, the point selected from the geographic feature before reuse differed from the saved marker by a median **2.8 m**, 90th percentile **11.2 m**, maximum **26.9 m**. These are two point selections on the same object. They measure catalog consistency only. The comparison excludes the 32 approximate reuses, the two other features inside existing footprints and the 246 additional locations. The [original name-only experiment](../controls.csv) is unchanged. Of 135 controls, 57 matched the same feature, three matched inside the expected building, two were ambiguous and 73 were misses.

**Drawing check.** A manual sample located 32 of 45 selected labels on five sheets. This targeted sample includes names used in reconciliation and difficult cases. It cannot measure recall across all resorts. The [sample coordinates](spot-checks.csv) refer to page 1 of previews scaled to a 940-pixel longest edge, measured from the top left. The check predicts each omitted label in turn from the remaining points in the same panel. Displacement can reflect a stretched illustration, a large parking polygon, label placement, a correspondence error or a stale geographic record. These measurements do not estimate field GPS accuracy.

| Sheet | Located | Median discrepancy | 90th percentile | Method |
| --- | ---: | ---: | ---: | --- |
| Les 7 Laux, Prapoutel | 14/17 | 8.6 m | 13.4 m | Affine fit |
| Castle Mountain | 5/8 | 47.1 m | 63.8 m | Affine fit |
| Tamarack | 4/5 | 17.8 m | 53.5 m | Rotation, translation and uniform scale on the aerial |
| Afton Alps | 7/9 | — | — | Separate upper and lower panels, each below five matches |
| Mount Cain | 2/6 | — | — | Too few matches |

**Application checks.** The final Chromium sweep compared 340 menu entries with the saved data and selected one representative place at each of 102 areas. It included 14 views in 3D and showed a lot outline at all 43 areas with parking. The sweep used local tile fixtures. Chromium and WebKit also exercised tenant sources, parking overlays and camera selection. These checks cover display and interaction.

## Remaining work and reproduction

The `held` rows of [coverage.csv](coverage.csv) preserve the queue for the [next pass](../aerial-review/coverage.csv). Fourteen needed additional placement evidence and seven needed checks of the base view without mapped runs. The 40 `existing-only` rows still need additional features. Every area can still have unrecorded facilities.

Run from the repository root using the archived files and local caches described in the [build notes](../README.md#continuing-the-review).

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_checks.py
npm run test:ski-terrain
npx --no-install vitest run src/test/skiResortPlaces.test.ts
```

The first command verifies all groups and hashes. Use `--write` after reviewing new evidence to regenerate the runtime files and both sets of scorecards. The `--batch` option selects one of the original 41 groups for read-only checks. The 13 groups here are computed from the frozen queue on full runs. Local archive manifest `.cache/ski-status-nas/assets/manifests/20261219T031029Z.json` has 48 verified file entries. The NAS copy is pending.
