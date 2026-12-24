# Trail and lift sources for 24 ski areas

Checked on December 18, 2026. These IDs were in [areas.json](../data/areas.json) and absent from [resort-mountains.json](../data/resort-mountains.json) at the start of the review.

The [follow-up review](terrain-follow-up-2026-12-18.md) covers the 14 remaining areas. It adds High Point and records the sources for the other 13.

## Interactive map

Ten areas gained trail or lift lines. Coverage increased from 574 to 584 of 598 areas.
These figures count mapped segments. A named trail can have several segments. An operator can also count multiple gondola sections as one lift.

| Area | Lines added to the resort view | Scope |
| --- | --- | --- |
| Brides-les-Bains | 3 gondola sections | Olympe from Brides to Méribel. Keep the published lift count of two. Exclude the surrounding pistes. |
| Catamount Outdoor Family Center | 25 Nordic segments | Includes the lighted loop from the Hub. Excludes snowshoe paths, the sled hill and bike-only trails. |
| Crosscut Mountain Sports Center | 78 Nordic segments | Use the Nordic trails in the [Bridger Bowl sector](https://openskimap.org/?obj=fef67ddf6ff39f1d90e8b4152933479fe7258284). Exclude downhill runs and lifts. |
| Dutch Hill Recreation Area | 4 touring segments | Skin track, Dutch Meadows, Yankee Doodle and Lift Line. The Dyke way has conflicting direction tags. |
| Enchanted Forest | 14 Nordic segments | Main trails and East Area dog trails. Exclude snowshoe routes. |
| Garnet Hill | 37 Nordic segments | Paths that match the winter map. Exclude summer bike loops and nearby hiking trails. |
| Island Lake Catskiing | 112 downhill segments | [Guided terrain](https://openskimap.org/?obj=74623b63f9f57ed692fc1db5ce61f4bec0682cd7). Exclude Nordic trails, lifts and skier animation. |
| Plain Valley Ski Trails | 21 Nordic segments | [Plain Valley sector](https://openskimap.org/?obj=88b87ec9-0c12-5481-88ad-7ce3777f5eb2), including Meadow Loop, Mill Hill and Stonewater. |
| Survih, Samedan | 2 runs and 2 lifts | Survih Ost and West, the T-bar and the short beginner lift. The operator lists a third lift. Its path is unconfirmed. |
| Turpin Meadow Ranch | 26 Nordic segments | [Ranch sector](https://openskimap.org/?obj=2d2e0f35-c7bc-5090-9e20-24b2ba1cefc6) with seven trail names. Exclude fat-bike trails. |

The archive gained 239 run features and two lift stations. The new resort views also share five lift lines and 80 run features with existing resorts. The archive stores each shared feature once.

The [OpenSkiData source](https://www.openskidata.org/#downloads) is dated December 13. The [supplements](../data/terrain-supplements.json) identify the selected features and 80 additional paths from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
For each path, append its numeric ID to `https://www.openstreetmap.org/way/`. Check its geometry against the December 17 snapshot at 21:20:51 UTC. Coordinates use longitude first. The three sections of Night Trail use the same spelling.

## Areas without interactive lines after the first review

| Areas | Evidence and next check |
| --- | --- |
| Dryden Nordic, Kenora Nordic | The clubs publish winter maps. The nearby lift and run data belong to the downhill facilities. Look for separate club tracks. |
| Haymaker, Steamboat Ski Touring Center | Open the two Nordic Pulse maps from **Trail maps**. Check for operator permission or a separate open dataset before import. |
| High Point, Scotts Cobble | Check for winter tracks. High Point's hiking paths and Scotts Cobble's bicycle paths do not establish the groomed loops. |
| Chapleau Nordic | Check for a separate Nordic map. The published distance cannot locate the trails. |
| Bügls, S-chanf | Check for the pony tow endpoints. The Nordic marathon tracks cross a different course. |
| Cat Ski Mt. Bailey, CMH Purcell, Mike Wiegele, North Cascade Heli | Check for operator-approved run lines. The guided zones and published counts give no fixed routes. |
| Snowstar | Keep the historical diagram for reference. Recheck the operating status before adding any ski lifts. |
| Stoke Mountain | The indoor training machines have no outdoor trail network to plot. |

## Operator sources

The links document what each operator or local authority publishes. A trail count, a drawing or a guided skiing boundary alone cannot establish a route on the ground. [Nordic Pulse’s terms](https://www.nordic-pulse.com/terms-conditions) require approval to reuse its data outside the platform. The six Nordic Pulse maps below are links for viewing.

| Area ID | Map or inventory | What it covers |
| --- | --- | --- |
| `brides-les-bains` | [Live map](https://www.les3vallees.com/en/live/lifts-and-trails-opening/brides-les-bains) · [Route PDF](https://www.les3vallees.com/media/download/itineraire-destination-courchevel-1850-depuis-brides-les-bains.pdf) | The [gondola schedule](https://www.meribel.net/en/practical-information/navette-meribus/) lists Olympe 1 from Brides and Olympe 2 from Les Allues and Le Raffort. The map also shows Méribel’s pistes. |
| `cat-ski-mount-bailey` | [Operator description](https://diamondlake.net/winter-recreation/cat-ski-mt-bailey/) · [Ski Oregon inventory](https://www.skioregon.org/ski-areas/cat-ski-mt-bailey/) | Guided snowcat skiing on 6,000 acres. Ski Oregon lists zero lifts and no fixed run count. |
| `catamount-outdoor-family-center` | [Club map PDF](https://catamountoutdoor.org/wp-content/uploads/2021/09/Catamount-Trail-Map_2021.pdf) · [Nordic Pulse](https://www.nordic-pulse.com/ski-areas/US/VT/Catamount-Outdoor-Family-Center) | The [Williston center](https://catamountoutdoor.org/winter/cross-country-ski/) grooms over 35 km for classic and skate skiing. Its [multi-use map](https://catamountoutdoor.org/maps-conditions/) also covers biking. |
| `chapleau-ski-club-nordic` | [Ski Ontario inventory](https://skiontario.ca/resorts/resort/36/) · [Town guide PDF](https://chapleau.ca/UploadedFiles/files/Chapleau-Guide-2023Digital.pdf#page=15) | The club maintains over 11 km of Nordic trails and separate downhill terrain. No Nordic route map found in either source. |
| `cmh-purcell` | [Terrain overview](https://www.cmhheli.com/destinations/purcell) · [Tenure map](https://www.cmhheli.com/heli-skiing/day-heli-skiing) | More than 250 guided helicopter runs across 495,000 acres. The tenure describes the operating area. |
| `crosscut-mountain-sports-center` | [Wide trail JPG](https://www.crosscutmt.org/s/2026-27-Ski-Trail-Map_Digital.jpg) · [Narrow trail JPG](https://www.crosscutmt.org/s/2026-27-Narrow-Gauge-Trail-Map_Digital.jpg) · [Nordic Pulse](https://nordic-pulse.com/ski-areas/US/MT/Crosscut-Nordic-Ski) | [Trail descriptions](https://www.crosscutmt.org/winter-trail-descriptions) separate 35 km of wide skate and classic trails from 9.5 km of narrow trails shared with classic skiers. |
| `dryden-ski-club-nordic` | [Club PDF](https://www.skidryden.com/_files/ugd/b89dfb_f74e9101e228424f80fbd46f585b8c5f.pdf) · [Nordic page](https://www.skidryden.com/cross-country-skiing) | About 20 km for classic and skate skiing. Page 2 flags a retired loop. Keep the club’s downhill facilities separate. |
| `dutch-hill-recreation-area` | [GeoPDF](https://www.dhash4vt.org/_files/ugd/957b08_bd7e2bdf61824f8ca76beff1ef47e9ea.pdf) · [KMZ and print map](https://www.dhash4vt.org/maps) | The [local chapter](https://www.dhash4vt.org/) maintains human-powered terrain. The winter 2023 map marks the uptrack and descents. The KMZ contains a georeferenced JPEG overlay with no line features. |
| `enchanted-forest-xc` | [Two map images](https://www.enchantedforestxc.com/trail-map) · [Indy Pass](https://www.indyskipass.com/our-resorts/enchanted-forest-xc) | The operator lists 45 ski trails plus separate glades and snowshoe routes. Indy lists 35 trails. |
| `garnet-hill-xc` | [Winter PDF](https://www.garnet-hill.com/wp-content/uploads/2025/12/Ski-Map-Dec-18-2025.pdf) · [Avenza GPS map](https://store.avenza.com/products/garnet-hill-ski-trails-garnet-hill-lodge-map) | [Garnet Hill](https://www.garnet-hill.com/outdoor-center/winter-sports/trail-map/) reports over 50 km of groomed trails and distinguishes ungroomed routes. The GPS map is for use in Avenza. |
| `haymaker-nordic-center` | [Operator report](https://nordicski.net/haymaker-nordic-center/) · [Indy Pass](https://www.indyskipass.com/our-resorts/haymaker-nordic-center) · [Nordic Pulse](https://nordic-pulse.com/ski-areas/US/CO/Haymaker-Nordic-Center) | Haymaker has four trails and 13 km at 34855 US-40. The [city Nordic page](https://www.steamboatsprings.net/1449/Nordic-Center) covers Howelsen Hill, a different trail system. |
| `high-point-xc-ski-center` | [Trail inventory](https://www.xcskihighpoint.com/trail-report) · [Map page](https://www.xcskihighpoint.com/trail-map) · [NJ park GIS](https://mapsdep.nj.gov/arcgis/rest/services/Features/Land/MapServer/63) | Four classic and skate routes. Lake Marcia and Monument are snowshoe routes. The map image returned HTTP 403. The state layer maps general park paths and lacks a ski designation. |
| `island-lake-cat-skiing` | [Embedded terrain booklet](https://www.islandlakelodge.com/catski-terrain) · [Guided skiing](https://www.islandlakelodge.com/catskiing/book) | Snowcat access to over 7,000 acres. The [FAQ](https://www.islandlakelodge.com/catskiing/faq) describes a typical day’s descents. |
| `kenora-nordic-biathlon-club` | [Trail PDF](https://www.skikenora.ca/wp-content/uploads/2023/12/KNBC-trail-map-2023.pdf) · [Club inventory](https://www.skikenora.ca/cross-country/about-kenora-nordic-biathlon-club/) | Over 20 km of trails. The map labels 11 winter routes, distinguishes classic from skate and marks lit trails. Exclude Summer Shortcut. |
| `mike-wiegele-heli` | [Fact sheet PDF](https://www.wiegele.com/sites/default/files/inline-files/MWHS%20Fact%20Sheet.pdf) · [Guiding terrain image](https://www.wiegele.com/whats-new/latest-news/mikes-message-the-dream-continues) | 553 named heli-ski runs. The [daily list](https://www.wiegele.com/) identifies runs skied that day without route lines. |
| `north-cascade-heli` | [Terrain zones and photographs](https://heli-ski.com/index.php/terrain) · [Indy Pass](https://www.indyskipass.com/our-resorts/north-cascade-heli) | Guided helicopter access. Indy lists 100 trails. The operator names examples in Liberty Bowl, including Madison Avenue and Spire Gully. |
| `plain-valley-ski-trails` | [2026–27 map](https://www.skiplain.com/maps) · [Print PDF](https://www.skiplain.com/_files/ugd/8c1def_65c3d41731b04b5b8b9c73e792be35b9.pdf) · [Nordic Pulse](https://nordic-pulse.com/ski-areas/US/WA/Plain-Valley-Ski-Trails) | [Plain Valley](https://www.skiplain.com/) reports 25 km of groomed trails. The same map page also links nearby ski areas. |
| `s-chanf-buegls` | [Engadin lift description](https://www.engadin.ch/en/guide/mountains-railways/small-ski-resorts/buegls-ski-lift-in-s-chanf) · [Graubünden slope report](https://www.graubuenden.ch/de/aktivitaeten/winter/skifahren/skigebiete/s-chanfengadin) | One pony tow serves the 500 m Bügls beginner slope. The regional description distinguishes the Nordic marathon route. |
| `samedan-survih` | [Engadin lift information](https://www.engadin.ch/en/guide/mountains-railways/small-ski-resorts/survih-ski-lift-in-samedan) · [Piste list](https://www.engadin.ch/en/reports/snowsports-report?tab=slopes) | The [swisstopo tile](https://vectortiles.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/14/8640/5793.pbf) shows two tows (IDs 666 and 14682). Engadin also lists a carpet and two easy pistes, Survih Ost and Survih West. |
| `scotts-cobble-nordic-center` | [Embedded trail PDF](https://www.scottscobblenordic.com/trail-map-conditions) · [Center description](https://www.scottscobblenordic.com/home) | The Lake Placid center reports over 15 km of groomed multi-use trails. The embedded map is dated February 2024. |
| `snowstar` | [Winter diagram PDF](https://www.skisnowstar.com/trail-map.pdf) · [Season notice](https://www.skisnowstar.com/) | The diagram lists 15 runs, two quad chairs, two double chairs, one rope tow and a ski-school carpet. A separate carpet serves tubing. The 2026–27 notice advertises tubing only. |
| `steamboat-ski-touring-center` | [Center report](https://nordicski.net/steamboat-ski-touring-center/) · [Nordic Pulse](https://nordic-pulse.com/ski-areas/US/CO/Steamboat-Ski-Touring-Center) | Over 15 km of groomed trails at 1230 Steamboat Boulevard. The [shared report](https://nordicski.net/grooming-report/) separates this center from Haymaker. |
| `stoke-mountain` | [Indoor facility overview](https://www.stokemountain.com/) · [Indy Pass inventory](https://www.indyskipass.com/our-resorts/stoke-mountain) | Indy lists one lift and 15 trails. The operator describes indoor training machines, a beginner slope and a terrain park. No geographic trail map found. |
| `turpin-meadow-ranch` | [Trail map](https://turpinmeadowranch.com/adventures/nordic-ski/) · [Winter program](https://turpinmeadowranch.com/adventures/winter/) · [Nordic Pulse](https://nordic-pulse.com/ski-areas/US/WY/Turpin-Meadow) | The ranch distinguishes 20 km of groomed Nordic track from five miles of dedicated fat-bike singletrack. |

For Samedan, the [Swiss base map](https://docs.geo.admin.ch/visualize-data/vector-tiles.html) stores both lines in `transportation` with `class=drag_lift` and uses `api_id` for the identifiers. [Base map credits](https://www.geo.admin.ch/en/vector-tiles-service-available-services-and-data) © swisstopo, © FDFA, © FOEN, © FOCP, © SAC, © Naturefriends Switzerland, © opentransportdata.swiss.
