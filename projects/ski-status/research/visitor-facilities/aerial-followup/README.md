# A second look at 86 visitor locations

December 18, 2026 · [Seven batches](batches.csv) · [63 areas](coverage.csv) · [86 locations](locations.csv) · [25 next checks](queue.csv) · [Review decisions](review.json)

**58 pins matched visible features and three moved.** Another 16 have support only for the surrounding site and nine sit on a boundary, apron or adjoining feature. The [position review](../precision-review/README.md) subsequently covered the 25 listed here at 22 resorts. Its [current queue](../precision-review/queue.csv) contains 16 locations. No original conflict remains unexplained. This is a targeted review of the [previous four conflicts and 82 inconclusive locations](../aerial-expansion/review.csv). It does not repeat the 268 earlier edge checks.

The visitor inventory still covers **412 of 412 areas with map references**, with 1,693 search entries, 1,508 visitor pins, 183 lot outlines and eight approximate parking points. This measures areas with at least one destination. There is no complete inventory of every facility against which to measure recall.

## Batch results

The first 45 areas follow published downhill or combined acreage, descending, with ties by ID. The other 18 follow by ID. The unit is one location per area. The 86 include 82 visitor pins and four separate primary markers. Eight of the visitor pins double as primary markers. The 13 parking outlines are unchanged.

| Batch | First area | Areas | Checked | Aligned | Moved | Site only | Edge | Further checks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Whistler Blackcomb | 10 | 14 | 11 | 1 | 2 | 0 | 2 |
| 2 | Snowbird | 10 | 14 | 8 | 1 | 2 | 3 | 5 |
| 3 | The Remarkables | 10 | 11 | 7 | 0 | 2 | 2 | 4 |
| 4 | Boyne Mountain | 10 | 13 | 9 | 0 | 3 | 1 | 4 |
| 5 | Mt Seymour | 10 | 18 | 13 | 0 | 3 | 2 | 5 |
| 6 | Cervino Ski Paradise | 10 | 13 | 7 | 1 | 4 | 1 | 5 |
| 7 | Thyon | 3 | 3 | 3 | 0 | 0 | 0 | 0 |
| **Total** | | **63** | **86** | **58** | **3** | **16** | **9** | **25** |

At the end of this second review, the original 1,592 observations across 391 areas comprised 1,293 aligned, 277 edge, 16 site only, five corrected and one retired. The 1,476 active visitor pins in those areas account for 1,202 aligned, 254 edge, 16 site only and four corrected. The [separate 21-area review](../aerial-review/README.md) uses different measures.

## Four original conflicts

