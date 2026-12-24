# Winter visitor positions

The [entrance review](../entrance-review/README.md) revisited all nine follow-ups below. The [arrival review](../arrival-review/README.md) covers the last six. See the [current 265 results](../arrival-review/current.csv) and [five open positions](../arrival-review/remaining.csv).

December 20, 2026 · [265 winter results](current.csv) · [28 winter checks](locations.csv) · [Nine moves](corrections.csv) · [Nine follow-ups](remaining.csv) · [Measurements](measurements.csv)

**19 of the 28 open positions gained supporting evidence at the stated level of detail.** Nine moved and ten stayed in place. The nine remaining pins retained their earlier coordinates and an approximate location warning at this stage. The [earlier catalog review](../catalog-review/README.md) preserves the first round.

| Review | Supported in place | Moved | Open | Supported total |
| --- | ---: | ---: | ---: | ---: |
| Earlier catalog review | 209 | 28 | 28 | 237 of 265 (89.4%) |
| After winter checks | 219 | 37 | 9 | 256 of 265 (96.6%) |

These percentages describe decisions on the flagged subset. They do not estimate the chance that an arbitrary pin is accurate. The map still has 1,508 pins and 1,693 searchable destinations at 412 of 412 areas with map references. This pass changed no primary lodge coordinates or parking outlines. Of 191 parking pins, 183 have outlines and eight represent approximate sites.

## Review order

The [area list](coverage.csv) follows the original queue. We used descending recorded skiable acreage for 17 areas, then the stable area order for nine without comparable acreage in that queue. We kept all the pins for each area together. Group numbers in the [batch table](batches.csv) are local to this review.

| Group | Log batch | Areas | Pins | Confirmed | Moved | Open | Unchecked after batch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [1](batch-01.json) | 285 | 10 | 12 | 4 | 4 | 4 | 16 |
| [2](batch-02.json) | 286 | 10 | 10 | 4 | 4 | 2 | 6 |
| [3](batch-03.json) | 288 | 6 | 6 | 2 | 1 | 3 | 0 |

## What moved

