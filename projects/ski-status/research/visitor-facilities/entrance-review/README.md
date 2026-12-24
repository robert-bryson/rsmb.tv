# Visitor entrances and winter signs

The [winter arrival review](../arrival-review/README.md) revisited all six follow-ups below. See [current positions](../arrival-review/current.csv) and [open access questions](../arrival-review/access.csv).

December 20, 2026 · [265 positions after this round](current.csv) · [Nine reviews](locations.csv) · [Six follow-ups](remaining.csv) · [Measurements](measurements.csv)

**One pin moved, two were confirmed in place and six remain open.** All nine came from the [winter follow-up](../winter-review/README.md). The share of the original 265 flagged positions with support at the stated level of detail rose from 256 (96.6%) to 259 (97.7%). These checks deliberately focus on uncertain locations. The percentages do not estimate map-wide accuracy.

| Review | Confirmed | Moved | Open | Supported |
| --- | ---: | ---: | ---: | ---: |
| [Catalog](../catalog-review/README.md) | 209 | 28 | 28 | 237 |
| [Winter](../winter-review/README.md) | 219 | 37 | 9 | 256 |
| Entrance and signage | 221 | 38 | 6 | 259 |

Coverage remains 1,508 pins for 1,693 searchable destinations across 412 of 412 areas with maps. The 183 parking outlines, eight approximate parking sites and primary lodge coordinates are unchanged. No seasonal access rules or new lot boundaries were inferred.

## Review order

The [area list](coverage.csv) uses reported acreage, including Silverton’s 1,819 freeride acres. The Remarkables figure is a lower bound. Disentis, Les Menuires and Leukerbad lack comparable acreage in the catalog, so they retain their previous order at the end. The [batch totals](batches.csv) separate unreviewed positions from reviewed positions still awaiting evidence.

| Group | Log batch | Areas in review order | Confirmed | Moved | Still open in group | Unchecked after group |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| [1](batch-01.json) | 289 | Vail, Silverton, Homewood | 1 | 0 | 2 | 6 |
| [2](batch-02.json) | 291 | The Remarkables, Pebble Creek, Powder Ridge | 1 | 0 | 2 | 3 |
| [3](batch-03.json) | 292 | Disentis, Les Menuires, Leukerbad | 0 | 1 | 2 | 0 |

## Position decisions

- **Disentis 3000, Pizzeria Stiva Ursus.** [Catrina’s site plan](https://catrinaresort.ch/assets/ce_map_catrina_so23.jpg) identifies Monica, the northwest building between the sports shop and the road. Reception is across the square to the east. The [operator lists the restaurant](https://catrinaresort.ch/en/restaurants/restaurants-at-the-resort/pizzeria-stiva-ursus) and Swiss imagery shows seats along the building’s east frontage. A [sports shop panorama](https://vr.panotour.ch/F1avjbXKZJ/31065432p&171h&81.17t) in the same tour falls over 100 m west of the shop, making its embedded positions unreliable for identifying doors. [Moved the pin](corrections.csv) 18.3 m from the plaza to the terrace side of the roof, from 6.2 m outside the mapped outline to 4.4 m inside. Overture attributes that outline to OpenStreetMap. The exact door is unverified.
- **Vail, Rocky’s Roadhouse.** The [launch announcement](https://www.realvail.com/vail-mountain-launches-four-new-improved-guest-experiences/a12378/) places the counter outside Buffalo’s. [Winter photographs](https://www.restaurantji.com/co/vail/buffalos-roadhouse-grill-/photos/) show the serving hatch to the right of the signed entrance. The pin is 1.5 m from the September 2023 roof reading and 4.8 m from the November 2025 reading. Kept the frontage pin. The images do not establish the counter’s current branding or opening hours.
- **Pebble Creek, main base parking.** The [winter event photo](https://pebblecreekskiarea.com/media/fpafsw1t/dsc_7572-scaled.jpg) shows cars behind the lodge. The [resort map](https://pebblecreekskiarea.com/the-mountain/) and July 2025 imagery place the pin in the western gravel row. The west and east edges measured 16.6 m and 12.9 m from the pin along one line. The snowy October 2017 frame alone could not establish winter parking use.

The [measurements](measurements.csv) include seven readings in original image pixels and one signed outline comparison. A positive margin is inside the footprint. The new Disentis position uses the roof reading itself, so its zero offset is by construction. Edge distances describe the visible surface along a single cross-section. None of these values is a surveyed error radius.

## What would resolve the remaining six

| Area and pin | What the evidence establishes | Evidence still needed |
| --- | --- | --- |
| Silverton Mountain base parking | A winter approach view shows the ski-area sign by the buses. The [operator describes arrival](https://silvertonmountain.com/a-standard-guided-day-at-silverton-mountain/). | A signed division or photo showing the skier rows and bus turnaround together. |
| Homewood, Quail Village | [Madden is the main parking lot](https://skihomewood.com/parking/). The staging notice concerns summer. The [draft plan, page 31](https://www.trpa.gov/wp-content/uploads/HomewoodMasterPlanDraft_clean_241121.pdf#page=31) describes future access. | A current winter sign or pedestrian plan at Tahoe Ski Bowl Way. |
| The Remarkables, Ice Bar | The [winter view](https://lochlanspence.github.io/interactive-ski-map/) places the mobile cabins by the chairlift. The January 2025 aerial shows summer supports. | A georeferenced winter view of the installed cabin or an operator waypoint. |
| Powder Ridge base parking | The [operator map](https://powderridge.com/ski-ride/trail-map/) shows parking on both sides of the drive. The pin lies in the east lot. Its visible edges are 29.7 m and 43.6 m away. | A current sign or arrival plan distinguishing main and overflow lots. |
| Les Menuires, Les Montagnettes | The [double doors](https://static.lesmenuires.com/medias/hero/m/601d0dbe1527e.jpg) are signed for the ski shop. The [residence gallery](https://www.montagnettes.com/hameau-de-la-sapiniere/galerie) shows the complex. | A reception sign with adjacent doors visible or a key pickup plan naming the chalet. |
| Leukerbad, Parking Torrent-Bahnen | The [winter sign](https://www.skiresort.ch/fileadmin/_processed_/8f/fa/a1/1f/c3dd4f6306.jpg) identifies Parkhalle 1. The [station accessibility survey](https://www.ginto.guide/en/entries/661c6679-7f09-4fdc-9b73-5d3839d47e38) shows stalls and stairs. | A vehicle route linking public Torrent parking to Ringstrasse 322 or 324. |

## Reproduce the review

Use the [local cache](../README.md) from the repository root. The first command checks the data and historical scorecards. The optional archive audit uses NumPy, Pillow and pyproj. The viewer uses pyproj.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_catalog_archive.py --entrances
python3 -B projects/ski-status/scripts/visitor_catalog_report.py --entrances
```

Open `.cache/ski-status-facilities/entrance-review.html` locally. Select a case, switch images or hide the pins. Red marks the old position when it differs from the current teal pin. Gold squares show the measured points. The 38 views include earlier imagery and survey plans. Eight new aerials have capture dates from NAIP identifiers or Esri Wayback metadata. Other frames have no assigned capture date. The check date is separate from the date of photography.

The original, winter and entrance manifests live in `.cache/ski-status-nas/assets/manifests/` as `20261220T194010Z.json`, `20261220T203740Z.json` and `20261220T221533Z.json`. The latest manifest covers 55 files, including three reused originals. Plans and photographs remain in the local archive. The NAS transfer is pending.
