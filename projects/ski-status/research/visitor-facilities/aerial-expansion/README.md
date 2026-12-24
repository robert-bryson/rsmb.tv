# Checking visitor pins against aerial imagery

December 18, 2026 · [40 batches](batches.csv) · [391 area results](coverage.csv) · [1,592 observations](review.csv) · [Image sources](imagery.json) · [Lodge changes](corrections.json) · [Roof measurements](sample.csv)

These are the first observations. The [second review](../aerial-followup/README.md) supersedes the 86 unclear or conflicting results. Its [location ledger](../aerial-followup/locations.csv) tracks the original and current coordinates side by side.

**Every area with a winter map reference has now had an aerial review.** The [first 21](../aerial-review/README.md) and this set of 391 are disjoint. The whole inventory has 1,693 searchable destinations on 1,508 pins, 183 parking outlines and eight approximate parking points. Coverage means that each area has at least one supported visitor destination. The catalog has no independent count of every facility on the ground.

## Results

The queue started with Whistler Blackcomb, La Thuile and Park City. It included the original nine pilot resorts. The first 291 areas had comparable downhill or combined acreage, ranked largest first with ties by ID. The remaining 100 include specialty sites and areas without comparable acreage. They follow by ID. Groups 1–39 have ten areas each. Zuoz is group 40.

The starting set had 1,477 visitor pins. Of 388 primary markers, 273 coincided with a non-parking pin within 0.25 m and 115 needed their own checks. A shared geographic feature can belong to two adjacent resort views. The 1,592 checks represent 1,590 distinct coordinate pairs. The table counts each marker once per area. Cafés, shops and services grouped on one host share its check.

| Result | All checks | Current visitor pins | Primary markers | Outlined lots |
| --- | ---: | ---: | ---: | ---: |
| Aligned with visible ground feature | 1,235 | 1,146 | 304 | 149 |
| Near an edge or adjoining apron | 268 | 247 | 70 | 19 |
| Inconclusive | 82 | 78 | 12 | 13 |
| Conflicts with imagery | 4 | 4 | 0 | 0 |
| Moved to a supported location | 2 | 1 | 2 | 0 |
| Retired standalone marker | 1 | 0 | 0 | 0 |
| **Total** | **1,592** | **1,476** | **388** | **181** |

The columns overlap. Of the 391 areas, 209 have only aligned or corrected results. Another 182 have a follow-up, including 63 with an unclear or conflicting location. Use the per-area next check and filter the observation ledger for every affected pin. A visible roof supports the building location. It cannot confirm the business inside, the entrance, current hours or an emergency response point. The parking check compares the center and visible outline with the surface. Seasonal limits, individual bays and access rights remain unverified.

## Changes on the map

