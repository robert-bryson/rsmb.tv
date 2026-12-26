# Parking positions and winter access

December 24, 2026 · [Batches](batches.csv) · [Positions and sources](locations.csv) · [Garage approaches](approaches.csv) · [Remaining checks](followups.csv) · [Inventory after this review](current.csv)

The [subsequent winter review](../winter-parking/README.md) checked the 44 approximate sites in this inventory. It left [15 approximate sites](../winter-parking/followups.csv). See [current parking by area](../parking-snow/areas.csv) for the latest counts.

**The review identified a lot, a partial section or a garage at 38 of 60 approximate locations.** The other 22 remained approximate at this stage. We moved 28 pins and added two searchable access points. Parking coverage remains **408 of 412** areas with map references (99.0%). An area counts once even if it has multiple bases.

| Visitor parking across all 412 areas | [Before](../area-parking/current.csv) | [After](current.csv) |
| --- | ---: | ---: |
| Outlined lots or sections | 520 | 555 |
| Garage sites | 20 | 23 |
| Garage entrances | 6 | 6 |
| Approximate sites | 82 | 44 |
| **Parking pins** | **628** | **628** |

The 44 include 22 earlier approximate sites outside the [306-area survey](../area-parking/README.md). That survey's 334 parking pins now comprise 294 lots or sections, 18 garages and 22 approximate sites. The [four areas without parking](../area-parking/README.md#four-areas-without-a-pin) and the [84-base study](../parking-access/README.md) have separate coverage measures.

## Seven batches, largest first

We selected all 60 approximate sites in the [original positions](../area-parking/locations.csv) and every published comparison at least 20 m from a pin. Eight comparisons met this review threshold and three were already in the 60. That gave 65 locations at 65 ski areas. The first 42 had skiable acreage, from 3,706.6 acres at Les 7 Laux to 30 at Paul Bunyan. We then used lift count and area ID for the other 23. Their acreage remains unknown.

| Batch | First and last areas | Reviewed | Moved | New mapped lots | New aerial sections | Garage confirmations | Still approximate out of 60 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 351 | Les 7 Laux to Solitude | 10 | 6 | 4 | 6 | 0 | 50 |
| 352 | Brighton to Pico | 10 | 3 | 1 | 4 | 1 | 44 |
| 353 | Mt. Abram to Nub's Nob | 10 | 3 | 0 | 6 | 0 | 38 |
| 354 | Hafjell to Cuchara | 10 | 5 | 2 | 2 | 0 | 34 |
| 355 | Boston Mills to Bruson | 10 | 1 | 0 | 2 | 1 | 31 |
| 356 | Mt. T to Kenora | 10 | 5 | 2 | 3 | 1 | 25 |
| 357 | Plain Valley to Zürs | 5 | 5 | 1 | 2 | 0 | 22 |
| **Total** | | **65** | **28** | **10** | **25** | **3** | **22** |

The [batch log](../../data-quality-log.md) gives individual decisions. In [locations.csv](locations.csv), `method` distinguishes mapped geometry, a traced section, a garage, a retained position and an approximate site. The original codes `area` and `site` both mean approximate. Each record includes a sector, the old and new coordinates, the source for visitor use and links to the imagery. Dates under `captured` are flight dates. A different crop can show the same underlying flight.

## Largest pin movements

We compared winter directions and parking plans with road junctions, individual rows, building footprints and terrain. The three largest shifts were at these locations.

