# Winter parking review

The [next review](../parking-snow/README.md) checked all 15 outstanding sites against winter imagery and plans. It added seven partial outlines. The figures below preserve the earlier review.

December 24, 2026 · [All 44 decisions](locations.csv) · [Parking by area](areas.csv) · [15 open locations](followups.csv) · [Batch totals](batches.csv) · [All visitor categories](current.csv)

**29 of the 44 approximate markers now have an outline.** Four use existing mapped parking geometry. At 25 others we outlined the part of the lot that we could identify on a government aerial and check against a second view. Twelve pins moved. The other 17 new outlines surround an existing pin.

We reviewed 37 ski areas. At 23, all the reviewed markers now have outlines. The 15 approximate markers are at the other 14 areas, including two at Alpe Cimbra. The [four areas without any supported parking pin](../area-parking/README.md#four-areas-without-a-pin) are separate.

| Measure across 412 areas with maps | [Before](../parking-precision/README.md) | [After](areas.csv) |
| --- | ---: | ---: |
| Areas with parking of any precision | 408 | 408 |
| Areas with an outline, garage or garage entrance | 378 | 395 |
| Areas with only approximate parking | 30 | 13 |
| Mapped lot outlines | 530 | 534 |
| Sections drawn on aerials | 25 | 50 |
| Garage markers | 23 | 23 |
| Garage entrances | 6 | 6 |
| Approximate parking pins | 44 | 15 |
| **All visitor parking pins** | **628** | **628** |

## Five batches

The queue includes every parking pin recorded as an approximate site after the [previous review](../parking-precision/locations.csv). It includes 22 from that review, 14 from the earlier [base parking study](../base-parking/locations.csv) and eight from the original visitor inventory. The first 29 locations cover 24 areas with published acreage, from 1,819 acres at Silverton down to 28 at Snowstar. We then used lift count and area ID for 13 areas with no published acreage, starting with SkiWelt. All of a resort’s locations stayed in the same batch.

| Checkpoint | First and last areas | Areas | Pins | Moved | Mapped lots | Aerial sections | Approximate left overall |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [358](batch-01.json) | Silverton to Kvitfjell | 7 | 9 | 4 | 1 | 6 | 37 |
| [359](batch-02.json) | Zao Onsen to Hakuba Iwatake | 6 | 9 | 1 | 2 | 5 | 30 |
| [360](batch-03.json) | Blue Knob to Cuchara | 10 | 10 | 1 | 0 | 6 | 24 |
| [361](batch-04.json) | Snowstar to Bruson | 6 | 8 | 5 | 1 | 5 | 18 |
| [362](batch-05.json) | Black River Basin to Williams Lake | 8 | 8 | 1 | 0 | 3 | 15 |

The [location records](locations.csv) retain the original names and 36 named sectors. Eight earlier records have no assigned sector. A sector is a label in the visitor inventory. The separate [84-base study](../parking-access/sectors.csv) still has parking at 81 bases.

## How the evidence changed the map

- At Shiga Kogen the [2026/27 Yakebitaiyama plan](https://www.shigakogen.gr.jp/manage/wp-content/uploads/2026/11/Yakebi2627.pdf) and [hotel diagram](https://www.princehotels.co.jp/file.jsp?id=531919) distinguish three day lots from hotel arrivals. The No. 1 and West markers moved 17.4 and 19.3 m. No. 2 stayed in place.
- At [Sunlight](https://sunlightmtn.com/explore/parking-shuttles/) the pin moved 15.2 m inside the main gravel bank. At [WhitePIA Takasu](https://whitepia.jp/access/) the pin moved 21.2 m from the unstriped edge toward marked spaces. At [Snowstar](https://skisnowstar.com/getting-here-and-parking.html) a snow-covered view showed a ridge beside the original point. The pin moved 7 m north into the cleared strip.
- At [Tognola](https://www.tognola.it/inverno/inverno-servizi-e-informazioni-utili/inverno-orari-skibus-e-parcheggi/) the outdoor pin moved 13.7 m away from the bend into a short row visible in the 2015 provincial flight. Another aerial confirms open gravel there. The garage ramp and current plowing limits remain unverified.
- At [Mount Evergreen](https://www.skikenora.ca/wp-content/uploads/2023/12/KNBC-trail-map-2023.pdf), Ontario imagery confirms the apron between the water and the chalet. The existing pin stayed inside the section. At Scotts Cobble, two flights and the [Nordic trail map](https://www.scottscobblenordic.com/trail-map-conditions) supported an 8.5 m move to a striped row.

## Position checks

**Movement** ranged from 4.9 to 33.3 m among the 12 changed pins. Median movement was 16.3 m. **Clearance** is the shortest signed distance to the selected outline. Among the 29 new outlines, seven previous pins fell outside. All 29 are now inside. Median clearance rose from 4.2 to 6.1 m, with a final minimum of 2.1 m. A pin outside a partial section may still have been in the larger lot.

**Published coordinates** were available for nine locations. Five came from earlier reviews. The [Zao parking page](https://zaomountainresort.com/parking/) led to three additional targets and [Hakuba Sanosaka’s parking map](https://sanosaka.jp/access/) provided another. Each distance below compares the map pin with the same source before and after this pass.

| Reference | Before | After | Interpretation |
| --- | ---: | ---: | --- |
| [Plangenbrugg](https://eggental.com/de/infos/parkplatz-kabinenbahn-welschnofen_48316) | 29.5 m | 4.0 m | South Tyrol’s 2023 aerial shows opposing rows. The new point is on the outer row, clear of the aisle and wooded slope. |
| [Curala P3](https://www.verbier.ch/pratique/shop-magasins-et-boutique/parking-de-curala-le-chable-fr-2793482/) | 4.4 m | 3.5 m | The tourism point is just outside the selected row. The [municipality](https://www.valdebagnes.ch/mobilite/48695) lists 45 spaces. The full P3 boundary remains uncertain. |
| [Sanosaka P1](https://www.google.com/maps/d/embed?mid=10Qchm5iOfp2JOQD2xQRdsjGj1X3STt0&ehbc=2E312F) | 6.0 m | 6.0 m | Both points are in the western lot. The original combined name remains searchable. P2 is farther east. |
| [Rochebrune](https://www.megeve-tourisme.fr/commerce-service/parking-aerien-de-rochebrune/) | 7.9 m | 7.9 m | The public surface strip lies beside the garage. The pin remains within that strip. |
| [Reisen Plaza](https://haveagood.holiday/spots/3295684/map) | 15.5 m | 15.5 m | Both points are inside the small visitor court. Check restrictions before using it for skiing. |
| [Ravaisch](https://www.samnaun.ch/de/parkplatz-bergbahnen-samnaun-ravaisch) | 26.2 m | 26.2 m | The published point falls beyond the riverside section. The pin stays away from the bridge and bus approach. |
| [Zao P1](https://netcamcam.net/zao-parking/public/) | 27.5 m | 27.5 m | Both points fall inside the same mapped terrace. |
| [Zao P4](https://netcamcam.net/zao-parking/public/) | 33.9 m | 33.9 m | The map target is toward the station, south of the parking bank. |
| [Zao P5](https://netcamcam.net/zao-parking/public/) | 55.9 m | 55.9 m | The operator link points toward the ropeway station. Keep the marker on the visible bays. |

The published references represent a mix of lots, stations and visitor destinations. A comparison point can also influence the choice of row. These checks cannot establish average GPS error. The [CSV](locations.csv) keeps movement, outline clearance, distance to the published point and that point’s own clearance in separate columns. Blank fields mean the comparison was unavailable.

## Remaining checks

The [follow-up list](followups.csv) records a specific next check, coordinates and source links for each site. Revisit the largest areas first when new evidence appears.

| Need | Locations | Evidence that could settle it |
| --- | --- | --- |
| Separate buses, turnarounds and visitor rows | Silverton, Kvitfjell, Eaglecrest, Asessippi, Brides-les-Bains, Murray Ridge | A signed winter traffic plan or a snow-season aerial with parked vehicles. The [Olympe shuttle schedule](https://static.apidae-tourisme.com/filestore/objets-touristiques/documents/70/200/43829318/Horaire+EN+-+1912+au+2603.pdf) confirms the stop. Public parking limits are unclear. |
| Establish the plowed edge or permitted use | Baldy, Whitecap, Shames, Mount Cain, Meadow Loop | A snow-clearing plan or geotagged photo showing the division between ordinary parking and other traffic. [Mount Cain’s diagram](https://www.mountcain.com/wp-content/uploads/2026/11/parking-lot-map-980x385-1.jpg) separates staff and public areas. [Plowing can cover only part of the lot](https://www.mountcain.com/opening-update-closed-dec-19-20-friday-decision-for-dec-21-23-parking-hill-access/). |
| Verify a changed site | Fondo Piccolo, Fiorentini Coston, Williams Lake | A winter plan after the ground works, parking expansion or lodge opening. |
| Locate a pickup sign | Island Lake | A photo of the signed lower gate or operator coordinates for pickup. The [winter directions](https://www.islandlakelodge.com/directions) and imagery leave two adjoining clearings possible. |

## Search coverage

Search contains 598 resorts and 46,301 features. Of these features 40,962 have map positions and 5,339 are listings. All 2,185 visitor pins and 2,676 visitor destinations remain searchable. The 628 visitor parking pins are part of 633 positioned parking results across all sources, alongside 453 parking listings. Try **Plangenbrugg gondola parking**, **P5 Yokokura ropeway parking** or **Curala parking P3** in the feature menu.

## Evidence and replay

The [review script](../../../scripts/visitor_winter_parking.py) runs after the [earlier parking review](../parking-precision/README.md). It checks source bytes, the original records, published coordinates, image bounds and each selected pixel. We traced 25 sections. We used nine USDA NAIP images, nine GSI Japan tiles and two swisstopo tiles. IGN France, basemap.at, South Tyrol, Trentino and Ontario each supplied one image. The four existing geometries use © OpenStreetMap contributors. The 1995–2004 British Columbia imagery helps identify roads and clearings. It cannot establish current winter use.

Every review includes an earlier frame and a new view. All 29 new outlines also have supplementary imagery. Different exports can share a flight. A review date records when we checked the evidence. Only a known capture date is recorded as a flight date. Some of the 155 archived views show the edges of flight coverage at Scotts Cobble. The selected row is visible in both years. Plans convey winter use, while georeferenced images or mapped boundaries provide the coordinates. Sections indicate a portion of a lot. Follow posted signs for entrances, closures and restrictions.

From the repository root with the [working cache](../README.md) and local asset library available, run the following commands. Adding `--write` to the first command regenerates the data and CSV files.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
python3 -B projects/ski-status/scripts/visitor_parking_report.py --winter
npm run test:ski-terrain
npx --no-install vitest run src/test/skiResortPlaces.test.ts src/test/skiStatusRoadApproaches.test.ts
```

Open `.cache/ski-status-facilities/winter-parking.html`. You can switch images or hide overlays. The filters show movement, initial gap, method and open checks. The [viewer generator](../../../scripts/visitor_parking_report.py) without `--winter` still reconstructs the earlier 65 cases.

The five batch files reference their original evidence manifests. The combined local manifest at `.cache/ski-status-nas/assets/manifests/20261224T190801Z.json` indexes 244 verified files, including 17 previously archived trail maps and 17 supplementary plans and photos. Eight of the trail maps have no stated edition. The network archive copy is pending.