- **Donner Ski Ranch** moved 1,053.6 m from an open clearing to the [main lodge](https://www.donnerskiranch.com/explore/) by Chair 1. The [former feature](https://www.openstreetmap.org/way/187356788) carries a fire note. The [street address](https://www.donnerskiranch.com/contact), [Old 40](https://www.donnerskiranch.com/old40) and July 2024 photo support the [roadside footprint](https://www.openstreetmap.org/way/187436501). Both the area marker and visitor pin changed.
- **Brandywine** moved 60.1 m from lawn to the double roof beside the main lot in the June 2025 photo. The [operator's plan and parking instructions](https://www.bmbw.com/explore-the-resort/about-the-resort/getting-here.aspx) distinguish the main lodge from the tubing facility. The site remains approximate. This marker is separate from the parking pin.
- **Sundance** now sends the Ticket Office search to the approximate Mountain Camp Day Lodge location. The [full village key](https://www.sundanceresort.com/site/assets/files/7710/26_003_smr_resort_village_map_8_5x11_small.pdf) puts the ticket office in building 19 and labels Jake’s as lift 17. The old ticket node fell on a road. Construction was in progress in the August 2024 photo. The revised menu keeps five destinations on four pins.
- **Homewood** now identifies Quail Village (South Base) as an approximate access site. The August 2024 imagery shows cleared ground at the former lodge marker. The [operator plan](https://skihomewood.com/wp-content/uploads/2026/06/HW-Trail-Map-Sign-EDIT-2026.04.16-V1.png) identifies the village. [Current arrival information](https://skihomewood.com/parking/) lists Madden Village for main parking.

The [earlier placement evidence](../village-review/evidence.csv) and associated scorecards reflect the revised decisions. The map's terrain, vehicle destinations and parking polygons were unchanged.

## Four conflicts in the first pass

1. [Big White](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Accommodation.pdf) labels Black Forest Day Lodge on the 2026/27 plan. The undated mosaic shows a clearing. Seek a dated local photo.
2. [Niseko Annupuri](https://annupuri.info/en/gelande/img/gelande_map_en.pdf) names BBQ House Moku Moku Tei. The marker is on grass between paths. Confirm an outdoor or seasonal setup.
3. [Waffle Cabin](https://www.wafflecabin.com/vt/killington-resort/) lists Bear Mountain at Killington. Verify the winter position between the lifts and base lodge.
4. The [Val de Bagnes tourist office](https://www.verbier.ch/offices-du-tourisme/) lists Place de Curala in Le Châble. The marker in the Bruson view sits on pavement. Confirm the kiosk or entrance.

The first pass kept these pins with a warning. The [follow-up](../aerial-followup/README.md#four-original-conflicts) moved Niseko’s barbecue house and found supporting images for the other three pins.

## Measuring placement

All **187 primary markers with dated crops** were considered. Dutch Hill has a parking feature only. A reviewer selected a representative roof center in a north-up image with a grid and the point overlay hidden. The 90 m windows used varying offsets from the center. Larger roofs were revisited at 180 m. The reviewer had seen marked views earlier. This is a visual consistency check on a subset of U.S. buildings. It is unsuitable for estimating survey precision, entrance error or accuracy across countries.

**152 roofs were measurable.** The median distance from the original primary marker was **3.8 m**, the nearest-rank 90th percentile was **10.8 m**, and the maximum was **32.4 m**. Of the 152, 93 were within 5 m and 135 within 10 m. The longest offset lands at the edge of the large K-1 Lodge roof at Killington. The ledger records all 35 exclusions, including both displaced markers, connected complexes, construction, and obscured roofs. **The two large corrections are outside those percentiles.** Distances moved appear separately in the scorecard.

Pixels in the measurement file are relative to the top left of the full 900 × 900 crop, increasing right and down. Longitude and latitude are interpolated from its bounds. Offsets use the local latitude scale. The displayed pixel spacing of roughly 0.5 m differs from the source sampling distance of 0.3 or 0.6 m. Decimal places aid reproduction. Blank offsets mean no measurement. Batch percentiles can be based on very few sites.

## Sources and review limits

The review compared each pin with north-up imagery, including off-base facilities. Each initial view spanned about 74 m, expanding for lot outlines. Nearby U.S. locations can share one crop. A second view or operator plan was consulted where available. No coordinates were traced from the live visual basemaps.

| Imagery | Checks | Evidence |
| --- | ---: | --- |
| [USDA NAIP via Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip) | 627 | 188 areas, 403 dated 450 m crops including the replacement Donner view. Capture dates range from October 2021 through September 2025. |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=2a060171c43e44888911e0d89145fd0c) | 518 | Visual review including border and coverage gaps. Credits vary by location and scale, including Esri, Maxar, Earthstar Geographics and the GIS user community. |
| [swisstopo SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) | 135 | Swiss orthophotos |
| [basemap.at](https://basemap.at/en/orthofoto/) | 130 | Austrian orthophotos |
| [IGN France](https://geoservices.ign.fr/bdortho) | 93 | Géoplateforme orthophotos |
| [GSI Japan](https://maps.gsi.go.jp/development/ichiran.html) | 86 | Seamless aerial photographs |
| [Fairbanks North Star Borough](https://gisportal.fnsb.gov/image/rest/services/Imagery_2023_Pict_Fairbanks/MapServer) | 2 | Ski Land lodge and upper parking |
| [Ontario Imagery](https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_Imagery/Ontario_Imagery_Web_Map_Service/MapServer) | 1 | Cloud-free view of Hardwood |

NAIP selection used the most recent returned survey year covering the center, favoring sufficient margin to the tile edge within a year. The imagery inventory stores the item URL, bounds, capture date, sampling distance and SHA-256. The other 965 views have no verified per-point capture date. Live references can change. The review date is independent of the map edition and capture date. The per-pin source on the visitor card opens the crop, viewer or center tile. OpenStreetMap geographic references are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

## Reproduce or continue

Use the [shared inputs](../README.md#continuing-the-review) and the [earlier 21 crops and records](../aerial-review/README.md#reproduction). Restore the dated images to `.cache/ski-status-facilities/aerial-wide/<area>/<view>.jpg` using the URLs or match the SHA-256 values in the local archive manifest `.cache/ski-status-nas/assets/manifests/20261219T053519Z.json`. Live imagery is linked only.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_checks.py
python3 -B projects/ski-status/scripts/visitor_aerial_report.py
python3 -B projects/ski-status/scripts/visitor_expansion_report.py
```

Open `.cache/ski-status-facilities/aerial-expansion.html` beside its image folder. Search by name, batch or outcome. Select **Corrected** for before-and-after views. The earlier review has a separate link. Recheck changed pins and outlines against fresh evidence before using `visitor_facilities.py --write`. The generator verifies the full queue, individual references, crop hashes, roof sample and scorecards. The existing `--batch` argument still refers to the original 403-area expansion. Use the report's batch menu for these 40 groups.
