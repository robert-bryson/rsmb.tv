# Winter parking and snow clearance

December 24, 2026 · [All 15 decisions](locations.csv) · [Eight open checks](followups.csv) · [Parking by ski area](areas.csv) · [Batch totals](batches.csv) · [Visitor categories](current.csv)

The [subsequent photo and coordinate review](../parking-ground/README.md) revisited all eight open locations. This report retains the earlier positions for comparison.

**Seven of the 15 approximate parking locations gained partial outlines.** Five markers moved. At Eaglecrest and Murray Ridge the new positions fall inside the identified vehicle rows. At Asessippi, Fondo Piccolo and Brides-les-Bains we improved the position but kept the approximate label. Five other locations still have the original approximate position.

The review covered the [previous open list](../winter-parking/followups.csv) in full. The first eight ski areas had published acreage, from Silverton Mountain at 1,819 acres to Asessippi at 200. The other six followed in descending lift count, with ties resolved by area ID. Both Alpe Cimbra bases stayed together.

| Batch | Ski areas | Locations | Moved | New sections | Approximate left across all areas |
| --- | --- | ---: | ---: | ---: | ---: |
| [363](batch-01.json) | Silverton, Kvitfjell, Eaglecrest, Baldy | 4 | 1 | 3 | 12 |
| [364](batch-02.json) | Whitecap, Shames, Mount Cain, Asessippi | 4 | 1 | 1 | 11 |
| [365](batch-03.json) | Alpe Cimbra, Brides-les-Bains, Murray Ridge | 4 | 3 | 2 | 9 |
| [366](batch-04.json) | Island Lake, Plain Valley, Williams Lake | 3 | 0 | 1 | 8 |

## Coverage

| Measure | [Before](../winter-parking/areas.csv) | [After](areas.csv) |
| --- | ---: | ---: |
| Areas with a parking pin | 408 of 412 | 408 of 412 |
| Areas with an outline, garage or garage entrance | 395 | 401 |
| Areas with only approximate parking | 13 | 7 |
| Mapped lot outlines | 534 | 534 |
| Partial parking outlines | 50 | 57 |
| Garage locations and entrances | 23 and 6 | 23 and 6 |
| Approximate locations | 15 at 14 areas | 8 at 8 areas |
| **Total visitor parking pins** | **628** | **628** |