| Location | Movement | Evidence |
| --- | ---: | --- |
| [High Point](https://www.xcskihighpoint.com/directions) | 194.2 m | From the lodge to the [upper public lot](https://www.openstreetmap.org/way/1479945784) west of Park Road. The operator reserves lodge-front spaces for accessible parking. Check the [trail report](https://www.xcskihighpoint.com/trail-report) for opening status. |
| [Bogus Basin](https://media.bogusbasin.org/uploads/2025/11/24193534/RGB_ParkingLotMap_2025.pdf) | 134.9 m | From a narrow wooded connection to the lower bend of the parking rows by Bogus Creek Lodge. |
| [Discovery](https://www.skidiscovery.com/wp-content/uploads/2017/11/Frontside_map-2_LG.jpg) | 116.2 m | From the upper approach to the visible southwest parking terrace. We used the archived frontside map. The trail map landing page could not be retrieved again. |

Of the 28 moves, 15 ended inside new outlines and 13 improved an approximate marker. The median move was 28.3 m. The garage confirmations cover [Aspen's Rio Grande Parking Plaza](https://www.aspen.gov/1678/Rio-Grande-Parking-Garage), [Disentis](https://www.andermatt-sedrun-disentis.ch/andermatt/en/service-providers/parkhaus-talstation-disentis) and [Mt. T Base Plaza](https://tanigawadake-joch.com/access/). At Mt. T the operator identifies floors 1–5 for indoor parking. A garage pin identifies the structure. Follow signs to the entrance.

### Measuring placement

* **Outline clearance.** The 10 new outlines use OpenStreetMap geometry. The outlines at June Mountain and Hafjell exclude three mapped islands. The other 25 trace only visible parking on dated USDA NAIP imagery. Each selected pin lies inside its section. Ten former positions fell outside the selected outlines. For these 35 sites, median signed clearance rose from 10.0 to 14.3 m. Minimum final clearance was 2.5 m. A negative value means outside the selected surface or in a hole. An old point outside a partial section may still have been in the larger lot.
* **Published coordinates.** Of 14 prior comparisons, 10 explicitly targeted parking. Their median distance remains 15.6 m, ranging from 4.4 to 70.9 m. The two addresses, one terminal and one section use different targets and are excluded from that median. We retained the original references so that independent evidence remains comparable.
* **Limits.** Movement measures how much a pin changed. Clearance measures containment. Neither establishes GPS error. Parking rows and the selected point can come from the same image. Imagery alone cannot establish seasonal rights, plowing, restrictions or whether a lot is open today.

### Eight discrepancies of at least 20 m

| Published target | Prior gap | Current gap | Decision |
| --- | ---: | ---: | --- |
| [Täsch terminal](https://www.matterhorngotthardbahn.ch/en/stories/parking-matterhorn-terminal-taesch) | 93.5 m | 93.5 m | The [garage directory](https://www.parking.ch/de/parkings/taesch/parkhaus-matterhorn) is 2.5 m from the garage pin. The separate inbound junction is 5.3 m from the terminal reference. |
| [Disentis garage](https://www.andermatt-sedrun-disentis.ch/andermatt/en/service-providers/parkhaus-talstation-disentis) | 70.9 m | 70.9 m | The [garage directory](https://www.parking.ch/it/parkings/disentis-must-r/parkhaus-talstation-disentis-must-r) is 3.9 m from the garage pin. The Via Acletta junction is 28.5 m from the operator point. |
| [Crested Butte street address](https://www.skicb.com/explore-the-resort/about-the-resort/getting-here.aspx) | 58.8 m | 30.4 m | Moved onto the open portion of [Main Lot](https://www.parkcrestedbutte.com/crestedbuttemountainresort), clear of the roof. |
| [Nebelhornbahn parking A](https://www.parken-ok.com/) | 47.9 m | 47.9 m | Reference beside the western access aisle, 1.2 m beyond the outline. Kept the pin on the broader bank. |
| [Enchanted Forest address](https://www.enchantedforestxc.com/) | 35.2 m | 35.2 m | The address is at the Day Lodge. The [ski map](https://static.wixstatic.com/media/dce917_28be88a14e2d4111ab9e752d80bf3242~mv2.webp) places parking east of it. |
| [Gemsstock outdoor parking](https://www.andermatt-sedrun-disentis.ch/andermatt/en/service-providers/gemsstock-parking) | 34.3 m | 34.3 m | The waypoint lands on a [service building](https://www.openstreetmap.org/way/39858256), 18 m outside the selected bank. |
| [Andalo gondola](https://www.paganella.net/en/parking-andalo-doss-pela-gondola) | 31.2 m | 31.2 m | Both points are in the same bank. The operator point sits 5.3 m inside the edge. |
| [Andermatt station P1/P2](https://www.andermatt-sedrun-disentis.ch/en/service-providers/andermatt-center) | 21.3 m | 21.3 m | Both points lie in the same eastern bank on the [winter plan](https://images.contenthub.dev/u5sjtnkypgsp/f7669c31a24cb08668033bec0b599771/2022-11-PARKING-ANDERMATT-WINTER-2023-A4.pdf). |

The [two approach records](approaches.csv) link the garage and junction in both directions on the map. They identify the road connection. Barrier positions remain unverified. Disentis publishes visitor rates while the [mapped garage](https://www.openstreetmap.org/way/1239707590) has a private access tag. Check posted terms before driving in.

## Where better evidence would help

[Follow-ups](followups.csv) lists 22 approximate locations and the separate Disentis access question. Start with these larger areas.

* **Megève, 800.6 acres.** The [surface parking listing](https://www.megeve-tourisme.fr/commerce-service/parking-aerien-de-rochebrune/) and [2026 town brochure](https://mairie.megeve.fr/wp-content/uploads/2026/02/2510_Parking_brochure_148x210_HD.pdf) leave the boundary with the garage lanes unclear.
* **Kvitfjell, 768 acres.** The [Vestsiden directions](https://www.alpinco.com/no/kvitfjell/parkering) identify Skitorget. A winter view of the divided apron could settle which edges serve day visitors.
* **Eaglecrest, 640 acres.** The [Juneau project narrative](https://juneau.org/wp-content/uploads/2024/02/Attachment-A-APP_USE23-09.pdf) gives overall parking capacity. The [regional aerial](https://juneaunature.discoverysoutheast.org/wp-content/uploads/2018/11/geopdf_eaglecrestaerial.pdf) cannot separate winter rows from Fish Creek Road.
* **Baldy Mountain Resort, 600 acres.** The [village plan](https://baldyresort.com/wp-content/uploads/2025/11/baldy-village-map.webp) supports day parking south of the lodge. The downhill plow line is still unclear.

## Search coverage

Search covers 598 resorts and **46,301 features**. Of those, 40,962 have a position and 5,339 are listings. All 2,185 visitor pins and their 2,676 destinations remain searchable. The two new junctions bring visitor Access entries to 155. Parking has 628 visitor pins. Across the full directory, including seasonal access records, 633 parking results have positions and 453 are listings. Try **Matterhorn Terminal Täsch garage approach** or **Disentis valley station garage approach**.

## Reproduction and evidence

The [replay](../../../scripts/visitor_parking_precision.py) runs after the original area survey and checks image bounds and hashes, source coordinates, traced vertices, parking outlines and garage connections. Use the [working cache](../README.md) and the local asset library from the repository root. Add `--write` to the first command to regenerate data and reports.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_parking_report.py
npm run test:ski-terrain
npx --no-install vitest run src/test/skiResortPlaces.test.ts src/test/skiStatusRoadApproaches.test.ts
```

The [viewer generator](../../../scripts/visitor_parking_report.py) writes `.cache/ski-status-facilities/parking-precision.html`. It loads 170 archived views from local files. Switch between the original and revised images, hide markers or select the largest moves and published gaps. Colours show the original and current pin, the published reference and, where available, the garage directory and approach.

The [first](batch-01.json) through [seventh](batch-07.json) batch inputs reference separate evidence manifests. The combined local manifest `.cache/ski-status-nas/assets/manifests/20261224T180423Z.json` covers 317 files, including original evidence and three supplementary planning documents. Of 29 indexed trail maps, 22 lack an edition. No new icon files were needed. The NAS copy is pending.

Batch 351 originally recorded the processing date for Crested Butte’s NAIP item. The saved review now uses its flight date, September 25, 2023. The original checkpoint is intact. The final archive includes the corrected metadata. Coordinates and image bytes were unchanged by this correction.
