# Parking across ski areas with map references

December 24, 2026 · [31 batches](batches.csv) · [306 area decisions](areas.csv) · [334 parking positions](locations.csv) · [Inventory after this review](current.csv)

The [subsequent position review](../parking-precision/README.md) revisited 65 of these locations. This page preserves the initial positions and totals for comparison. Compare the [revised coordinates](../parking-precision/locations.csv) with the [current inventory](../parking-snow/current.csv).

**408 of 412 areas now have a mapped parking destination (99.0%), up from 106 (25.7%).** The review added 334 locations at 302 areas. Of the 100 largest areas in this queue, 99 gained parking. Four areas remain open for follow-up.

An area counts once if it has at least one mapped parking destination. Other bases at that resort may still lack parking. The separate [84-base study](../parking-access/README.md) remains at 81 bases with parking. The new work preserves the existing pins, approach junctions and access restrictions.

## Largest areas first

The [previous inventory](../parking-access/current.csv) identified 306 areas with zero parking pins. The first 232 had recorded skiable acreage. We sorted those by descending acreage, then sorted the other 74 by reported lift count, using area ID to break ties. The [batch log](../../data-quality-log.md) records groups 01–31 as batches 319–349, ten areas per batch and six in the last.

| Review order | Areas with new parking | New pins | Lot outlines | Garage sites | Approximate sites |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1–100 | 99 / 100 | 117 | 96 | 6 | 15 |
| 101–200 | 99 / 100 | 112 | 92 | 1 | 19 |
| 201–232 | 31 / 32 | 31 | 22 | 1 | 8 |
| 233–306 | 73 / 74 | 74 | 49 | 7 | 18 |
| **Total** | **302 / 306** | **334** | **259** | **15** | **60** |

The 334 entries span 317 area and sector combinations. Some locations share a general base label. Each row in [locations.csv](locations.csv) includes the sector, coordinates, evidence link, observation and aerial view. Use [areas.csv](areas.csv) for the full set of supporting sources, including cases with no new pin. The [batch totals](batches.csv) include cumulative coverage, outline margins, counts of comparable references and areas without an archived guide.

