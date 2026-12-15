# Ski-status acreage review queue

December 15, 2026

Use the catalog and latest batch checkpoints to pick due cases. Re-rank an area when a verified source supplies its acreage. Record completed checks and any remaining evidence in the batch log. [Catalog](../data/areas.json) · [Batch checkpoints](data-quality-log.jsonl)

This queue uses historical downhill classifications. Seasonal closures affect the app filters only.
The release corrections did not change acreage or the next case. [Review log](data-quality-log.md)

## 4 ranked downhill areas with deferred core fields

| Area | Published skiable acres | Open core fields |
| --- | ---: | --- |
| Megève Ski Area | 800.6 | Trail count, Vertical drop |
| Lake Songhua Resort | 593.1 | Base elevation |
| Mona Yongpyong | 272.7 | Base elevation |
| Yunding Snow Park | 197.6+ | Base elevation, Summit elevation, Vertical drop |

## 81 downhill catalog entries without published acreage

The latest pass through this queue reached both Snowriver mountains. The batch log gives the evidence and next check for each acreage deferral.

| Area | Catalog ID | Country | Other open core fields |
| --- | --- | --- | --- |
| Galtür | `galtuer` | AT | None |
| Innsbruck Region | `innsbruck-region` | AT | Trail count, Base elevation, Summit elevation |
| Kappl | `kappl` | AT | None |
| Lech am Arlberg | `lech-am-arlberg` | AT | Lift count |
| Mayrhofen / Hippach | `mayrhofen` | AT | None |
| Oberstdorf Kleinwalsertal Bergbahnen | `oberstdorf-kleinwalsertal-bergbahnen` | AT | None |
| Petzen | `petzen` | AT | None |
| Rauriser-Hochalmbahnen | `rauriser-hochalmbahnen` | AT | None |
| See | `see` | AT | None |
| SkiWelt | `skiwelt` | AT | None |
| Spieljoch | `spieljoch` | AT | None |
| St. Anton am Arlberg | `st-anton-am-arlberg` | AT | Lift count |
| St. Christoph am Arlberg | `st-christoph-am-arlberg` | AT | None |
| St Johann in Tirol | `st-johann-in-tirol` | AT | None |
| Steinplatte | `steinplatte` | AT | None |
| Stuben am Arlberg | `stuben-am-arlberg` | AT | None |
| Zürs am Arlberg | `zuers-am-arlberg` | AT | Lift count |
| Murray Ridge Ski Area | `murray-ridge-ski-area` | CA | None |
| Andermatt – Gemsstock | `andermatt-gemsstock` | CH | None |
| Andermatt – Sedrun | `andermatt-sedrun` | CH | None |
| Bergbahnen Hohsaas | `bergbahnen-hohsaas` | CH | None |
| Bruson | `bruson` | CH | None |
| St. Moritz – Corvatsch | `corvatsch` | CH | None |
| Crans-Montana Mountain Resort | `crans-montana` | CH | None |
| St. Moritz – Diavolezza / Lagalb | `diavolezza-lagalb` | CH | None |
| Disentis 3000 | `disentis` | CH | None |
| Engstligenalp | `engstligenalp` | CH | None |
| Müsella – La Punt | `la-punt-muesella` | CH | None |
| La Tzoumaz | `la-tzoumaz` | CH | None |
| Leukerbad Torrent Ski Resort & Gemmi Resort | `leukerbad-torrent-ski-resort-gemmi-resort` | CH | None |
| Maloja | `maloja` | CH | None |
| Nendaz | `nendaz` | CH | Exact trail count |
| Languard – Pontresina | `pontresina-languard` | CH | Trail count |
| Bügls – S-chanf | `s-chanf-buegls` | CH | Base elevation, Summit elevation, Vertical drop |
| Survih – Samedan | `samedan-survih` | CH | None |
| Thyon | `thyon` | CH | Exact trail count |
| Tschiertschen - Chur | `tschiertschen-chur` | CH | None |
| Verbier | `verbier` | CH | Exact trail count |
| Veysonnaz | `veysonnaz` | CH | Exact trail count |
| Zermatt Matterhorn | `zermatt-matterhorn` | CH | None |
| Zuoz / Pizzet | `zuoz-pizzet` | CH | None |
| Malá Úpa | `mala-upa` | CZ | None |
| Brévent / Flégère | `brevent-flegere` | FR | None |
| Brides-les-Bains | `brides-les-bains` | FR | Olympe gondola access. Local downhill statistics are inapplicable. |
| Domaine skiable des Contamines | `domaine-skiable-des-contamines` | FR | None |
| Grands Montets | `grands-montets` | FR | None |
| Les Houches – Saint-Gervais | `les-houches` | FR | None |
| Les Menuires | `les-menuires` | FR | Exact trail count |
| Portes du Soleil | `portes-du-soleil` | FR | None |
| Saint-Martin-de-Belleville | `saint-martin-de-belleville` | FR | Exact trail count |
| 3 Zinnen Dolomites | `3-zinnen-dolomites` | IT | None |
| Alpe Cimbra – Folgaria / Lavarone | `alpe-cimbra` | IT | None |
| Alpe Lusia / San Pellegrino | `alpe-lusia-san-pellegrino` | IT | None |
| Alta Badia | `alta-badia` | IT | None |
| Cervino Ski Paradise | `cervino-ski-paradise` | IT | None |
| Madonna di Campiglio | `madonna-di-campiglio` | IT | None |
| Monterosa Ski | `monterosa-ski` | IT | None |
| Paganella Ski | `paganella-ski` | IT | None |
| Pejo 3000 | `pejo-3000` | IT | None |
| Pinzolo | `pinzolo` | IT | None |
| Pontedilegno-Tonale | `pontedilegno-tonale` | IT | None |
| Rio Pusteria / Bressanone | `rio-pusteria-bressanone` | IT | None |
| San Martino di Castrozza / Rolle Pass | `san-martino-rolle-pass` | IT | None |
| Val di Fassa / Carezza | `val-di-fassa-carezza` | IT | None |
| Val di Fiemme / Obereggen | `val-di-fiemme-obereggen` | IT | None |
| Aomori Spring Ski Resort | `aomori-spring-ski-resort` | JP | None |
| Canmore Ski Village | `canmore-ski-village` | JP | None |
| Mt.T by Hoshino Resorts | `mt-t` | JP | None |
| Nayoro Piyashiri Ski Resort | `nayoro-piyashiri-ski-resort` | JP | None |
| Okunakayama Kogen | `okunakayama-kogen` | JP | None |
| Palcall Tsumagoi Resort | `palcall-tsumagoi-resort` | JP | None |
| Norefjell Ski Resort | `norefjell-ski-resort` | NO | None |
| Stranda Ski Resort | `stranda-ski-resort` | NO | None |
| Björkliden | `bjorkliden` | SE | None |
| Riksgränsen | `riksgransen` | SE | None |
| Stöten i Sälen | `stoten-i-salen` | SE | None |
| Big Moose | `big-moose` | US | None |
| Crystal Ridge | `crystal-ridge` | US | None |
| Quarry Road Trails | `quarry-road-trails` | US | Summit elevation |
| Snowriver Mountain Resort – Black River Basin | `snowriver-mountain-resort-black-river-basin` | US | None |
| Snowriver Mountain Resort – Jackson Creek Summit | `snowriver-mountain-resort-jackson-creek-summit` | US | None |

