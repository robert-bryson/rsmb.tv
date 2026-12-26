# Winter visitor access and garage approaches

December 23, 2026 · [Five decisions](bases.csv) · [Junction comparisons](positions.csv) · [Restricted sites](restricted.csv) · [All sectors](sectors.csv) · [All 412 areas](current.csv)

The [subsequent area parking review](../area-parking/README.md) covers the other 306 ski areas. The counts below preserve the baseline for that review.

**Parking remains mapped at 81 of the 84 studied bases (96.4%).** The three remaining bases have different access restrictions. None has sufficient evidence for a public winter parking pin. Visitors can now select an alternative from the lodge, hotel, gondola or station card, including the cafés and services at those locations.

We added two searchable road junctions under **Access**. Select **Avet parking** or **Möslbahn parking garage**. Choose the button for the approach. The junction card links back to the garage. The exact entry lanes and ticket barriers remain unverified.

## Review order and decisions

We took the three zero-parking bases and the two garages with the largest directory offsets in the [preceding review](../base-parking/README.md). We checked Big Sky first, then Grandvalira and Kronplatz in descending published skiable acreage. Mayrhofen has no comparable acreage in the catalog.

| Resort and base | Winter visitor evidence | Map decision |
| --- | --- | --- |
| Big Sky · Moonlight | [Moonlight Basin](https://www.moonlightbasin.com/real-estate/) identifies a private lodge. The [2017 change to members and guests](https://www.explorebigsky.com/moonlight-lodge-goes-private) explains the older public valet claim. The September 2025 USDA image shows a shared court among residences. | Link to Madison Base Lot. Reopen the court review if the club publishes public parking terms. |
| Big Sky · Montage | Big Sky confirms [public dining and shopping](https://www.bigskyresort.com/getting-here/base-areas). The [hotel FAQ](https://www.montage.com/bigsky/faqs/) describes valet only, with a nightly fee. The September 2025 USDA view separates the motor court from both outlying strips. | Link to the paid Exchange Lot in Mountain Village. Verify winter day-visitor valet eligibility and the handoff point before mapping a valet location. [Big Sky also offers free day parking](https://www.bigskyresort.com/getting-here/parking). |
| Grandvalira · Soldeu | The [accessibility guide](https://www.grandvalira.com/en/ski-adapte) identifies P5 Avet. The mapped drive leaves the west end of the aisle and joins a bridge that reaches the [underground garage at the ski platform](https://www.gespro.ad/es/projecte/plataforma-aparcament-soldeu/). The aerial shows the turn and the lanes on the bridge. | Add **Avet P5 parking approach**. Keep Avet and Basers separate. Check P5 entry signs. |
| Kronplatz · Perca | The [ski train](https://www.kronplatz.com/de/planen-buchen/mobilitaet-vor-ort/skizug) connects to Ried. The station has restricted parking and the approach crosses a construction zone. | Link to Reischach gondola parking. [Olang](https://www.kronplatz.com/de/der-kronplatz/service-info/parkplatz) is another option. Keep the two station sites and the two previously reviewed village bays off the public parking map. |
| Mayrhofen · Hochschwendberg | [Mayrhofen](https://www.mayrhofen.at/de/pages/anreise-parken-und-barrierefrei) gives a guest parking window of 07:00–18:00. The [garage directory](https://www.mayrhofen.at/de/service-providers/parkplatz-moeslbahn) gives a 17:00 validation deadline and recommends Horbergbahn for Penken drivers. Esri and [basemap.at](https://maps.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/19/183965/279357.jpeg) show the split driveway. | Add **Möslbahn parking approach** at the road junction. Confirm the inbound branch on site. |

### Perca during the SS49 works

The [railway operator](https://www.rfi.it/it/stazioni/perca-plan-de-corones--percha-kronplatz.html) lists reserved spaces. The [accessibility survey and photos](https://www.suedtirolfueralle.it/it/stazione_perca) document three spaces at the lower apron with access reserved for disability permit holders. The gated upper lot requires a card and has two reserved spaces. [Rentasport](https://www.rentasport.biz/de/percha/skiverleih) and [a local lodging provider](https://www.goennerhof.eu/winter/) describe parking for participating guests.

The [construction team's aerial](https://circonvallazioneperca.it/image/route.webp) shows excavation across the former upper parking area beside the covered bridge. The lower track ends by the bridge and crosses the mapped [construction boundary](https://www.openstreetmap.org/way/1282497695). The [transport plan, page 23](https://www.suedtirolmobil.info/fileadmin/M25.30/M2025-2030_BZG_Pustertal_-_Florian_Knollseisen.pdf#page=23) projected completion in October 2027. That date is a planning estimate. The [two review coordinates](restricted.csv) identify the former lot and the end of the access track. Before publication, obtain the municipality’s current winter detour, permit access and card arrangements.

## Position checks

| Garage | Garage to directory | Junction to directory | Junction to second reference | Garage to junction |
| --- | ---: | ---: | ---: | ---: |
| Avet | 109.2 m | 68.7 m | 7.0 m to the [Avet listing](https://wanderlog.com/es/place/details/11955751) | 163.3 m |
| Möslbahn | 70.7 m | 54.9 m | 2.5 m to the [winter walk start](https://www.zillertal.at/touren/winterwanderung-schwendberg-moeslbahn-nasenalm-brindlingalm) | 30.9 m |

For both junctions we used the first node where the mapped drive joins the road. At Avet the [operator waypoint](https://www.grandvalira.com/en/resort/how-to-arrive-park) falls farther along the parking aisle. At Möslbahn the directory waypoint is near the lift. The first point of the [published GPX](https://www.zillertal.at/api/tours/0d5c16ff-23b0-40d9-a247-25b8b238b68b/gpx) is near the driveway. Both secondary references describe the vicinity. Their separations measure source agreement. Neither establishes the exact entry lane or a GPS error bound. We preserved all earlier pins and the 13 historical waypoint comparisons.

## Search coverage

The 84 studied bases now have **607 destinations on 322 pins**. The 37 mountain sectors retain 68 destinations. Across the 412 areas with map references there are **2,340 visitor destinations on 1,849 pins**. The 294 parking entries at 106 areas still comprise 261 outlined sections, six entrances, five garage locations and 22 approximate sites.

The full index covers **598 resorts and 46,139 features**. Of those features, 40,627 have geometry and 5,512 are listings. Only Access changed, from 427 to 429. The [previous category breakdown](../base-parking/README.md#search-coverage) includes all other search sources. The visitor inventory counts colocated destinations individually.

## Reproduction and archive

The [review input](batch-01.json) records the source URLs, checksums, graph references, restrictions and next checks. The [replay](../../../scripts/visitor_parking_access.py) checks the three missing bases and two prior garage offsets, verifies the archived sources and road connections, and regenerates the tables. Use the [working cache](../README.md) and the staged assets. The affected original batches are 1, 9 and 35.

```sh
python3 -B projects/ski-status/scripts/visitor_facilities.py
npm run test:ski-terrain
npx --no-install vitest run src/test/skiResortPlaces.test.ts src/test/skiStatusRoadApproaches.test.ts
```

The local manifest at `.cache/ski-status-nas/assets/manifests/20261224T075327Z.json` indexes 37 files. The hotel FAQ was readable on the web but returned HTTP 403 on direct download. The archive labels that file as a review note. The NAS copy remains pending.

Geography © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Aerial sources include USDA NAIP, Esri World Imagery, basemap.at and the Perca bypass project. The review date is separate from the dates of the photographs.