**Updated in batch 350.** A [December announcement](https://redrivernm.net/article-archive/enchanted-forest-will-open-after-all-beloved-winter-tradition-returns) and the [operator’s winter notice](https://www.enchantedforestxc.com/) supersede the initial closure report for Enchanted Forest XC. The [trail map](https://www.enchantedforestxc.com/trail-map), [mapped parking point](https://www.openstreetmap.org/node/144366094), July 2024 USDA imagery and a closer Esri view agree on the apron east of the Day Lodge. The pin is approximate. Check opening conditions before visiting. The counts here and in group 29 include this correction. The original decision is preserved in the log and snapshot.

## Four areas without a pin

| Rank | Area | What would resolve it |
| ---: | --- | --- |
| 6 | Corralco | The [2026 plan](https://corralco.com/wp-content/uploads/2026/06/Mapa-de-Pistas_2026_OK_02.pdf) and [reservation page](https://recarga.corralco.com/estacionamientos_1600/) support parking at Cafetería 1600. A plowing diagram or winter photo needs to separate visitor spaces from bare volcanic ground and equipment. |
| 101 | Eagle Point | The operator [announced a 2026–27 closure following the Cottonwood Fire](https://www.eaglepointresort.com/eagle-point-resort-announces-2026-27-winter-season-closure-following-cottonwood-fire/). Recheck the Skyline Lodge approach and parking plan when the resort reopens. |
| 232 | Nutt Hill | The [winter plan](https://cdn.shopify.com/s/files/1/0676/5402/5379/files/Nutt_Hill_MapRendering_11.03.25.pdf?v=1762269512) identifies the chalet and tow. A winter arrival plan or signed visitor lot is needed before using the adjacent clearing or field. |
| 298 | Mike Wiegele Helicopter Skiing | A winter check-in plan for [Blue River](https://www.wiegele.com/properties/blue-river-resort) needs to distinguish guest spaces from helicopter and service areas. |

## Position checks

We matched visitor parking plans, trail or village maps and arrival directions to buildings, road bends, islands, parking rows and other landmarks in aerial views. We used the plan for the intended use and the geographic evidence for the position. Aerial appearance alone cannot establish winter access, fees, reservations or operating dates. Check current operator rules and local signs before arrival.

- **259 lot outlines** use mapped parking geometry. All 259 pins are inside their section. The shortest distance to the mapped edge (`marginM`) ranges from 1.8 to 98.8 m, with a median of 25.0 m. We rechecked the 13 under 10 m against imagery. Garnet Hill Lodge (1.8 m) and Tschiertschen (4.4 m) have the least clearance.
- **15 garage sites** identify the structure. None of the new pins establishes a vehicle entrance or barrier.
- **60 approximate sites** include 44 picked on georeferenced imagery (`site`) and 16 based on mapped parking features with uncertain usable limits (`area`). The app labels both as approximate and omits outlines for them.

### Published destinations

Ten operator or tourism markers identify the parking destination itself. The median separation from our pins is **15.6 m** using unrounded distances, with five under 10 m. Of the six with mapped outlines, four published markers fall inside. Negative reference margins indicate a published marker outside the selected section. The sample is small and selected by source availability. These offsets measure agreement between sources. Neither the offsets nor the distance to an outline establishes GPS accuracy for the full inventory.

| Published marker | Offset | Interpretation |
| --- | ---: | --- |
| [Curala P3, Le Châble](https://www.verbier.ch/pratique/shop-magasins-et-boutique/parking-de-curala-le-chable-fr-2793482/) | 4.4 m | Approximate parking area |
| [Park City Main Lot](https://www.parkcitymountain.com/explore-the-resort/about-the-resort/getting-here.aspx) | 6.1 m | Inside the lot |
| [Rüfiplatz, Lech](https://www.lechzuers.com/en/arriving/car) | 6.8 m | Garage location |
| [Rochebrune, Megève](https://www.megeve-tourisme.fr/commerce-service/parking-aerien-de-rochebrune/) | 7.9 m | Surface parking by the garage |
| [River Run Gondola, Keystone](https://www.keystoneresort.com/explore-the-resort/about-the-resort/getting-here.aspx) | 9.8 m | Inside the lot |
| [Andermatt station P1 and P2](https://www.andermatt-sedrun-disentis.ch/en/service-providers/andermatt-center) | 21.3 m | Shared marker inside the lot |
| [Andalo–Doss Pelà](https://www.paganella.net/en/parking-andalo-doss-pela-gondola) | 31.2 m | Inside the lot |
| [Gemsstock, Andermatt](https://www.andermatt-sedrun-disentis.ch/andermatt/en/service-providers/gemsstock-parking) | 34.3 m | Adjacent paved area, 18.0 m outside the selected section |
| [Nebelhornbahn A, Oberstdorf](https://www.ok-bergbahnen.com/en/info-service/anreise-parken/) | 47.9 m | 1.2 m beyond the outline |
| [Mountain Railways, Disentis](https://www.andermatt-sedrun-disentis.ch/andermatt/en/service-providers/parkhaus-talstation-disentis) | 70.9 m | Operator point by the road. The pin marks the approximate garage roof. A private access tag conflicts with published visitor rates. |

The [reference file](references.json) records four other offsets. We excluded these from the ten-marker statistic because they describe different targets.

- [Enchanted Forest Day Lodge address](https://www.enchantedforestxc.com/) at 35.2 m
- [Crested Butte street address](https://www.skicb.com/explore-the-resort/about-the-resort/getting-here.aspx) at 58.8 m
- [L’Hortell overnight section](https://www.ordinoarcalis.com/en/resort/how-to-arrive-park) at 2.7 m
- [Combined rail and garage terminal in Täsch](https://www.matterhorngotthardbahn.ch/en/stories/parking-matterhorn-terminal-taesch) at 93.5 m

A blank offset means the review found no comparable coordinates.

## Evidence limits

Every pin has a checked aerial view. We used 318 Esri World Imagery views, 12 from the Geospatial Information Authority of Japan and four Esri Clarity views. Five additional overviews cover the four deferred areas and the initial Enchanted Forest review. The check date records when we reviewed a location. Image dates and map editions vary. Of the 106 trail maps included in the archive, 59 are undated. Some older plans are the best available spatial references.

At 293 areas we archived at least one guide, plan or other supporting source alongside the aerial. Sixteen individual links rely on previously recorded seasonal access sources. The replay checks their names and URLs against the seasonal files. Three of those areas also have a separately archived map in this review. Filter `archivedSources` to zero in [areas.csv](areas.csv) to find the 13 areas where the guide is link-only in these batches.

- Prioritize a replacement for the [2024–25 Mt Holiday map](https://mt-holiday.com/wp-content/uploads/2024/10/24-25-Mt-Holiday-Trail-Map.pdf). The earlier link could not be retrieved again. The [Bridger Bowl plan](https://bridgerbowl.com/pdfs/mountain/parkingLotMap.pdf) is indexed separately in the older inventory.
- Additional guides for the link-only areas include [China Peak](https://shop.skichinapeak.com/additional-items), [Gore](https://goremountain.com/parking-information/), [Whiteface](https://whiteface.com/mountain/free-parking-shuttle/), [Nendaz](https://www.nendaz.ch/fr/P74899/parking-des-ecluses) and [Veysonnaz](https://www.veysonnaz.ch/fr/P75351/parking-des-grangettes).
- At Mount Baldy Ski Area and Mount Kato, the named source for the parking feature is OpenStreetMap. The winter maps provide base context. A detailed arrival plan would strengthen those two records.

## Search coverage

The visitor inventory grew from 1,849 to **2,183 pins** and from 2,340 to **2,674 destinations**. The 628 parking pins include 520 outlined sections, 20 garage locations, six previously mapped entrances and 82 approximate sites. All other visitor categories are unchanged.

The full directory covers **598 resorts and 46,299 features**. Of the features, 40,960 have a mapped position and 5,339 are listings. Search now returns 633 mapped parking results and 453 parking listings across all sources. This includes seasonal access records outside the visitor layer. Existing listings can merge with a new location of the same name. All 334 new pins resolve by area, feature name and place index.

## Reproduction and archive

The [first batch](batch-01.json) through [last batch](batch-31.json) contain source keys scoped to each area, geometry or image samples, observations and follow-ups. The [replay](../../../scripts/visitor_area_parking.py) checks the original queue, archived bytes, aerial bounds, geographic features, sample pixels and published coordinates. Run from the repository root with the [working cache](../README.md) and staged assets. Add `--write` to the first command to regenerate the inventory and reports.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
npm run test:ski-terrain
npx --no-install vitest run src/test/skiResortPlaces.test.ts src/test/skiStatusRoadApproaches.test.ts
```

The combined local manifest at `.cache/ski-status-nas/assets/manifests/20261224T094232Z.json` indexes 724 files, including 339 aerials, 258 visitor references, 106 trail maps, 15 plans and six geography extracts. File lengths and hashes matched. The NAS copy is pending.

Geography © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Aerial sources include [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9), Esri Clarity and [GSI Japan](https://maps.gsi.go.jp/). The individual image links and checksums are in [locations.csv](locations.csv) and the batch records.
