# What we can extract from winter resort maps

[Implemented pilot and measured results](map-pilot/README.md) · The feasibility numbers below describe the snapshot before the pilot.

Feasibility study for Ski Status · December 18, 2026

**Build a map-assisted review process.** Start with village directories, public facilities, parking and lift changes.
Use the latest operator maps to identify what belongs at a resort and which features changed. Locate each feature with a geographic source that permits reuse.
Retain the official map link when the only evidence is an illustration.

The project already has some terrain at **585 of 598 areas**. The larger immediate gap is visitor information. Only **12 of 690 parking entries** have coordinates. Of **411 areas** with map references, just **119** have even one edition explicitly matched to the relevant winter in the visitor files. This argues for checking which maps are current and matching places to the geography already on hand.

Three tests shaped that recommendation.

- **Places.** All 26 keyed entries on [Big White’s village directory](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Stores-Restaurants.pdf) could be paired with markers on the page. At [Sun Peaks](https://www.sunpeaksresort.com/explore/getting-here-around/village-map), six selected dining venues also had a mapped point inside the expected building.
- **Seasonal changes.** [Angel Fire replaced Lift 2](https://www.angelfireresort.com/new-mexico-first-six-pack-chairlift-angel-express/). The December 13 terrain source still treats it as operating. The old and proposed lines end **1.09 km apart** at the top. A name change would put the new lift on the wrong alignment.
- **Positions.** On [Big White’s illustrated alpine map](https://www.bigwhite.com/sites/default/files/inline-files/BWSR-Alpine-Trail-Map-2026-27-WEB.pdf), even the best median result among four fits missed held-out terminals by **84 m**. On [Fernie’s georeferenced exhibit](https://skifernie.com/wp-content/uploads/2021/06/FAR_Operational_Boundaries.pdf), nine paired lift lines agreed with the project to a median **5 m** at their endpoints. Only **13 of 332** distinct indexed PDFs had geographic page coordinates in the checks below.

The position tests measure agreement with the project’s map. Neither establishes survey accuracy. This study made no changes to the live map, terrain, visitor records, archive manifests or upstream mapping services.

[Coverage](#how-much-is-available) · [Latest editions](#how-to-find-the-most-recent-edition) · [Experiments](#tests-on-actual-maps) · [Lift replacement](#how-an-updated-map-catches-a-real-error) · [Geographic sources](#where-the-coordinates-can-come-from) · [Boundaries](#what-an-area-outline-means) · [Licensing](#permission-to-use-and-publish) · [Pilot](#proposed-pilot-and-decision-criteria)

## What to extract

| Feature | What a map can establish | Evidence needed to put it on the map | Recommendation |
| --- | --- | --- | --- |
| Day lodge, base, warming hut, guest services | Name, role, sector, winter facilities | Named building or operator coordinates. Keep public skier services separate from overnight accommodation and staff housing. | Start here. A single building can answer many questions. |
| Café, restaurant, washrooms, tickets, rentals, repairs, daycare, lockers | Venue, host building, floor, numbered directory entry | Match to a building or a distinct unit. Use the building pin and list tenants when their exact doors are unknown. | High value. Check opening and public access separately. |
| Parking and access | Lot name or number, zones, shuttle, drop-off and links to bases | Reviewed lot polygon, entrance on a public road and pedestrian connection. Verify rules from the current parking page. | High value. Keep the lot, driveway, accessible spaces, EV chargers and drop-off separate. |
| Lift and stations | Name, number, kind, sector, connections, changes | Both terminals, intermediate stops, direction, public access, operating season and a reusable line. | Strong for identifying changes. Verify replacements before matching reports. |
| Alpine, Nordic, touring, glade and park terrain | Names, codes, local grading, activity, signed connections, night designation | Geographic route or area with matching junctions, activity and scope. Preserve shared segments and local grading systems. | Use for review, naming and missing sections. A printed schedule cannot confirm opening or grooming today. |
| Patrol, first aid, clinic and emergency contact | Role, host building, published contact channel | Current operator confirmation for the specific function and site. Verify each entrance, number and applicable time separately. | Require human review. Provide the official contact link when location or service is uncertain. |
| Resort extent, operational boundary, permanent closure, gate | What each symbol means and which entity issued it | Dated, reusable operator or competent land-manager geometry with an explicit purpose, plus current confirmation. | Keep approximate extents for orientation. Withhold unverified safety lines, gates, alerts and routing. |
| Other useful features | School meeting points, beginner zones, accessible routes, shuttle stops, ski bridges, road crossings, viewpoints, trailheads, summit signs and warming shelters | Confirm the relevant type of access and season. Record crossings above or below another path without inventing a junction. | Prioritize features that answer a specific visitor question. |

## How much is available

I audited the working copies of the [catalog](../data/areas.json), [2026/27 visitor records](resort-access-2026-27.json) and [2026 visitor records](resort-access-2026.json), then compared them with the local staging archive. The counts below describe those files at review time. Online rechecks covered selected operators. The broader census uses the existing records.

### How recent are the maps?

Count a map as season-matched only when its own `trailMaps[].season` equals its parent file’s season. Keep the single-year 2026 records separate from 2026/27. A current link can still point to an older edition. A current parking map says nothing about the age of the alpine map.

| Best date evidence for each area | Areas | Meaning |
| --- | ---: | --- |
| At least one matching edition | 119 | 110 in 2026/27 and 9 in 2026. Just 16 have multiple matching map records. |
| A dated edition for a different season, with no match | 130 | Check the operator’s current page for each map type. |
| Only undated references | 162 | Preserve their dates of retrieval and seek edition evidence. |
| No recorded map | 187 | Includes 150 areas classified as downhill. |
| **Total** | **598** | **411 areas have at least one map reference across 17 countries.** |

The 411 areas have **649 references** from 447 distinct source URLs. Of those references, 577 have direct asset URLs and 72 give only a source page. There are 140 matching editions, 198 other editions and 311 undated records. Of the 140 matches, 139 have direct assets. Operators may have published more recent files since those records were compiled.

### How much work is already done?

| Source | Measured coverage | What is missing |
| --- | --- | --- |
| [Terrain index](../data/resort-terrain.json) and [mountain views](../data/resort-mountains.json) | 585 of 598 areas have some terrain. The archive contains 49,994 run features, 6,413 lift features, 8,665 stations and 457 footprints. | Completeness, seasonal currency and individual IDs. Features can be segments or shared across areas. |
| [Primary buildings](../data/resort-lodges.json) | 590 markers, including 396 lodges or trail centers and 194 other skier-service sites. 122 markers are approximate. | Additional bases, mid-mountain facilities, entrances and tenants. |
| Seasonal lodge lists | 719 entries across 396 areas. 43 entries include coordinates. | A primary building can already be mapped in the separate marker file. Avoid counting an absent coordinate twice. |
| Seasonal parking lists | 690 entries across 379 areas. 12 entries include coordinates across 10 areas. | A record can cover a group of lots or a parking policy. The remaining 678 entries do not imply 678 distinct unmapped lots. |
| [Driving arrivals](../data/driving-corridors.json) | 14 arrivals at seven areas. The visitor files also have 195 checked winter access records. | A place to drive to needs its own approach and entrance check. |

**404 of the 411** areas with map references already have some mapped terrain. All 119 areas with a season-matched map are in that group. For the other seven areas with map references, inspect activity and age first. The [previous terrain investigation](terrain-follow-up-2026-12-18.md) documents a roughly 200 m chalet displacement at Dryden and a useful success at High Point. There, winter route evidence identified which sections of existing geographic paths to include.

### Archive audit

The [archive reader](../../../scripts/ski-archive-index.ts) returned 546 map entries for 348 areas. Every indexed file matched its declared size and SHA-256 digest. Deduplicating by content left **521 files**, about 2.94 GB. The exact join below uses area ID, direct asset URL and edition. It is deliberately stricter than the [local visitor panel](../../../src/features/ski-status/SkiVisitorInformation.tsx), which can match a page URL or omit the edition check for an undated record.

| File group | Distinct files | Images | PDFs with zero alphanumeric characters | PDFs with 1–249 | PDFs with 250+ |
| --- | ---: | ---: | ---: | ---: | ---: |
| All indexed maps | 521 | 189 | 92 | 24 | 216 |
| Exact matches to season-matched visitor records | 117 | 30 | 19 | 4 | 64 |

The second row covers 125 references at 106 areas. One regional PDF can serve several resorts. **49 of the 117** need a visual pass even to read any labels. The 250-character threshold only helps choose a first extraction method. A page can contain thousands of characters of policies and still have every trail name converted to outlines.

The raw directory held 575 files and 548 distinct digests. Of the 27 digests missing from the index, 26 came from a November 21 manifest using `sourceUrl` and `path` without `byteCount`. One December 17 record uses `season` where the [schema](../../../shared/skiArchive.ts) expects `edition`. I verified all 27 digests against their saved files.

**Recover nine more current links at eight areas before downloading again.** Breckenridge, Copper, Keystone, Owl’s Head, Mont Rigaud, Mont Sutton, Winter Park and two Purgatory maps match the older manifest. A validated replacement manifest could take the exact match from 125 to **134 of 140** references, or 106 to **114 of 119** areas. Preserve existing manifests and validate paths, formats, lengths, hashes and duplicate keys. The six other records are Amihari, Greek Peak, Petzen, two Steamboat maps and a page-only Stowe listing. Amihari already has a different current-season URL in the index. Compare the files before adding a new copy.

## How to find the most recent edition

Use a separate history for each area, winter activity, sector, purpose, language and side of a map. Save both the page that endorses the file and the asset itself when permitted. Check links on buttons and thumbnail images, alternative languages, print downloads, parking pages, safety pages and visitor directories.

| Check on December 18 | Result | Action |
| --- | --- | --- |
| [Mt. Baker](https://www.mtbaker.us/the-mountain/trail-map/) | The visitor record points to 2025/26. The operator links the [2026/27 PDF](https://www.mtbaker.us/wp-content/uploads/2026/11/Baker_Map_2026-27.pdf), already indexed locally. [Archive access](../../../src/features/ski-status/useSkiArchive.ts) is development-only. | Review the public link separately. A newer local file does not update the deployed visitor record. |
| [Big White](https://www.bigwhite.com/explore/mountain-info/maps) | The [alpine](https://www.bigwhite.com/sites/default/files/inline-files/BWSR-Alpine-Trail-Map-2026-27-WEB.pdf), [village front](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Accommodation.pdf) and [village back](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Stores-Restaurants.pdf) are 2026/27. The [Nordic file](https://www.bigwhite.com/sites/default/files/inline-files/Nordic-Trail-Map-2025-26-WEB.pdf) still says 2025/26. | The visitor record has last winter’s village file. Follow the second village thumbnail to get the dining directory. Retain the Nordic edition. |
| [Lake Louise](https://www.skilouise.com/explore-winter/winter-ski-ride/lift-runs-parks-status/) | The operator links [front](https://www.skilouise.com/wp-content/uploads/2025/12/llsr-front-side-and-larch-trail-map-25-26-v1.jpg) and [back](https://www.skilouise.com/wp-content/uploads/2025/12/llsr-backside-trail-map-25-26-v1.jpg) images with 2025/26 filenames, an interactive map and [2026/27 changes](https://www.skilouise.com/things-to-do/more-mountain-for-2026-27/). | Record the currently recommended link and the asset edition independently. Check current names against the lift and run report. |
| [Mount St. Louis Moonstone](https://www.mountstlouis.com/status/) | The locally archived [generic](https://mountstlouis.com/pdf/MSLM-Trail-Guide.pdf) and [seasonal](https://mountstlouis.com/pdf/MSLM-Trail-Guide-26-27.pdf) URLs have identical bytes under different editions, digest prefix `ad7753c0`. | Send the conflicting edition labels to review. A different URL or newer check date is insufficient. |
| [Nelson Nordic](https://nelsonnordicski.ca/trails-facilities) and [Black Jack](https://www.skiblackjack.ca/trail-maps) | Nelson still links four undated specialist PDFs. Black Jack explicitly identifies older GPS-enabled maps. | Keep useful georeferencing and issue dates separate. Check trail changes against the clubs. |

Prefer the issue or revision printed on the asset, corroborated by the issuer’s page. Store conflicting evidence instead of guessing from a URL, copyright footer, PDF creation date, archive upload or HTTP timestamp. [SkiMap.org’s additions](https://skimap.org/skimaps/recentadded) illustrate how far publication and upload dates can differ. Use that archive for discovery and history subject to its [terms](https://skimap.org/pages/terms).

## Tests on actual maps

### Big White’s village directory

The two current village sheets checked directly with the operator sit outside the archive counts above. The [front](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Accommodation.pdf) distinguishes public day lodges, accommodation, walking routes, parking and shuttle stops. The [back](https://www.bigwhite.com/sites/default/files/inline-files/Village-Map-2026-27-Stores-Restaurants.pdf) has 17 numbered dining entries and nine lettered shops or services. The sheet also lists facilities under the village mall.

I inspected the rendered page and used a small, sheet-specific parser. It found 17 blue numbered circles and nine red lettered circles on the map. In the legend it had to merge a pair of overlapping red symbols. Some digits were selectable text and others were outlines. For those outlines I matched the number of drawing commands and the width-to-height ratio of each white shape to the corresponding legend glyph. The parser read the titles beside each legend row and paired **26 of 26** keys with a unique page position. I checked the pairings against the artwork.

This is a good template for the same design. It needs testing on another edition before reuse. The result gives a building or cluster to investigate. For example, the [operator’s dining directory](https://www.bigwhite.com/explore/food-dining/restaurants-food-trucks-market) places Clocktower Coffee in the Village Centre Mall and several dining choices in Happy Valley Day Lodge. One misplaced label should never move a building or generate several new buildings.

### Sun Peaks shows how to locate services

The [2026/27 village sheet](https://www.sunpeaksresort.com/sites/default/files/2026-10/SPR-Village-Map-Winter-2026_27-Web.pdf) has different numbered keys for accommodation, facilities, shops and ski access. A number such as 4 appears in multiple keys. Include the panel, symbol and color in the lookup. Staff accommodation and a public day lodge can both include “lodge” in their name.

I manually paired six directory entries with candidate OpenStreetMap nodes, then tested whether each node fell inside its expected building polygon. All six did. I selected plausible pairs in advance. Automatic matching precision remains unmeasured. Some required a shortened name, a spelling variant or a different business suffix.

| Building polygon | Dining points tested | Interpretation |
| --- | --- | --- |
| [Village Day Lodge](https://www.openstreetmap.org/way/85736406) | [Café Soleil](https://www.openstreetmap.org/node/12720818658), [Masa’s](https://www.openstreetmap.org/node/3748792221) | The [operator’s café page](https://www.sunpeaksresort.com/events-things-to-do/dining-apres/cafe-soleil) also confirms the lodge. |
| [Coast Sundance Lodge](https://www.openstreetmap.org/way/85736398) | [Bolacco](https://www.openstreetmap.org/node/12721860902), [Vertical Café](https://www.openstreetmap.org/node/12721862144) | Keep the property name and business aliases separate. |
| [Hearthstone Lodge](https://www.openstreetmap.org/way/85736389) | [Tod Mountain Café](https://www.openstreetmap.org/node/12721862147) | Accent folding helps search. Preserve local spelling for display. |
| [Fireside Lodge](https://www.openstreetmap.org/way/85738001) | [5Forty](https://www.openstreetmap.org/node/12721868408) | A café can be tagged as a restaurant. Verify names and tenant changes. |

This supports a useful visitor answer before we have entrance-level geometry. The [parking guide](https://www.sunpeaksresort.com/explore/getting-here-around/parking) connects P3 to the Village Day Lodge and two lifts. It connects P5 to East Village, Nordic access and different lifts. The designated overnight section uses a particular entrance. P4 appears on the map but is absent from the winter public day-parking list. A parking symbol alone cannot establish eligibility.

**Patrol is a separate check.** The [contact page](https://www.sunpeaksresort.com/contact-us) confirms patrol at the health centre by P2. The [medical provider listing](https://www.sunpeaksresort.com/explore/business-directory/sun-peaks-medical) specifies appointment-only care. The [building](https://www.openstreetmap.org/way/1410788348) carried disused clinic tags in the December 16 extract. These records describe different services and potentially different dates. Keep patrol, access to a clinician, walk-in care and current staffing independent. [Alta](https://www.alta.com/additional-services/alta-ski-patrol) also explains how to contact patrol from lift terminals. That is insufficient evidence for a staffed office at each end.

### Can optical character recognition find trail and lift names?

Yes, especially when the reader sees smaller portions at several angles. I rendered one 2026/27 alpine sheet per resort at 3,400 pixels on its longest edge, then compared Apple Vision text recognition methods. For each area I counted distinct names from the [local mountain views](../data/resort-mountains.json) that matched a whole recognized line after case, accent, punctuation and whitespace normalization.

| Map and feature | Named local entries | Embedded PDF text | Whole-page OCR | 12 upright crops | Same crops at 9 angles |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Big White](https://www.bigwhite.com/sites/default/files/inline-files/BWSR-Alpine-Trail-Map-2026-27-WEB.pdf) runs | 105 | 0 | 1 | 48 | **74** |
| Big White lifts | 15 | 0 | 0 | 8 | **11** |
| [Mt. Baker](https://www.mtbaker.us/the-mountain/trail-map/) runs | 35 | 0 | 3 | 26 | **28** |
| Mt. Baker lifts | 10 | 0 | 1 | 2 | **5** |
| [Sun Peaks](https://www.sunpeaksresort.com/sites/default/files/2026-10/SPR-Alpine-Map-2026-27-Web.pdf) runs | 169 | 22 | 1 | 72 | **102** |
| Sun Peaks lifts | 11 | 4 | 3 | 6 | **6** |
| **Runs across all three** | **309** | **22** | **5** | **146** | **204** |
| **Lifts across all three** | **36** | **4** | **4** | **16** | **22** |

The larger pass gained 58 run names over the upright crops. It took about 12–19 seconds per sheet on this Mac after initialization, excluding PDF rendering and review. The test used 1,100-pixel overlapping squares, nine orientations from −80° to +80° in 20° steps, Vision revision 3, accurate English recognition and no language correction. Each angle can return a different reading of the same text. Deduplicate before review.

**The 204 of 309 figure measures overlap with known names.** A hit may come from a sidebar, an inset or an unrelated label. Mt. Baker’s lodge directions mention chair names. Sun Peaks repeats West Bowl in an inset and lists lifts beside operating hours. Its [published 144 trails](https://www.sunpeaksresort.com/ski-ride/the-mountain/trail-maps-stats) and the 169 local descent names use different definitions. Some printed names have no local match and some local names never appear on the chosen sheet. This experiment did not measure discovery recall, false positives, grade accuracy, multilingual text or which line a name belongs to.

At [Snowbird](https://www.snowbird.com/the-mountain/parking/parking-overview/), whole-image recognition found all four numbered entries on the [2026/27 parking map](https://cms.snowbird.com/sites/default/files/2026-11/snowbird_parking_map_2026_2027.jpg) and missed Pond Lot. Upright crops recovered it. The parking page distinguishes reservations, carpooling and charging. Color zones, service times and temporary restrictions need separate checks. Preserve the [reviewed Entry 2 driveway](../data/driving-corridors.json) even if a label or lot center is elsewhere.

### How far off are positions on an illustrated map?

I manually selected both ends of 12 identifiable lift lines on a 1,700-pixel-wide rendering of the [Big White alpine map](https://www.bigwhite.com/sites/default/files/inline-files/BWSR-Alpine-Trail-Map-2026-27-WEB.pdf). For each test I removed both terminals of one lift, fit the other 22 points to the project’s geographic coordinates and predicted the withheld pair. Repeating for every lift yielded 24 discrepancies per method.

| Fit from illustration to ground | Median | 90th percentile | Worst | Within 50 m |
| --- | ---: | ---: | ---: | ---: |
| Affine, one linear transformation plus translation | 163 m | 415 m | 1,140 m | 6 of 24 |
| Projective, one perspective transformation | 129 m | 262 m | 1,360 m | 6 of 24 |
| Second-order polynomial | 100 m | 209 m | 722 m | 6 of 24 |
| Thin-plate spline, a local warp through the controls | 84 m | 246 m | 680 m | 9 of 24 |

Even the flexible fit missed most test endpoints by over 50 m. The largest misses occurred at the isolated Gem Lake end. The spline improved the median but had a worse 90th percentile than the polynomial. An attractive overlay at the control points would conceal this problem.

These are approximate manual picks on one illustration. The errors include label interpretation, artistic displacement, the fit and any differences in the source geometry. Nearby terminals can make a held-out point easier to predict. An entire unseen ridge may be harder. Use this technique to narrow a reviewer’s search, never to generate public coordinates, gate locations, distances or navigation from a panorama.

### When the PDF contains real geography

I checked all 481 pages of the 332 distinct indexed PDFs for geographic page viewports and legacy page dictionaries. **13 files at seven areas** had 15 geographic viewports. Six of those files also had optional content layers. None of the 87 PDFs in the exact season-matched set had a geographic page viewport. A check of the other 17 distinct PDFs outside the index found no additional examples. This test can miss other coordinate encodings, sidecars or embedded files.

| Where | What the archive contains | Why check it |
| --- | --- | --- |
| [Nelson Nordic](https://nelsonnordicski.ca/trails-facilities) | Four undated sheets. [Busk](https://api.nordic-pulse.com/static/uploads/1793021091340-296405.pdf) and Clearwater have named layers for trails, junctions and point features. | All four produced zero alphanumeric characters from embedded text. A text-only test would miss this source. Keep the snowshoe sheet separate. |
| [Black Jack](https://www.skiblackjack.ca/trail-maps), [Kimberley](https://www.kimberleynordic.org/maps), [Williams Lake](https://wlnordic.ca/trails), [Sovereign Lake](https://sovereignlake.com/wp-content/uploads/2018/02/XCountry_Avenza_Map_18-1.pdf) | Seven PDFs across the four clubs, recorded editions from 2017 to 2022. Some have multiple map frames. | Ask for current exports. Test each frame separately, including any inset. |
| [Dutch Hill](https://www.dhash4vt.org/maps) | One 2023 touring map. | Keep uphill routes, descents and trailheads distinct. Check changes since publication. |
| [Fernie](https://skifernie.com/wp-content/uploads/2021/06/FAR_Operational_Boundaries.pdf) | One undated operational exhibit with March 2021 PDF metadata and WGS 84 / UTM zone 11N information. | The named layers distinguish chairlifts, trails, operational limits, owned land, leased land and parcels. |

**Fernie test.** The PDF contains a closed operational outline with 55 vertices counting closure and ten lift strokes. I used the four embedded geographic control pairs to place the lift strokes, without fitting to the project’s lifts. I checked both line orientations, selected the lowest mean endpoint separation and required both endpoints to fall within 100 m. Nine strokes matched nine distinct lifts. One 36 m stroke remained unresolved. Across 18 accepted endpoints the median difference was **5.0 m**, the 90th percentile **12.7 m** and the maximum **18.0 m**.

This proves that usable coordinates can survive an export. It cannot verify the outline’s season, patrol coverage, permission to republish or even the accuracy of the boundary itself. Seek a current, licensed source layer. The [GDAL raster](https://gdal.org/en/stable/drivers/raster/pdf.html) and [vector](https://gdal.org/en/stable/drivers/vector/pdf.html) readers support geographic PDFs. A vector reader may recover shapes without feature attributes. Inspect each viewport, clipping path, projection, layer, legend and inset.

### Can we trace the actual trails, lifts and polygons?

For a licensed plan with real coordinates, yes. For an illustration, the useful output is a list of suggested connections for review. [Mt. Baker’s map guidance](https://www.mtbaker.us/the-mountain/trail-map/) specifically warns that space drawn between named trails can include undesignated terrain.

| Input | What I would automate | What to verify |
| --- | --- | --- |
| Geographic vector data or layered PDF | Read named features first. For unlabeled paths, compare stroke, dash, fill and symbols to that panel’s legend. Merge duplicate outlines and casings. Preserve multi-part polygons and holes. | A colored shape might be a trail corridor, a boundary or a background. Check attributes, endpoints and continuity at panel edges. |
| Flat aerial or surveyed raster plan | Use known ground points distributed around the panel to fit a transformation. Withhold a whole sector as a check. Mask labels and legend, isolate line styles, reduce lines to their centers and flag gaps. | Measure independent errors across the area. A wide groomed surface can split or converge. Keep the perimeter when no unique centerline exists. |
| Painted or perspective panorama | Find station pairs, towers, run labels, arrows, grades and branching order in page coordinates. Compare the pattern with the existing network. Identify orphan names and changed connections. | A ridge may be rotated or enlarged. Compare trail order, lift served, slope direction and nearby junctions. A crossing in the artwork alone gives no evidence of a junction. |

For example, when a new intermediate run is drawn between two known lifts, search the geographic data for unnamed segments in that sector. A candidate should start and finish at compatible junctions and follow a plausible elevation profile. If two candidates fit, retain the operator name and both alternatives for review. If none fit, request the track. The experiments here tested labels, legend matching and positions. Automated line tracing would require its own benchmark.

## How an updated map catches a real error

[Angel Fire’s trail map page](https://www.angelfireresort.com/activities/winter-activities/skiing-and-snowboarding/mountain-stats/trail-map/) links the [2026/27 illustration](https://www.angelfireresort.com/wp-content/uploads/2026/11/AFR_mapART_w2627_102826_legend-A60webv3.jpg). The [lift and trail inventory](https://www.angelfireresort.com/trail-and-lift-status/) and [installation history](https://www.angelfireresort.com/new-mexico-first-six-pack-chairlift-angel-express/) confirm a replacement. The resort removed Lift 2 in March 2026. The six-seat Angel Express extends higher up the mountain. The current inventory also includes Heaven Sent, Kofler’s Run and Deer Glade. None of those three exact names appeared on Angel Fire’s run lines or polygons in the December 13 source.

| Evidence | State | Seats | Rise | Length |
| --- | --- | ---: | ---: | ---: |
| [Lift 2](https://www.openstreetmap.org/way/257379456) in the terrain source | Operating | 2 | 135 m | 664 m horizontal |
| [Angel Express](https://www.openstreetmap.org/way/1390584629) in that source | Proposed | 6 | 285 m | 1,712 m horizontal |
| [Operator specifications](https://www.angelfireresort.com/new-mexico-first-six-pack-chairlift-angel-express/) | Installed | 6 | 887 ft ≈ 270 m | 5,342 ft ≈ 1,628 m along the slope |

The two mapped lines start about 114 m apart and end about 1,086 m apart. Even the proposed line’s horizontal length exceeds the operator’s slope length. Resolve the discrepancy with the operator before using that alignment. A [December 18 check of the underlying ways](https://api.openstreetmap.org/api/0.6/ways.json?ways=257379456,1390584629) still returned the older chair as a normal lift and the newer one as proposed, at versions 9 and 3 respectively.

The [terrain builder](../scripts/build-resort-terrain.py#L624) excludes proposed lines, so the [mountain view](../data/resort-mountains.json) still has the retired chair. A safe correction would suppress the obsolete feature by source ID wherever it affects tiles, views, station selection and base selection. Flag the new lift as geographically unresolved. Keep its operator report available without drawing the old path under the new name. Confirm the replacement line independently and remove the exception when the upstream data catches up.

The [operator also paused night skiing for 2026/27](https://www.angelfireresort.com/an-update-on-night-skiing-for-the-2026-27-winter-season/). Lighting equipment, last year’s symbols and this winter’s service each need their own field. A missing symbol alone should never retire a feature.

## Where the coordinates can come from

### The existing terrain download

I checked the December 13 [OpenSkiData GeoPackage](https://tiles.openskimap.org/openskidata.gpkg) against the [pinned source hash](../data/resort-terrain.json). The [existing matching function](../scripts/build-resort-terrain.py#L115) found 596 upstream areas covering 578 catalog IDs before local supplements. Counting each source feature once across those matches revealed additional data the current map could use.

| Source features | What was populated | First use |
| --- | --- | --- |
| 8,663 station points | 2,677 with entry information and 2,677 with exit information | Review where riders may load and unload, especially mid-stations. |
| 44 other points currently skipped | 23 halfpipes, seven crossings, seven avalanche transceiver checkpoints and seven training sites | Check for seasonal removals and validate the function of each site. Start with crossings and parks. |
| 6,413 operating lift lines | 1,696 references or numbers, 2,156 durations, 2,135 capacities | Match printed numbers, identify replacements and flag improbable pairings. |
| 44,684 operating run lines before activity filtering | 18,313 with grooming tags, 9,000 with lighting tags including 2,283 positive, 691 with patrol tags including 676 positive | Treat blanks as unknown. A static tag cannot establish today’s grooming, lighting or patrol coverage. |

These are feature counts, including segments. The final archive also includes polygons, filtering and supplements. [OpenSkiData](https://www.openskidata.org/) describes the sources, daily rebuild, download limit and attribution. Keep the [build metadata](https://tiles.openskimap.org/metadata.json) and hash for each revision. Host our own tiles and limit automated downloads to once per day at most. Preserve original provider IDs and versions alongside a stable project ID. A content hash can change with the next edit.

### How often does OpenStreetMap have a useful nearby place?

I reused 97 batches from the project’s December 16 OpenStreetMap building and parking survey. I kept the **506 areas** whose [primary marker](../data/resort-lodges.json) had a full 200 m search radius inside a sampled box. I counted named nodes or ways with at least one vertex in that radius and deduplicated by object type and ID. The original queries included building, parking and resort ways, so unnamed parking ways could also qualify.

| Candidate | Distinct objects | Areas with a candidate |
| --- | ---: | ---: |
| Parking | 1,158 | 416 |
| Parking with a name | 229 | 117 |
| Parking explicitly tagged private or no access | 71 | 44 |
| Named restaurants, cafés, fast food, bars and pubs | 719 | 238 |
| Named cafés alone | 96 | 72 |
| English name containing “patrol” or “first aid” | 61 | 57 |

**Proximity supplies candidates. It rarely resolves parking by itself.** At 262 areas there were multiple nearby parking objects. Only **5 of 598** seasonal parking entries at the 337 sampled areas with parking records matched a normalized parking name exactly. One of those five had multiple candidates. Only 65 of 632 lodge entries at 356 areas matched a nearby building name, and 50 of those entries shared the primary marker’s name.

The small radius misses outer lots, large polygons with distant vertices, other bases and mountain sites. The survey excludes relations and many unnamed features. Nearby town businesses, private property and approximate primary pins can introduce irrelevant matches. The English patrol search is particularly weak. These are candidate counts from one limited query design.

For a wider pass, use [regional OSM extracts](https://download.geofabrik.de/) under [OSM’s terms](https://www.openstreetmap.org/copyright). Search all bases, terminal clusters, public approach roads and mid-mountain buildings. Include relations and actual polygon intersections. Rank by the evidence that matters for that type of place, such as lot code, connecting road, served lifts, shuttle stop, building containment or tenant address. Leave ties unresolved.

### Operator and public geographic data worth pursuing

**Start in the Dolomites.** The project’s [existing conditions adapter](../scripts/conditions-sources.ts#L166) already requests provider IDs, region, names, status, timestamps, licensing and categories from Open Data Hub. A separate geography refresh could request station coordinates and schedules, keeping the status poll small. The [Dolomiti Superski lift query](https://tourism.api.opendatahub.com/v1/ODHActivityPoi?source=dss&tagfilter=lifts&active=true&pagesize=2&language=en&removenullvalues=true) reported 437 active records and the [slope query](https://tourism.api.opendatahub.com/v1/ODHActivityPoi?source=dss&tagfilter=slopes&active=true&pagesize=2&language=en&removenullvalues=true) reported 958. The totals come from small response pages. They tell us neither how many have coordinates nor how many are running.

Comparing both ends against the local paths gave four useful checks. Distances are horizontal great-circle separations rounded to 0.1 m. Shared underlying sources are possible.

| Local lift | External record | Lower end | Upper end |
| --- | --- | ---: | ---: |
| Breckenridge A-Chair | [Summit County A Chair](https://gis.summitcountyco.gov/arcgis/rest/services/GIS_SCG_BaseMaps/Basemap_PrISM_Aerial/MapServer/13/query?where=1%3D1&outFields=OBJECTID,NAME,RESORT,LIFT_TYPE&resultRecordCount=1&outSR=4326&f=geojson) | 4.1 m | 0.2 m |
| Cortina 5 Torri | [5 Torri #4](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/urn%3Aodhactivitypoi%3Adss%3Alift%3A1_217) | 54.8 m | 49.1 m |
| Cortina 5 Torri | [5 Torri #5](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/urn%3Aodhactivitypoi%3Adss%3Alift%3A1_218) | 885.7 m | 890.6 m |
| Val Gardena Comici I | [Comici 1](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/urn%3Aodhactivitypoi%3Adss%3Alift%3A4_408) | 6.7 m | 40.5 m |

Both 5 Torri records had the same display name and region. Their IDs, station pairs, capacities and reported status differed. Only #4 showed a winter schedule in the sample. It has CC0 metadata and separate valley and mountain coordinates. The [operator’s listing](https://skipasscortina.com/EN/s10-impianti-averau-srl) supports checking the quad first. Matching by name alone could send a live status nearly 900 m away. A universal 30 m cutoff would discard plausible matches here.

- **Food and parking.** [Emilio Comici restaurant](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/smgpoid5ae0185e93711d3a09d006097a8f6ac) and [Monte Pana base parking](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/smgpoi7ccc23da458842c7915eb8615f783f22) have CC0 record metadata and coordinates. The restaurant point is roughly 46 m from the upper Comici 1 station. Check the lot entrance separately.
- **Trail lines.** [3-Tre #11](https://tourism.api.opendatahub.com/v1/ODHActivityPoi/urn%3Aodhactivitypoi%3Adss%3Aslope%3A5_216052) supplied a single position, grade, length, altitude range and season. Its linked KML returned HTTP 403. The [Hub’s licensing guidance](https://docs.opendatahub.com/licensing/) limits record licensing to the record itself. Confirm rights and access to the track before use.
- **France.** Haute-Savoie publishes [marked alpine centerlines](https://www.data.gouv.fr/datasets/pistes-de-ski-alpin-en-haute-savoie) and [lifts with potential intermediate stations](https://www.data.gouv.fr/datasets/remontees-mecaniques-en-haute-savoie). Catalog entries dated December 9, 2025 cite [Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf#page=1). Credit the source and date. Inspect the files and compare with this winter’s inventory before use. Its [gravity-accessible area](https://www.data.gouv.fr/datasets/enveloppe-gravitaire-de-domaine-skiable-alpin-en-haute-savoie-1) includes off-piste terrain.
- **Colorado.** [Summit County’s lift layer](https://gis.summitcountyco.gov/arcgis/rest/services/GIS_SCG_BaseMaps/Basemap_PrISM_Aerial/MapServer/13) supplies named polylines and lift type. The [current Breckenridge map](https://www.breckenridge.com/-/aemasset/digital-experience-assets-library/destination-resorts/breckenridge/mountain-operations/winter-2026-2027/20261103_BR_winter-trail_map_001.pdf#page=1) confirms A-Chair is a triple. The layer page did not establish a season or reuse grant.
- **Whistler.** [Municipal terms](https://www.whistler.ca/municipal-services/maps-and-data/map-terms-of-use-and-support/) distinguish web-map use from separately licensed portal downloads. The [Nordic data](https://portal-rmow.opendata.arcgis.com/api/search/v1/collections/dataset/items/ddf95fef35db4aab8f5bfff676cf7505) describes Lost Lake Park. Keep it separate from the alpine resort. The underlying service returned HTTP 403 during review.

## What an area outline means

The project already has two different representations. The [mountain overview](../scripts/build-resort-terrain.py#L437) builds a simplified convex hull to fit terrain on screen. It can bridge valleys, closures and private land. The 457 [terrain footprints](../data/resort-terrain.json) come from mapped areas. [OpenSkiData](https://www.openskidata.org/) also groups features into areas. Neither representation establishes an operational boundary.

| Meaning | Evidence and consequence |
| --- | --- |
| Approximate area for browsing | [Utah’s state index](https://gis.utah.gov/products/sgid/recreation/ski-areas/) explicitly limits interpretation. [Dataset metadata](https://www.arcgis.com/sharing/rest/content/items/b84f9467fff5430b8a2fca157f45a5cd?f=pjson) describes 14 simplified outlines from 2016/17 under CC BY 4.0. A recent edit to the catalog cannot establish a new boundary. Apply [state credit and disclaimer requirements](https://gis.utah.gov/documentation/policy/license/). |
| Permit, tenure or ownership | [Snowmass’s plan, Appendix C](https://www.fs.usda.gov/media/233346#page=122) describes permitted land outside the operational boundary. [Sasquatch’s plan, page 13](https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/natural-resource-use/all-seasons-resorts/0335300_public_rec_mgmt_plan_final_2020_12_02.pdf#page=13) shows the ski boundary inside a larger Controlled Recreation Area. BC’s [public service](https://delivery.maps.gov.bc.ca/arcgis/rest/services/whse/bcgw_pub_reg_legal_and_admin_boundaries/MapServer/0) includes proposals. Its [metadata](https://catalogue.data.gov.bc.ca/api/3/action/package_show?id=bc-controlled-recreation-areas) says access only. |
| Winter operating limits | [Fernie](https://skifernie.com/discover-fernie/controlled-recreation-area/) explains how a boundary is designated within its tenure. [Angel Fire](https://www.angelfireresort.com/mountain-stats/) lists 1,253 operational and 627 skiable acres. Require a specific definition, issue date, coverage and authoritative geometry. Never resize a polygon to reach published acreage. |
| Open terrain, closures, patrol and hazard management | Keep independent records with effective times. A seasonal outline cannot determine safe travel, avalanche work, rescue availability or today’s access. [Lake Louise](https://www.skilouise.com/explore-winter/winter-ski-ride/lift-runs-parks-status/) directs visitors to posted information. |

For browsing, label a verified approximate footprint as such and keep the camera hull internal. A public operational overlay needs explicit operator confirmation, source permission, a named reviewer, an expiry date and a way to withdraw it. Preserve holes and separate sectors. Without that evidence, link to the official map and safety guidance. Never infer gates, traversable shortcuts or emergency routes from a drawing.


## Permission to use and publish

Treat this as a source review for engineering decisions. Get a rights review before bulk extraction or commercial release where terms are unclear.

- **Operator artwork and directories.** The US Copyright Office distinguishes [facts](https://www.copyright.gov/help/faq/faq-protect.html) from [original cartography and creative selection or arrangement, §919](https://www.copyright.gov/comp3/chap900/ch900-visual-art.pdf#page=36). [EU database rules, Article 7](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A01996L0009-20190606) can also affect substantial extraction or repeated systematic extraction from a protected database. Check local law, access terms, artist rights and supplier contracts separately.
- **Public access.** For example, [Vail’s content terms](https://www.vail.com/policies) limit the ordinary grant to personal, noncommercial use of an unchanged copy and restrict redistribution. A PDF download, a vendor’s interactive map or an accessible service endpoint gives no general assurance of reuse. When unclear, retain the official link and independently sourced facts. Seek permission before bulk processing, sharing artwork, tracing or sending source files to third-party models.
- **Reusable geographic layers.** [OpenSkiData](https://www.openskidata.org/) calls for credits to OpenSkiData / OpenSkiMap, © OpenStreetMap contributors (ODbL), Skimap.org, Who’s On First and © Mapterhorn. Review [ODbL §§4.2–4.6](https://opendatacommons.org/licenses/odbl/1-0/) for attribution, share-alike and the machine-readable offer for publicly used derivatives. The [OSM Foundation’s collective database guidance](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline) specifically discusses combining restaurant lists and removing duplicates. Separate files alone cannot settle license compatibility. Check each combination before merging it.
- **Ask for the underlying data.** Request a season-dated GeoJSON, GeoPackage, KML or point CSV with stable IDs, coordinate system, definitions, version history, allowed uses, attribution and update contact. Ask explicitly about display, modification, caching, redistribution, exports and combining with OSM. For safety information, also request an expiry policy and correction channel.

## How I would build the first version

1. **Make the edition history reliable.** Reconcile the nine manifest entries and review newer local files for Mt. Baker, Mt. T and Muica. Check the 130 older and 162 undated areas in order of visitor demand and known changes. Recheck before winter, at opening and on operator announcements. Where allowed, use conditional requests, record hashes and revisit a changed file even when the URL stays the same. Keep earlier editions for comparison where licensed.
2. **Classify each page and panel.** Prefer a reusable geographic export. For geographic PDFs use frame-specific coordinates. For village plans parse the legend, badges, leader lines and building labels. For panoramas extract names and relative connections. Read embedded text with positions first, then apply rotated OCR to the remaining map regions. Keep the page, bounding box, original language, literal label, code, symbol, color and extraction method. Exclude legends from spatial matches. An optional vision model could flag unfamiliar icons or propose categories with evidence crops. Test it separately. Allow an unknown result and never accept model-generated coordinates.
3. **Resolve real-world identities.** Match within the right resort, sector, activity and season. Keep accent-preserving display names and a normalized search key. Require corroboration for fuzzy names. Store which runs feed each lift and which bases a shuttle or lot serves. Use height, terminal pair, lift type and number to check a lift. Check trail junctions, splits, direction, elevation and grade against geographic paths. Confirm grade symbols with that map’s legend. Only create a junction for a real connection. Keep multiple paths per named trail and multiple buildings per resort.
4. **Review discrepancies.** Show the current and previous evidence beside the candidate geographic feature. Mark each change as addition, rename, replacement, removal, seasonal restriction, unresolved or unchanged. Store the reason, reviewer, date and source IDs. A new drawing of an unchanged route should produce no geographic edit. A missing object or changed name should trigger review.
5. **Release only checked facts.** Keep source, edition, observation date, rights, geometry origin, precision and review state for each claim. A venue may have a confirmed name, a known host building and an unknown entrance. Represent each honestly. Recheck at season rollover or when the source changes. Withdraw expired operational claims even if the building stays.

### Fit with the current project

- Add reviewed lodge and parking positions to the existing [visitor record fields](../../../shared/skiResortAccess.ts) where the record represents one identifiable place. Keep `source` for the operator claim and `mapSource` for the coordinates. Retain the primary marker. Keep an explicit relation between a lot and a separately checked [driving arrival](../data/driving-corridors.json).
- For many facilities, load a small per-area list on selection. Store place ID, area and sector IDs, type, local name, aliases, `insideBuildingId`, `servedBy`, precision and evidence. Show a single building pin with a list of tenants until individual units are verified. Keep lot polygons and large path layers in the terrain tiles. Do not expose draft evidence in public downloads.
- Link verified changes to the [terrain builder](../scripts/build-resort-terrain.py) and the [status matcher](../../../src/features/ski-status/mountainStatus.ts) by stable ID. Retain the current rejection of ambiguous names. Only dated reports should supply opening, closure and grooming status. Extend [map credits and downloads](../../../src/features/ski-status/mapAttribution.ts) with any released derivative and required source notices.

### Proposed pilot and decision criteria

| Stage | Sample | What would justify expanding |
| --- | --- | --- |
| Visitor facilities | Big White, Sun Peaks and Snowbird | Independently enumerate every public lodge, named food venue, public lot and access point on the chosen sheets. Measure how many are extracted, how many suggested matches are right and how many can be located legally. |
| Changes and shared names | Angel Fire, Mt. Baker, Cortina and Val Gardena | Catch the lift replacement, stale map link and duplicate lift name. No incorrect transfer of status or promotion of a proposed feature. Verify lift ends and run junctions independently. |
| Geographic PDFs and boundaries | Nelson Nordic and Fernie | Confirm frame, projection, season, usage rights and independent checkpoints spread across the map. Record withheld errors, including rejects. Keep operational and patrol overlays out of the first release. |

Before scaling, repeat on unseen resorts including a Japanese map, a multilingual shared European map and a Southern Hemisphere edition. Keep those examples out of parser tuning. Count false matches, misses and abstentions by feature type. Separate text recognition, real-world identity, geographic placement and eligibility for publication.

**Proposed thresholds for the pilot.** For the visitor pilot, aim for at least 95% correct suggested identities and 90% recovery of the manually listed public places. Count duplicates as errors. Report sample sizes and separately count which places can be pinned to a verified building or lot. Manually check every published pilot pin, plus every public entrance, operational change and safety claim. A critical mismatch should block that feature class pending investigation.

**Effort estimate.** At an assumed 15 minutes of source checks per area and two minutes per simple candidate, nine areas and 200 candidates would take about nine hours of review. This excludes building the importer, negotiating permission, resolving disputed geometry and independent QA. Track minutes per accepted place and compare against direct manual entry. At 15 minutes each, an initial pass across all 411 mapped areas alone would take about 103 hours. Start where a current directory and geographic data overlap. The measured OCR runtime is small beside this review cost.

## Audit notes

The comparisons used working-file SHA-256 prefixes `4e0c2dcb442e` (2026/27 visitor data), `a72e7c042c69` (2026), `54f16b98c28c` (mountain views) and `85afd9766443` (terrain source). The three alpine test files were `860e8748336d` (Big White), `d256ae7ee3e5` (Mt. Baker) and `17813076427a` (Sun Peaks). The Big White directory was `44ec95e968f1`. Public files and feeds can change in place.

To repeat the archive census, filter `readSkiArchiveIndex` to `kind === 'trail map'`, verify byte counts and SHA-256, then group by digest. Count Unicode alphanumerics in Poppler 26.11.0 `pdftotext` output. Check every PDF page using pypdf 6.21.4 for `/VP → /Measure → /Subtype /GEO` and `/LGIDict`. Three large Whitefish files exceeded an embedded object inspection limit. Page dictionaries were readable for all files. For the OpenStreetMap sample, the source timestamp was December 16 at 21:21:18 UTC. The staging archive and that query snapshot are local research inputs, so a fresh download may produce different totals.

<details>
<summary>Reproducing the terminal comparisons</summary>

For Big White I used a 1,700 × 1,134 rendering. Pixel coordinates start at the upper left. These manual picks identify the two ends in the same order as the corresponding project lift path.

| Lift | First pixel (x, y) | Last pixel (x, y) |
| --- | --- | --- |
| Gem Lake Express | (134, 298) | (724, 126) |
| Falcon Chair | (683, 291) | (829, 133) |
| Powder Chair | (704, 516) | (845, 289) |
| Alpine T-bar | (1068, 426) | (980, 148) |
| Cliff Chair | (1136, 215) | (991, 149) |
| Black Forest Express | (1553, 679) | (1256, 329) |
| Bullet Express | (1365, 706) | (1097, 260) |
| Telus Park Chair | (1294, 597) | (1280, 423) |
| Plaza Chair | (1138, 939) | (1234, 759) |
| Lara's Gondola | (1492, 843) | (1309, 735) |
| Snow Ghost Express | (1117, 928) | (941, 361) |
| Ridge Rocket Express | (1131, 934) | (950, 373) |

For each fold, exclude both ends of one lift. Center all pixel positions on (850, 567) and divide by 550. Convert longitude and latitude to local meters using 111,195 m per degree and a longitude scale factor of cos(49.73°). Fit by least squares for the affine, eight-parameter projective and quadratic models. For the thin-plate spline use an affine tail and the kernel `r² log(r)` without smoothing. Pool the 24 withheld endpoint distances and use linear interpolation for the percentiles.

For Fernie, convert the first viewport’s normalized `/LPTS` through its `/BBox` to page coordinates. Pair with `/GPTS` in latitude and longitude order. Fit an affine transform in local meters at latitude 49.46°. In the cited file the operational path is in `/OC7` and lift lines in `/OC9`. Verify the group names again for a new export.

</details>