Alpe Cimbra has both outlined parking and an approximate marker. The [four areas without a supported parking location](../area-parking/README.md#four-areas-without-a-pin) are outside this review.

## Positioning and evidence

Each outline covers an interior section of a parking area. It makes no promise about the full extent of snow removal, permitted hours, the entrance or the availability of a specific space. Seasonal closures and signs take precedence.

| Location | Movement | Inside edge | Evidence and limits |
| --- | ---: | ---: | --- |
| Kvitfjell · Vestsiden Skitorget | Unchanged | 5.9 m | [Operator parking information](https://www.alpinco.com/no/kvitfjell/parkering), a historical snow image and Kartverket identify the east bank. The loop and building frontage are excluded. |
| Eaglecrest · Main lot | 86.9 m | 2.8 m | The USGS image shows a parked row beside the median. Three winter scenes show the parallel strips. The [state contract](https://aws.state.ak.us/OnlinePublicNotices/Notices/Attachment.aspx?id=124043) covers the road approach. |
| Baldy · Day parking | Unchanged | 6.7 m | The [village plan](https://baldyresort.com/wp-content/uploads/2025/11/baldy-village-map.webp) and winter views support a section on the gravel east of Mount Baldy Road. |
| Mount Cain · Main lot | Unchanged | 1.6 m | The [parking diagram](https://www.mountcain.com/wp-content/uploads/2026/11/parking-lot-map-980x385-1.jpg) separates public, staff and long-vehicle spaces. Only the central part of the downhill row is shown. [Plowing varies](https://www.mountcain.com/opening-update-closed-dec-19-20-friday-decision-for-dec-21-23-parking-hill-access/). |
| Alpe Cimbra · Fiorentini Coston | Unchanged | 4.1 m | [Veneto’s 2024 orthophoto](https://idt2.regione.veneto.it/ortofoto-agea-2024/) and the winter plan locate the widened bank. The small structure, lower road and entrance turn are excluded. |
| Murray Ridge · Day lodge | 36.5 m | 2.7 m | The [operator’s winter photograph](https://images.squarespace-cdn.com/content/v1/585331e89f7456e64f22ade9/1677279149821-TWUEW84SFLMLUXHOGQX6/For+canva+add.jpg) places cars between the lodge and snowbank. The provincial plan confirms parking on the east and south sides. The row position is an estimate from those landmarks. |
| Williams Lake · Bull Mountain | Unchanged | 6.1 m | The [club plans](https://wlnordic.ca/trails), terrain and winter scenes support a section east of the driveway and north of the trail crossing. The plans predate the new lodge. |

**Clearance measures the shortest distance from a pin to the edge of its partial outline.** Five original pins and all seven final pins fall inside these sections. The median final clearance is 4.1 m. Eaglecrest and Murray Ridge started 70.4 m and 25.5 m outside their respective sections. A negative value in `oldMarginM` indicates an old pin outside the new section. Movement measures the distance between two marker positions. Independent surveyed positions were unavailable, so GPS error remains unknown. Approximate locations have blank clearance fields.

The [location table](locations.csv) records the original and final coordinates, movement, sector, observation, winter dates, scene links and next check. The batch files preserve the original pin, selected image pixels, image metadata and evidence checksums. Plans and photographs establish use, while georeferenced government imagery or mapping supplies the outline vertices.

We compared two or three winter dates per location. Of the 42 Copernicus Sentinel-2 views, 40 are from January through March 2026. At Plain Valley two January 2025 views provide a snowier comparison. The [visible bands have 10 m pixels](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/S2L2A.html). They help distinguish broad snow patterns, but shadows, snow glare and mixed surfaces limit what can be inferred about individual rows. A dark patch alone cannot establish plowing. The 14 [Wayback dates identify imagery releases](https://www.esri.com/arcgis-blog/products/arcgis-living-atlas/imagery/wayback-with-world-imagery-metadata). Different releases or crops can share a flight. Historical British Columbia imagery from 1995–2004 helps anchor stable clearings. Natural Resources Canada terrain shading shows the grade and adjacent roads at Island Lake and Williams Lake.

## Remaining checks

| Approximate marker | Movement | Evidence still needed |
| --- | ---: | --- |
| [Silverton Mountain](https://silvertonmountain.com/town/directions/) | Unchanged | A signed boundary between visitor parking and the bus turnaround. |
| [Whitecap](https://whitecapresort.com/images//WhitecapMountains-Big.pdf) | Unchanged | Winter traffic arrows or a photo showing which grass strips near rentals are used for parking. |
| [Shames](https://mymountaincoop.ca/shames-mountain/getting-here/overnight-parking-policy/) | Unchanged | The plowed edge beside the lower lot divider and the designated overnight row. |
| [Asessippi](https://asessippi.com/wp-content/uploads/2025/11/Asessippi-Trail-Map-Informational-2025-26-Compressed.pdf) | 29.3 m | A bus plan for the apron north of the lodge. Cars are visible farther south in several views. |
| [Fondo Piccolo](https://www.viaggiapiccoli.com/folgaria-in-camper/) | 39.7 m | A post-construction view separating the car rows, camper pitches and ski bus. The new pin avoids the diagonal lane. |
| [Brides-les-Bains](https://www.brides-les-bains.com/wp-content/uploads/2017/12/plan-de-ville-Brides-les-Bains.pdf) | 7.5 m | A winter sign identifying public bays near the Olympe shuttle stop. The new pin is on the tree side by a car. |
| [Island Lake](https://www.islandlakelodge.com/directions) | Unchanged | A geotagged winter pickup sign or operator coordinates for the fork between two clearings. |
| [Plain Valley](https://www.skiplain.com/post/groomer-s-report-friday-2-23-24) | Unchanged | A winter image separating parking south of the roof from the storage drive. |

## Search coverage

The search directory contains 598 resorts and 46,301 features. Of those features, 40,962 have map positions and 5,339 are listings. All 2,185 visitor pins and 2,676 visitor destinations remain searchable. Visitor parking accounts for 628 of the 633 mapped parking results. An additional 453 parking results are listings. Try **Vestsiden Skitorget parking**, **Fiorentini Coston parking** or **Murray Ridge lodge parking**.

## Review and replay

Run from the repository root with the [working cache](../README.md) and staged assets. Add `--write` to the first command to regenerate the data and CSVs.

```sh
export SKI_ASSETS_ROOT="$PWD/.cache/ski-status-nas/assets"
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_parking_report.py --snow
npm run test:ski-terrain
npx --no-install vitest run src/test/skiResortPlaces.test.ts src/test/skiStatusRoadApproaches.test.ts
```

Open `.cache/ski-status-facilities/parking-snow.html`. Filter by moved pins, partial sections or remaining checks. The image menu switches between 103 georeferenced views. Hide the markers to inspect the ground. **Saved plans and photos** opens the local PDFs and photos where available. The [viewer generator](../../../scripts/visitor_parking_report.py) still reconstructs the earlier 44 locations with `--winter` and the original 65 without either flag.

The four batch manifests and the combined local manifest `.cache/ski-status-nas/assets/manifests/20261224T194950Z.json` cover 152 verified files. These include 103 map, imagery and terrain views, 15 PDFs, six photos or diagrams and 28 web references. Eight existing trail map records are included. The network archive copy is pending.