## 62 specialty venues without a skiable acreage figure

Specialty reviews have reached Devil’s Thumb Ranch. Resume with Dog Creek Lodge & Nordic Center.

Check which measures apply to each venue. Use guided terrain acreage for heli- and cat-skiing and Nordic distance for cross-country trails when those measures are published. [Measurement rules](../readme.md#comparable-mountain-statistics)

| Area | Catalog ID | Activity | Country |
| --- | --- | --- | --- |
| Island Lake Catskiing | `island-lake-cat-skiing` | cat skiing | CA |
| Cat Ski Mt. Bailey | `cat-ski-mount-bailey` | cat skiing | US |
| Black Jack Cross Country Ski Club | `black-jack-cross-country-ski-club` | cross country | CA |
| Caledonia Nordic Ski Club | `caledonia-nordic-ski-club` | cross country | CA |
| Chapleau Ski Club Nordic Trails | `chapleau-ski-club-nordic` | cross country | CA |
| Dryden Ski Club Nordic Trails | `dryden-ski-club-nordic` | cross country | CA |
| Hardwood Ski and Bike | `hardwood-ski-and-bike` | cross country | CA |
| Kenora Nordic & Biathlon Club | `kenora-nordic-biathlon-club` | cross country | CA |
| Kimberley Nordic Club | `kimberley-nordic-club` | cross country | CA |
| Manning Park Nordic Centre | `manning-park-xc` | cross country | CA |
| Nelson Nordic Ski Club | `nelson-nordic-ski-club` | cross country | CA |
| Nickel Plate Cross Country Ski Club | `nickel-plate-cross-country-ski-club` | cross country | CA |
| Sovereign Lake Nordic Club | `sovereign-lake-nordic-club` | cross country | CA |
| Telemark Nordic Center | `telemark-nordic-center` | cross country | CA |
| Whitehorse Nordic Centre | `whitehorse-nordic-centre` | cross country | CA |
| Williams Lake Cross Country Ski Club | `williams-lake-cross-country-ski-club` | cross country | CA |
| Bear Basin Nordic Center | `bear-basin-nordic-center` | cross country | US |
| Bear Valley Adventure Company | `bear-valley-adventure-company` | cross country | US |
| Bethel Village Trails | `bethel-village-trails` | cross country | US |
| Carters XC Ski Center | `carters-xc-ski-center` | cross country | US |
| Catamount Outdoor Family Center | `catamount-outdoor-family-center` | cross country | US |
| Crosscut Mountain Sports Center | `crosscut-mountain-sports-center` | cross country | US |
| Devil's Thumb Ranch | `devils-thumb-ranch` | cross country | US |
| Dog Creek Lodge & Nordic Center | `dog-creek-lodge-nordic-center` | cross country | US |
| Eastman Cross Country | `eastman-cross-country` | cross country | US |
| Enchanted Forest XC | `enchanted-forest-xc` | cross country | US |
| Fort Kent Outdoor Center | `fort-kent-outdoor-center` | cross country | US |
| Franconia Village XC Ski Area | `franconia-village-xc-ski-area` | cross country | US |
| Garnet Hill XC | `garnet-hill-xc` | cross country | US |
| Gore Mountain Nordic Center | `gore-mountain-nordic-center` | cross country | US |
| Great Glen Trails Outdoor Center | `great-glen-trails-outdoor-center` | cross country | US |
| Haymaker Nordic Center | `haymaker-nordic-center` | cross country | US |
| High Point XC Ski Center | `high-point-xc-ski-center` | cross country | US |
| Homestake Lodge | `homestake-lodge` | cross country | US |
| Jackson XC | `jackson-xc` | cross country | US |
| Maplelag Resort | `maplelag-resort` | cross country | US |
| Minocqua Winter Park | `minocqua-winter-park` | cross country | US |
| Mt Van Hoevenberg | `mt-van-hoevenberg` | cross country | US |
| Northern Maine Community Trails | `northern-maine-community-trails` | cross country | US |
| Oak Hill Outdoor Center | `oak-hill-outdoor-center` | cross country | US |
| Osceola Tug Hill XC Ski Center | `osceola-tug-hill-xc-ski-center` | cross country | US |
| Paul Smith's College Visitor Interpretive Center | `paul-smiths-college-visitor-interpretive-center` | cross country | US |
| Plain Valley Ski Trails | `plain-valley-ski-trails` | cross country | US |
| Rangeley Lakes Trail Center | `rangeley-lakes-trail-center` | cross country | US |
| Rikert Nordic Center | `rikert-nordic-center` | cross country | US |
| Scotts Cobble Nordic Center | `scotts-cobble-nordic-center` | cross country | US |
| Sleepy Hollow | `sleepy-hollow` | cross country | US |
| Steamboat Ski Touring Center | `steamboat-ski-touring-center` | cross country | US |
| The Loppet | `the-loppet` | cross country | US |
| Trapp Family Lodge | `trapp-family-lodge` | cross country | US |
| Turpin Meadow Ranch | `turpin-meadow-ranch` | cross country | US |
| White Grass Ski Touring | `white-grass-ski-touring` | cross country | US |
| White Pine Touring Nordic Center | `white-pine-touring-nordic-center` | cross country | US |
| Woodstock Nordic Center | `woodstock-nordic-center` | cross country | US |
| Bosques de Monterreal | `bosques-de-monterreal` | dry slope | MX |
| Liberty Mountain Snowflex Centre | `liberty-mountain-snowflex-centre` | dry slope | US |
| Skyway Monte Bianco | `skyway-monte-bianco` | freeride | IT |
| CMH Purcell | `cmh-purcell` | heli skiing | CA |
| Mike Wiegele Helicopter Skiing | `mike-wiegele-heli` | heli skiing | CA |
| North Cascade Heli | `north-cascade-heli` | heli skiing | US |
| Stoke Mountain | `stoke-mountain` | indoor | US |
| Dutch Hill Recreation Area | `dutch-hill-recreation-area` | ski touring | US |
