# Winter arrivals and GPS evidence

December 20, 2026 · [All 265 positions](current.csv) · [Six reviews](locations.csv) · [Five open positions](remaining.csv) · [Access questions](access.csv) · [Measurements](measurements.csv)

**One lodging pin moved 28.9 m. The other five positions remain approximate.** All six came from the [entrance review](../entrance-review/README.md). The revised Les Menuires marker locates the accommodation complex. The reception door still needs verification, so it stays on the access list.

| Stage | Confirmed in place | Corrected | Open positions | Supported positions |
| --- | ---: | ---: | ---: | ---: |
| [Original review](../catalog-review/README.md) | 209 | 28 | 28 | 237 of 265 (89.4%) |
| [Winter follow-up](../winter-review/README.md) | 219 | 37 | 9 | 256 of 265 (96.6%) |
| [Entrance review](../entrance-review/README.md) | 221 | 38 | 6 | 259 of 265 (97.7%) |
| Arrival review | 221 | 39 | 5 | 260 of 265 (98.1%) |

These percentages describe decisions on 265 flagged destinations at 162 ski areas. They do not measure overall map accuracy or the percentage of verified doors. Coverage remains 1,508 visitor pins and 1,693 searchable destinations across all 412 ski areas with maps. Primary lodges, 183 lot outlines and eight approximate parking sites are unchanged.

## Batch order

The [coverage table](coverage.csv) uses recorded acres, including Silverton’s freeride terrain and the lower bound for The Remarkables. The last two areas lack comparable acreage and retain their earlier order.

| Group | Log batch | Areas | Moved | Still open in group | Left to review |
| --- | ---: | --- | ---: | ---: | ---: |
| [1](batch-01.json) | 293 | Silverton, Homewood | 0 | 2 | 4 |
| [2](batch-02.json) | 295 | The Remarkables, Powder Ridge | 0 | 2 | 2 |
| [3](batch-03.json) | 296 | Les Menuires, Leukerbad | 1 | 1 | 0 |

The [batch table](batches.csv) counts each original destination once. The [current table](current.csv) preserves earlier outcomes. An open position has a `nextCheck`. A corrected destination that still needs an entrance has an `entranceCheck`. The [access list](access.csv) includes both.

## Les Menuires

The [regional tourism office](https://www.inauvergnerhonealpes.com/fiches/groupe-montagnettes-le-hameau-de-la-sapiniere/) publishes a directions waypoint for Le Hameau de la Sapinière at **45.320243° N, 6.542101° E**. [Montagnettes](https://www.montagnettes.com/hameau-de-la-sapiniere) describes a group of chalets with a ski shop. [Winter arrival photos](https://www.peakretreats.co.uk/winter/ski-resorts/3-valleys/les-menuires/le-hameau-de-la-sapiniere) show the lane and covered parking. The [new pin](corrections.csv) lies on the central chalet row, northwest of the old courtyard marker.

| Comparison | Old position | New position |
| --- | ---: | ---: |
| [Les Stations](https://www.lesstations.com/sejours/location-F3-Les-Menuires-Le-hameau-de-la-sapiniere-139918.html) | 38.8 m away | 12.0 m away |
| [Ski du Nord au Sud](https://www.leskidunordausud.fr/residence-le-hameau-de-la-sapiniere_75037.html) | 35.3 m away | 16.1 m away |
| [Peak Retreats](https://www.peakretreats.co.uk/winter/ski-resorts/3-valleys/les-menuires/le-hameau-de-la-sapiniere) | 41.6 m away | 18.7 m away |
| IGN BD TOPO outline | 27.5 m outside | 0.9 m inside |
| Microsoft outline | 14.4 m outside | 4.0 m inside |
| OpenStreetMap outline via Overture | 25.6 m outside | 1.1 m inside |

The tourism waypoint was used to place the pin. Its zero offset is by construction. Booking sites can share data, and two footprint margins are close to the edge. The measurements show agreement at the building group level. They give no surveyed accuracy radius. A signed check-in entrance is still needed to distinguish reception from [Sapinière Sport](https://lesmenuires.com/fr/sapiniere-sport).

## Five positions still open

| Area | Evidence and limits | Next useful check |
| --- | --- | --- |
| Silverton Mountain | [Base coordinates](https://silvertonmountain.com/town/directions/) fall on Highway 110, 57.7 m from the pin. [The operator assigns parking on arrival](https://silvertonmountain.com/a-standard-guided-day-at-silverton-mountain/). | A marked division between skier spaces and the bus turnaround. |
| Homewood | The operator directs [children’s lessons](https://skihomewood.com/lessons/childrens-lessons/) to 105 Tahoe Ski Bowl Way and [adult lessons](https://skihomewood.com/lessons/adult-lessons/) to Madden Village. The Census estimate is 121.5 m away along the street. The local address file lists 65 on the resort side. The [planning slides, page 48](https://www.trpa.gov/wp-content/uploads/Agenda-Item-No-V.A-Homewood-Mountain-Resort-Lake-Tahoe-Project-APC-Final-12-11-2024.pdf#page=48) show earlier winter parking. | A current Quail Village check-in or pedestrian diagram. |
| The Remarkables | The [terrace](https://www.flickr.com/photos/202868556@N05/55254341753/) and [food](https://www.flickr.com/photos/202868556@N05/55253301592/) photo tags from winter 2024 are 298.2 m apart, respectively 205.6 m and 452.9 m from the pin. The [concession, page 72](https://www.fasttrack.govt.nz/__data/assets/pdf_file/0018/29160/D.06A-DOC-Concession-No-96118-SKI-Remarkables-Ski-AreaRedacted.pdf#page=72) describes two portable cabins. | A winter orthophoto or an operator waypoint for the installed counter. |
| Powder Ridge | The [operator’s coordinates](https://powderridge.com/directions-to-powder-ridge/) fall near the chalet, 124.1 m away. [Guest instructions](https://powderridge.com/about-us-amenities/frequently-asked-questions/) distinguish drop-off, main and overflow. The older diagram identifies tubing ticket sales. The [newer plan](https://powderridge.com/ski-ride/trail-map/) marks all three lots alike. | A traffic plan or winter sign specifying which side serves overflow. |
| Leukerbad | Two [Ginto photos](https://www.ginto.guide/en/entries/661c6679-7f09-4fdc-9b73-5d3839d47e38) from March 17, 2026 place the stairs within 6.1–9.2 m of Ringstrasse 324. The indoor stall photo falls outside the garage outline. The Swiss register associates 322 and 324 with the same building. | A public vehicle entry sign visible together with the numbered ramp. |

## Reproduce

Use the [local cache](../README.md). The optional archive check requires NumPy, Pillow and pyproj. Open `.cache/ski-status-facilities/arrival-review.html` after generating it.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_catalog_archive.py --arrivals
python3 -B projects/ski-status/scripts/visitor_catalog_report.py --arrivals
```

The viewer has 31 local views across six locations. Select a comparison to see the gold ring. Teal marks the current pin and red marks the previous location when it differs. A photo location can describe where the photographer stood. Flickr location tags are stored on the photo page. The three Ginto images carry GPS and capture dates in their own metadata. Published operator positions refer to the named base or resort. The corrected lodging point comes from a regional tourism listing. No operator supplied a new, door-specific survey.

The local manifest `.cache/ski-status-nas/assets/manifests/20261221T000054Z.json` records 50 references across 48 distinct files. Eleven were already archived. The archive holds seven photos, six aerials, three plans and 34 other references, including the files needed to replay the coordinate checks. The hosted concession and some external pages are linked separately. The NAS transfer is pending.