| Area | Pin | Shift | Basis for the position |
| --- | --- | ---: | --- |
| Whistler Blackcomb | Fairmont Chateau Whistler | 108.6 m | The [hotel floor plan](https://www.electrofed.com/wp-content/uploads/2022/03/Fairmont-Chateau-Whistler-Floor-Plan.pdf) and aerials identify the reception wing by the front drive. |
| Park City | Jupiter Java | 6.7 m | The [winter directory, page 2, number 24](https://www.parkcitymountain.com/-/aemasset/digital-experience-assets-library/destination-resorts/park-city/mountain-operations/winter-2026-2027/20261130_PC_winter-trail_map_001.pdf#page=2) places the café by Payday. Lidar supports the frontage. |
| Park City | Pendry | 45.6 m | The [arrival information](https://www.pendry.com/park-city/faqs/), building photo and lidar support Building 1 beside the courtyard. |
| Snowbird | Cliff Lodge portico | 84.6 m | The [2026/27 Alta Town Shuttle](https://www.alta.com/getting-here/alta-resort-shuttle) and [hotel floor plans](https://www.snowbird.com/cliff-lodge-floorplans/) identify the covered pickup area. The marker is for that shuttle. |
| Mt Hood Skibowl | Collins Lake Resort front desk | 217.3 m | [Chalet registration](https://www.collinslakeresort.com/faq/) is in the first unit. Oregon address points identify the northeast end of the entrance building. This changes the target from the grounds to registration. |
| Kvitfjell | Tyrihanstunet | 15.4 m | The [operator](https://www.tyrihanstunet.no/) lists Bjønnlia 45. The Norwegian register places that address within the group of dining rooms. |
| Black Jack | Torresan’s Cabin | 7.9 m | The [club map](https://www.skiblackjack.ca/trail-maps) identifies the loop. A BC orthophoto and Esri imagery agree on the small roof west of the waypoint. Nordic Pulse repeats the OSM node. |
| Cervinia | Giuggi’s Bistrot | 8.6 m | [Hotel Perruquet](https://hotelperruquet.com/ristorante/) identifies the host at Via J. A. Carrel 46. The nearby bar listing across the street conflicts with that address. |
| Norefjell | NorefjellHytta | 24.7 m | The [current operator](https://unikefjellhytter.no/norefjellhytta/) markets a rental cabin. The pin now appears under Lodging at Norefjell alpingrend 41. Walk-in dining remains unverified. |

The median shift was 24.7 m. A shift can reflect a more useful target, especially at properties with multiple buildings. It does not measure the error remaining after a move.

## Accuracy checks

- Eight moved pins have 12 comparison outlines. Three of the 12 contained the old point and all 12 contain the revised point. Signed margins are positive inside the polygon. Different outlines can describe the same building. The checks use the geometry selected during review, so the results measure consistency with that geometry.
- The revised cabin pin is 1.1 m and 2.3 m from the two roof readings, previously 8.9 m and 6.0 m. The second image is an older BC mosaic. Both images show the roof, with no evidence of a specific door.
- Within 3 m of Jupiter Java, classified ground returns fell from 44 to zero and building returns increased from 179 to 265. At Pendry, ground returns fell from 73 to zero and building returns increased from one to 305. These measurements support the presence of a roof. The directory establishes the tenant.
- The [fixed 152-roof comparison](../catalog-review/roof-comparison.csv) is unchanged. It samples primary lodges. A small distance to a roof does not establish its identity. In particular, the separate Legacy Lodge pin at Park City is about 80 m from the café’s former position. The [café listing](https://www.parkcitymountain.com/explore-the-resort/during-your-stay/dining/jupiter-java.aspx) associates it with Legacy Lodge. Check the separate lodge label against a numbered building plan before changing that primary marker.

## Confirmations and limits

Five parking locations matched the main lot or parking surface. The [Sunlight plan](https://sunlightmtn.com/explore/parking-shuttles/) separates the main and lower lots. The [Scott’s Cobble Nordic map](https://www.scottscobblenordic.com/trail-map-conditions) and [Black River Basin map](https://www.snowriver.com/mountain-info/trail-map-mountain-stats) show parking relative to the lodge. The [Antelope Butte map](https://www.skiantelopebutte.com/maps) identifies the lodge next to the cleared area. Snow-covered imagery shows plowed rows at [Snowstar](https://skisnowstar.com/getting-here-and-parking.html). These are site confirmations. Winter boundaries, entrances, fees and availability can change.

The other five confirmations cover Frites and the day lockers at Northstar, HANA1 Cafe at Niseko, the [MastonAitio cabin complex](https://www.ruka.fi/en/skiresort/ski-inn-arrival-instructions) at Ruka and the [Eagle Ridge grounds](https://www.lutsen.com/plan-purchase/lodging-at-lutsen/eagle-ridge-resort-at-lutsen-mountains) at Lutsen. Choose **Show check-in** on the Eagle Ridge card to locate the existing registration pin about 230 m north.

The [open list](remaining.csv) separates the remaining questions. Look for signs identifying the food counter at Vail, reception at Les Menuires and the pizzeria at Disentis. Obtain dated seasonal views for Quail Village and the Ice Bar. For Pebble Creek, Powder Ridge, Leukerbad and Silverton, check the parking rows, lot assignment, public ramp or skier staging signs. No new access rules were inferred.

## Reproduce

Use the [existing cache](../README.md) and run from the repository root. The facilities check compares both historical and current outputs. Use `--write` only to regenerate after changing the evidence. The archive audit needs NumPy and the viewer needs pyproj.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_catalog_archive.py --winter
python3 -B projects/ski-status/scripts/visitor_catalog_report.py --winter
```

The local viewer at `.cache/ski-status-facilities/winter-review.html` has 66 views, with old and new points and links to available local plans and photos. Some earlier crops exclude the new position. The viewer omits those crops. It links to sources that could only be checked online. Omit `--winter` for the original catalog viewer.

Both manifests live under `.cache/ski-status-nas/assets/manifests/`. The catalog uses `20261220T194010Z.json`. The winter pass uses `20261220T203740Z.json`, with 87 verified files including 16 georeferenced images, six plans and eight other photographs. Two files reuse earlier archive entries. The original sources have different dates. An undated plan has no assigned map season. The review date records when the evidence was checked.