- **Big White**. The alternate Esri Clarity mosaic shows a square roof within the existing Black Forest Day Lodge footprint. The [resort’s dining directory](https://www.bigwhite.com/explore/food-dining/restaurants-food-trucks-market/vista-black-forest-day-lodge) and [village plan](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Accommodation.pdf) agree on the location. The adjoining parking surface is also visible.
- **Niseko**. Moved the [old pin](https://www.openstreetmap.org/node/1957047107) **62.9 m** from grass to the [building across the car park](https://www.openstreetmap.org/way/194743392). The [Annupuri plan](https://annupuri.info/en/gelande/img/gelande_map_en.pdf) draws a separate barbecue building opposite Iroha. [GSI photography](https://maps.gsi.go.jp/#18/42.8491411/140.6415047/&base=seamlessphoto&ls=seamlessphoto&disp=1) resolves the separate roof. One named listing falls inside it, 6.6 m from the center. Another listing is 130.3 m away on the hotel side. The [operator](https://www.chuo-bus.co.jp/mokumokutei/) associates the business with the hotel. The plan and visible roof support the separate building. The entrance remains unverified.
- **Killington**. June 2023 NAIP and two [Vermont imagery series](https://vcgi.vermont.gov/data-and-programs/imagery-program) show the small structure between the lift and Bear Mountain lodge. [Waffle Cabin](https://www.wafflecabin.com/vt/killington-resort/) lists Bear Mountain. The August 2025 view alone was misleading. Seasonal operation requires a separate check.
- **Bruson view at Le Châble**. The pin is inside a narrow [one-story structure](https://www.openstreetmap.org/way/548725958) alongside the parking row. A closer Swiss image separates its roof and shadow from the paving. [Verbier tourism](https://www.verbier.ch/offices-du-tourisme/) lists Place de Curala. The kiosk position is supported, while the counter and door remain unverified.

## Two more corrections from the inconclusive group

| Resort | Change | Evidence |
| --- | --- | --- |
| Vail | Moved **3,113.4 m** from the [valley center](https://www.openstreetmap.org/way/702165157) to the [mountaintop yurt](https://www.openstreetmap.org/way/89626060). | [Walking Mountains](https://www.walkingmountains.org/locations/nature-discovery-center-vail/) specifies the top of Eagle Bahn. The named circular building and September 2023 roof agree. A nearby valley yurt was a misleading visual match. |
| Plain Valley | Moved **62.6 m** from [trees beside the parking lot](https://www.openstreetmap.org/node/4233521499) to the [commercial building](https://www.openstreetmap.org/way/1297258380) at 19115 Chiwawa Loop Road. | The [operator address](https://www.mtsprings.com/contact/), building address and lodge listing match. The listing is 20.2 m from the building marker. The 2021 and 2023 surveys show the building north of the lot. The property has multiple buildings. Check the reception door locally. |

All three moves use a point inside the mapped building. The earlier name matches, positions and imagery remain available in the historical files. The two new OSM lookups carry their own timestamps on the affected pins. No arrival destinations, lot polygons, primary markers or ski terrain changed.

## Accuracy and limitations

- **Nine roof observations**. Median distance from the current pin to the selected roof center was **1.6 m**. The nearest-rank 90th percentile and maximum were **2.9 m**. These are selected small, identifiable roofs, including the corrected Vail yurt. The sample is too small and selective to estimate accuracy across resorts. The reviewer saw marker overlays before making picks on unmarked crops. Tree cover, parallax, image age and the choice of roof center affect the measurements. Movement distances are separate.
- **35 named listings at 34 locations**. Median separation was **13.6 m**, p90 **37.3 m**, maximum **130.3 m**. Both Niseko listings are included. Listings can point to a shared address, booking desk or different entrance. These distances measure agreement between records. They are unsuitable for estimating ground truth. Building copies from OSM are excluded from the listing sample.
- **Official plans and terrain**. Site checks retain ambiguity. Boyne Mountain’s [symbol 14](https://www.boynemountain.com/mountain-maps) lies between Victor and Hemlock. The pin is 39.4 m and 52.7 m from those mapped runs on opposite sides, but tree cover obscures the roof. At [Black Jack](https://www.skiblackjack.ca/s/Black-Jack-Ski-Club-Full-Network-2022.pdf), the full-page geographic PDF locates the center of Johan’s Cabin symbol 34.1 m from the pin. The symbol is about 69 m wide. The position supports the junction only. The geographic check interpolates the four embedded control points at the symbol center. It does not assign GPS positions from illustrated mountain maps.
- **Parking**. Ten outlines agree with a visible surface. Two need an entrance or perimeter check. The [Torrent garage](https://www.openstreetmap.org/way/1094305737) is underground. The location is supported at site level. A surface photo cannot verify the ramp or underground limits.

The [ledger](locations.csv) has start and end coordinates, source links, capture dates where known, measurements and next checks. Blank distances mean no measurement. Longitude comes first. Distances use the project’s local latitude scale. Roof pixels in [review.json](review.json) are in the selected full 900 × 900 crop from its top left. Trail reference arrays give distance, east and north offsets in meters to the closest segment.

## Inputs and replay

All 30 U.S. locations were checked in a second USDA NAIP survey year through [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip). The second images are older. Earlier surveys sometimes reveal roofs covered by shadow, foliage or snow in a newer photo. The [image inventory](imagery.json) records capture dates, ground sampling distances, SHA-256 checksums and URLs. Other sources are live views and can change. A layer name or year range does not establish an individual photograph’s date.

Source codes in the decisions identify the best view for each check. US selects the alternate NAIP crop, original retains the first survey, and Vail uses the existing mountaintop crop. ES and CL are [Esri World Imagery](https://www.arcgis.com/home/item.html?id=2a060171c43e44888911e0d89145fd0c) and [Clarity](https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer), with credit to Esri, Maxar, Earthstar Geographics and GIS contributors. JP, CH and AT use [GSI Japan](https://maps.gsi.go.jp/development/ichiran.html), [swisstopo](https://www.swisstopo.admin.ch/en/orthoimage-swissimage) and [basemap.at](https://basemap.at/). Numeric suffixes give the zoom. FI uses National Land Survey of Finland orthophotos [via Kapsi](https://kartat.kapsi.fi/), ON uses [Ontario imagery](https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_Imagery/Ontario_Imagery_Web_Map_Service/MapServer) and VT uses [Vermont VCGI](https://vcgi.vermont.gov/data-and-programs/imagery-program). Live imagery is linked only.

Location data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The [comparison file](comparison.json) retains source IDs, providers and licenses for selected [Overture Maps](https://docs.overturemaps.org/examples/overture-tiles/) features from the [December 16 release](https://docs.overturemaps.org/blog/2026/12/16/release-notes/). See [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/), [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), [CC0](https://creativecommons.org/publicdomain/zero/1.0/) and [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Positions from business listings are comparison evidence only.

Restore the [first-pass inputs](../aerial-expansion/README.md#reproduce-or-continue) and the 30 crops to `.cache/ski-status-facilities/aerial-followup/<area>/<alternate>.jpg`. Match the keys in [imagery.json](imagery.json) to the local asset manifest `.cache/ski-status-nas/assets/manifests/20261219T062137Z.json` by digest.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_checks.py
python3 -B projects/ski-status/scripts/visitor_expansion_report.py
```

The first command validates the original and current decisions, including replacement identities, image hashes and batch order. Use `--write` to regenerate the published files after reviewing a change. The second prints the measurements. The last builds both local reports. Open `.cache/ski-status-facilities/aerial-followup.html` alongside the image folders. Filter by group, original conflicts or remaining checks. Live imagery opens only when a source link is selected.
