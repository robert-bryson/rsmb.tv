# Second trail and lift check for 14 ski areas

Checked December 18, 2026. The [first review](terrain-sources-2026-12-18.md) left 14 areas without a network in the interactive map.
This check added parts of two ski routes at High Point. The map now shows terrain at 585 of 598 areas.
No additional lift line met both checks for location and ski use.

Open **Visitor information** and select **Trail maps** for the seven new references.
These include club diagrams, interactive maps and one historical study.
Only the seven High Point segments went into the [terrain archive](../data/resort-terrain.json).

## High Point XC Ski Center

The [ski center report](https://www.xcskihighpoint.com/trail-report) lists four routes for skiing.
Scenic View, Cedar Swamp, Lil’ Hammer and Steenykill cover 3, 5, 1 and 6 km respectively.
The [ski association](https://www.paccsa.org/content/high-point-cross-country-ski-center) and [park service](https://dep.nj.gov/parksandforests/park/high-point-state-park/) confirm 15 km.
Lake Marcia and Monument account for the other 10 km in the [pass inventory](https://www.indyskipass.com/our-resorts/high-point-xc-ski-center). Both are snowshoe routes.

The [Indy diagram](https://www.indyskipass.com/sites/default/files/2023-11/High-Point-XC-Trail-Map.png) and the [full-size copy](https://skimap.org/skimaps/view/31448) have the same SHA-256 checksum.
The [map archive](https://skimap.org/SkiAreas/view/17890) lists the edition as 2024.
The [winter route descriptions](https://dspace.njstatelib.org/bitstreams/7120e48f-f5b1-4dc6-9b60-f972487327a1/download#page=20) identify the road sections and the extension past the swamp.
Use the diagram and route descriptions to identify winter use. The [saved coordinates](../data/terrain-supplements.json) come from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), December 17 at 21:20:51 UTC, under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

| Ski route | OpenStreetMap ways | Check |
| --- | --- | --- |
| Cedar Swamp approach | [1102355737](https://www.openstreetmap.org/way/1102355737) | The seasonal approach leads from Park Road to the marked trail. |
| Cedar Swamp loop and approach to junction 13 | [238681364](https://www.openstreetmap.org/way/238681364), [221914911](https://www.openstreetmap.org/way/221914911), [291213250](https://www.openstreetmap.org/way/291213250), [291213251](https://www.openstreetmap.org/way/291213251) | The four sections match [New Jersey State Park Service trail records 11953–11956](https://mapsdep.nj.gov/arcgis/rest/services/Features/Land/MapServer/63/query?objectIds=11953,11954,11955,11956&outFields=OBJECTID,TRAIL_NAME&outSR=4326&f=geojson). One crosses the boardwalk. |
| Cedar Swamp extension | [236342214](https://www.openstreetmap.org/way/236342214) | Junctions 14 and 15 bound the shared Shawangunk Ridge section. Stop at the meeting point of both Monument paths. |
| Scenic View | [84674449](https://www.openstreetmap.org/way/84674449) | The one-way Scenic Drive matches the east side of the winter loop, including the southern bend. Exclude Park Road. |

The seven sections contain about 5.32 km of line. This measures each segment once.
Keep the 15 km ski inventory separate. Do not join the two routes across the lodge or draw a return leg along the main road.
The [Steenykill hiking path](https://www.openstreetmap.org/way/1102901836) runs north of the ski descent. Check for winter tracks for that descent and Lil’ Hammer.

## Other Nordic areas

The [Ontario Trail Network](https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open04/MapServer/19) returned no trail at the Chapleau or Dryden sites. The two Kenora records identify Trans Canada Trail and Rabbit Lake Trail.
The [Steamboat Springs Nordic layer](https://gis.steamboatsprings.net/server/rest/services/ParksAndRec/Nordic/FeatureServer/0) ends west of both Colorado sites.
The [state trail layer](https://services1.arcgis.com/KNdRU5cN6ENqCTjk/ArcGIS/rest/services/CPW_Trails/FeatureServer/1) shows other public paths. Its Fish Creek sections lie west of the touring center loop.

| Area | Evidence and next check |
| --- | --- |
| Chapleau | [Ski Ontario](https://skiontario.ca/resorts/resort/36/) and the [town guide](https://chapleau.ca/UploadedFiles/files/Chapleau-Guide-2023Digital.pdf#page=15) confirm Nordic skiing. Check for a club map that separates the Nordic trails from the downhill runs. |
| Dryden | The [club diagram](https://www.skidryden.com/_files/ugd/b89dfb_f74e9101e228424f80fbd46f585b8c5f.pdf) shows four loops with common sections. The [Jackrabbit Long Loop](https://www.trailforks.com/trails/jackrabbit-long-loop/) has a separate map. A fit to North Road and nearby junctions displaced the chalet by about 200 m. Check club tracks before drawing the loops. |
| Kenora | Compare [map S1 on page 2](https://www.kenora.ca/media/0rrbkh12/kenora_trailguide_2014_-_final.pdf#page=2), the [tourism guide](https://www.experiencelakeofthewoods.com/wp-content/uploads/2023/04/LOTW_TrailGuide.pdf#page=2) and the [club map](https://www.skikenora.ca/wp-content/uploads/2023/12/KNBC-trail-map-2023.pdf). The chalet alone cannot fix the position of the far loops. Check for club coordinates. Exclude the summer shortcut. |
| Scotts Cobble | The [winter diagram](https://www.scottscobblenordic.com/trail-map-conditions) aligns with the buildings and road junction. The [North South Connector](https://www.trailforks.com/trails/north-south-connector-822601/) has a separate track. Check for reusable Nordic lines. The bicycle routes and golf cart paths do not identify the ski loops. |
| Haymaker | [Trailforks](https://www.trailforks.com/region/haymaker-nordic-center-73178/) shows three routes. [Nordic Pulse](https://nordic-pulse.com/ski-areas/US/CO/Haymaker-Nordic-Center) also lists The Range and connecting sections. Check for a reusable operator track file. |
| Steamboat Ski Touring Center | [Trailforks](https://www.trailforks.com/region/steamboat-ski-touring/) includes connectors in its count. The [center report](https://nordic-pulse.com/ski-areas/US/CO/Steamboat-Ski-Touring-Center) identifies Fish Creek Loop and three other trails. Check for a reusable export from this center. |

## Bügls and the six specialty areas

The [Engadin operator guide](https://www.engadin.ch/de/guide/berge-bahnen/kleine-skigebiete/skilift-buegls-in-s-chanf) and [La Plaiv winter guide](https://embed-rech-01.dialog.cm/engadinstmoritz/docs/info_guide_winter_2026_27_la_plaiv) identify the beginner slope at S-chanf.
The [cantonal lift map](https://map.geo.gr.ch/seilbahnen) and the [federal transport layer](https://api3.geo.admin.ch/rest/services/ech/MapServer/identify?geometryType=esriGeometryEnvelope&geometry=9.986,46.599,10.022,46.632&sr=4326&layers=all:ch.swisstopo.swisstlm3d-uebrigerverkehr&returnGeometry=true&tolerance=0) did not locate the pony tow.
The same federal query returned two features at Samedan. Retain the single lift in the statistics. Check for both terminals before adding a line.

The [guided and specialty review](guided-and-specialty-sources-2026-12-18.md) covers Cat Ski Mt. Bailey, CMH Purcell, Mike Wiegele, North Cascade Heli, Snowstar and Stoke Mountain.
The [Wiegele research maps](https://arc.lib.montana.edu/snow-science/objects/ISSW16_O5.03.pdf#page=5) show historical examples.
The app links to the study. It does not display the tracks as current ski runs.
