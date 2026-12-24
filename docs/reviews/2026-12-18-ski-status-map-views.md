# Ski-status map views and product plan

December 18, 2026 · Proposal for `feature/ski-status` · [Guide](../../projects/ski-status/readme.md) · [Terms](../../projects/ski-status/GLOSSARY.md)

**Keep all three scales. Build the regional comparison first.** A skier can already explore passes and inspect a mountain.
Comparing Saturday's forecasts, roads and cameras means opening several sections for each resort.
Put two or three choices on one screen. Then make the return from 3D predictable and add reusable local lists.

**Let zoom change the map. Let the skier choose the question.**
A pass buyer can inspect one mountain. A skier at Heavenly can zoom out to find another base.
Neither gesture should change the date, filter the results or discard a comparison.

[Who uses each view](#who-uses-each-view) · [What to show](#what-to-show) · [Transitions](#how-the-map-should-move) · [Build order](#build-order) · [Checks](#how-to-test-the-plan)

## Who uses each view

The same skier can use all three views in a week. Treat these as decisions with different time horizons.
The priorities below are product hypotheses. The measurements describe the working tree and one local data snapshot.

| Decision and people | Question to answer first | Successful next action |
| --- | --- | --- |
| Continental · pass buyer, destination planner, group organizer | Which places work for our passes, dates and preferred terrain? | Compare two regions, see the exceptions and save candidates. |
| Regional · local skier, weekend visitor, carpool organizer | Which of our options is worth the trip on Saturday or Sunday? | Choose a day, a first choice and a backup. Check the approach. |
| Resort · committed visitor, first-time guest, regular on the mountain | Where do I start and what can I ski today? | Find the correct base, verify a lift or run and see the terrain around it. |

Two other decisions deserve a direct route through the app.

- **Getting there** starts when the group chooses an arrival. Its map follows a road from a junction to a lot.
  It can span a region or a few hundred meters. Keep it flat and north-up at either scale.
- **Compare** follows a choice across distances. A family might compare two neighboring areas or one in each country.
  Let them keep two or three candidates while searching, opening details or sharing a plan.

Neither needs a fourth zoom level. Season history belongs with trip planning. A lift, trail or base opens inside the resort view.
Keep **Map**, **Results** and **Compare** as the ways to see the same choices.

**Keep the overview for a first visit.** Put saved local lists beside search.
Let a regular choose a default list. A shared link or named resort should take precedence over that default.
On a phone, open a saved list in **Results** with the map one tap away.

An experienced skier may check wind and a particular chair first. A beginner group may need an open learning area and an easy arrival.
Offer those facts when supported. A resort-wide open count cannot answer either question alone.
For Nordic areas, lead with trailheads, open kilometers and dated grooming reports where available. Omit irrelevant lift counts.

## What to show

### Continental · compare regions and passes

**Implemented in the [region comparison](../../src/features/ski-status/SkiRegionComparison.tsx).**
Open **Compare regions** from the map, shortlist or table. The [comparison calculations](../../src/features/ski-status/regionComparison.ts)
use named boundaries and the chosen skiing type. [Map groups](../../src/features/ski-status/skiGroupLayout.ts) use distance.
Selecting a count in the comparison changes the pass shown across both regions. Selecting a count on the map zooms in.
On a phone, **Pass map** keeps the comparison available while you explore. [Usage and limits](../../projects/ski-status/readme.md#compare-regions-and-passes)

Start with a flat, north-up overview. Keep the global extent available for international trips.
At crowded scales, replace overlapping logos with counts. For a pass comparison, show included areas out of all partners.
For **Ski today**, show areas reporting skiing and the number with current reports. Keep a selected resort visible and count it once.
Let a tap expand a group. Keep geographic totals stable as screen groups split or merge.

Use **Compare regions** to put two named geographies side by side.
Lead with included ski areas for the selected product and date, exceptions, and the number with unverified rules.
Then show the distribution of vertical drop, acreage and typical season where coverage supports it.
Show the number of contributing areas next to each statistic. Keep roads, cameras, lift motion and imagery out of this overview.

**Moving the trip by one week changes which pass works.** The catalog gives these results for two Saturdays.

| Conventional downhill areas | Colorado | New England |
| --- | ---: | ---: |
| Catalog entries | 27 | 51 |
| Median catalog vertical drop | 2,092 ft across 27 | 1,340 ft across 51 |
| Ikon family partners with included access | 9 | 10 |
| Ikon Base Pass · Jan 9, 2027 | 6 included, 3 excluded | 7 included, 3 excluded |
| Ikon Base Pass · Jan 16, 2027 | 6 blackouts, 3 excluded | 7 blackouts, 3 excluded |
| Ikon Pass · Jan 16, 2027 | 9 included | 7 included, 3 blackouts |

The useful follow-up to zero included areas is **Change date** or **Compare products**.
Explain shared allowances. Four Aspen Snowmass mountains share one allowance on the full pass.
Count unique catalog IDs within each geography. Never sum shared days or overlapping acreage.
Separate discounts, required reservations and unknown terms. Included access cannot confirm that a reservation is available or a mountain will operate.

These are catalog calculations using the [2026/27 rules](../../projects/ski-status/data/pass-rules/ikon-2026-27.json).
New England includes CT, MA, ME, NH, RI and VT. Include a border area once if either state matches.
Only one Colorado entry and three New England entries returned a [typical season](../../src/features/ski-status/seasons.ts).
Omit a regional season comparison at that coverage. Offer dated records for individual areas.

### Regional · choose a day and a mountain

**Denver and Colorado answer different questions.** A Denver skier might regularly consider just three mountains in the state.
Give people an editable local list such as **From Denver**. A visitor staying in Frisco could start a second list there.
Let people pin candidates from that list, search or **Search this area**. Store saved lists on the device without requiring location permission.

Show the chosen dates and candidates together. Use a north-up map with town names, highways, resort names and one selected metric.
Default to operating status today and forecast snow for a future day. Respect a metric the skier chose.
Show pass access on both dates. Keep comparison rows steady during updates. Offer sorting by comparable values, with missing values last.

| On the comparison | Today | This weekend |
| --- | --- | --- |
| First row | Local operating status and report time. Show open lift and trail counts with their own times. | Actual Saturday and Sunday dates. Show pass access and reservations for each day. |
| Snow and weather | Measured new snow with period and site. Separate forecast gusts and freezing level. | Daily forecast snow, gusts and freezing level. Label base, area estimate or summit and partial days. |
| Travel | Chosen approach, applicable restriction or agency link, parking requirement. | Dated parking rules and scheduled restrictions. Put present road reports under **Check again before leaving**. |
| Visual check | **Mountain cameras** and **Road cameras** with place and capture time when known. | Camera links show present context. Keep them separate from the forecast. |

On a phone, keep two resort names visible above aligned rows. Stack cards for a third resort if the columns stop fitting.
Let people switch days without leaving the comparison. Keep the full sortable table and CSV available.
On desktop, keep the map beside the shortlist. Highlight the same candidate in both.
Keep **Official conditions**, **Cameras** and **Getting there** within one action of each candidate.

I checked three example choices per origin. These lists illustrate coverage and make no claim about driving time.

| Starting area | Example choices | Resort webcam records | Areas with a mapped driving entrance | What to test |
| --- | --- | ---: | ---: | --- |
| Puget Sound | Summit at Snoqualmie, Stevens Pass, Crystal Mountain | 2/3 | 2/3 | Compare I-90 and US 2, then select a specific Summit base. |
| Southern California | Mountain High, Bear Mountain, Snow Summit | 3/3 | 0/3 | Check different approaches to nearby resorts using agency links. |
| Bay Area | Palisades Tahoe, Heavenly, Northstar | 3/3 | 1/3 | Keep Olympic Valley and Alpine arrivals separate. Compare another resort without borrowing its neighbor's road report. |
| Denver | Winter Park, Loveland, Copper Mountain | 3/3 | 0/3 | Show the relevant turn and official link for each option along a shared highway. |

All 12 have [approach records](../../projects/ski-status/research/road-approaches.json) and parking information.
Across 598 catalog entries, 349 have approach records, 287 have resort webcam records and seven have [mapped driving entrances](../../projects/ski-status/data/driving-corridors.json).
Start with Puget Sound to exercise multiple bases and incomplete coverage. Test Denver alongside it to see whether links alone are useful.

**Getting there** should open with the arrival, direction, reviewed road section, report age and agency link.
Show nearby reports separately. “No matching reports” describes only that section and direction.
When coverage fails, keep the road name and link. Give directions to a verified entrance.
Defer travel-time sorting until routing accounts for the origin, entrance, direction and closures. [Driving rollout](../../projects/ski-status/driving-map-plan.md)

### Resort · verify conditions and understand the terrain

**Keep the operating answer on the first screen.** Include the resort, local date, report age and official link.
Surface exceptions such as a hold on a named lift. Separate scheduled service from reported openings.
Give direct access to **Cameras**, **Getting there** and **Show runs and lifts**.
Before arrival, put parking and the chosen base first. Once someone opens the mountain, prioritize lift changes and the trail map.
Let the skier choose that transition. Preserve pass details and season history below.

**Start the map with shaded 2D terrain.** Label the selected base, other arrivals, main lifts, upper stations and peaks.
Use the local difficulty key. Let a named lift or trail in the report highlight its mapped line and vice versa.
Keep the status, source and local observation time together. Retain the list and official trail map when no line matches.
Use reported motion only for current openings in a conditions view. Keep any illustrative motion an explicit exploration option.

**Match each image to the question it can answer.**

| Choice | Question it answers | Evidence to keep visible |
| --- | --- | --- |
| Resort or road camera | What does this location look like? | Viewpoint, source, capture time or “Time unknown”. Open the operator viewer when embedding rights or timing are unclear. |
| High-resolution aerial imagery | Where are the clearings, buildings and lifts? | Attribution and “Dates and seasons vary” for a mosaic. |
| Dated satellite scene | What was visible on this date? | Capture date, resolution and cloud caveat. A scene-wide cloud estimate can miss an obscured mountain. |

**Implemented in [mountain view](../../projects/ski-status/readme.md#mountain-view).** The resort panel offers **Cameras** and **Explore 3D**.
The local [camera viewer](../../src/features/ski-status/SkiResortCameras.tsx) supports 1,521 listings across 284 ski areas, including 563 embedded players, ten HLS streams, four continuous JPEG streams, 612 snapshot-only cameras, 293 interactive panoramas and 39 fixed photo viewers.
At San Martino and Alpe Lusia, 46 fixed crops open their interactive panoramas at the same bearing. Three Bellamonte previews open their Panomax presets. On the Tognola ridge, 19 views share two nearby stations. The map keeps separate 44 px targets and favors the side of each station that the camera faces.
At Alpe Cimbra, seven camera images refresh in the viewer. The play button on each image opens its matching SkylineWebcams broadcast. Rusutsu’s local previews use the current winter gallery labels. Grand Targhee and Bretton Woods account for eight players that open locally. Other hosts link to the operator galleries. Manning Park’s alpine and Nordic listings share the main lodge camera.
Of 1,605 camera listings across 309 resorts, 84 still open an external page. In [Portes du Soleil](https://www.portesdusoleil.com/live/), 38 views now open in the app. [Stranda](https://www.strandafjellet.no/no/webkamera) has five views, three with directions. Check playback status and image time with the provider.
The [camera overlay](../../src/features/ski-status/SkiCameraPins.tsx) places 1,544 viewpoints at 285 ski areas and indicates direction for 532.
Every in-app feed appears on the map. Of those views, 525 include a direction and 380 use dashed markers for approximate areas.
Hover or focus to preview a camera on a larger map. The popup shows elevation, an estimated temperature from Open-Meteo and the camera heading when known.
At [Mammoth](https://www.mammothmountain.com/on-the-mountain/mammoth-webcam), ten pins show a snapshot before opening the matching video. Hovering a second camera switches the preview even if that pin lies between the first camera and its popup.
When a preview image accompanies a player, hover shows that image. On crowded maps the preview tries the corners, slides past neighboring pins and looks for the closest open space for a smaller photo before hiding the image. Select a round pin to open the player and see the site name. A further 23 pins link to operator pages. Perisher has 12 stills and a Blue Cow stream. At Tsugaike, selecting one of the four SKIDAY pins opens the latest dated photo.
At Cervino, 14 pins open panoramas, Feratel players or stills. At 3 Zinnen, Sexten Süd and Drei Zinnen Blick show the fixed viewing direction. Feratel players can show the latest recorded sequence or a nighttime panorama. The still is available even when the player is between captures.
At Monte Vigo, open the panorama or the still looking toward Val Panciana. At Col dei Rossi, choose a fixed view toward Col Rodella, Lago di Fedaia or the Marmolada. These arrows estimate the direction from the station to the named landmark. The operator labels the camera at Milez as facing west.
Yongpyong starts a muted preview when you pause on one of seven cameras. At Snowriver, a still appears on hover and video starts on selection. If a stream fails, the viewer shows the matching still when available and offers **Reconnect**. Direct HLS playback runs locally. Closing the viewer or hiding the tab disconnects the video.
At Val Gardena, 14 players have still previews. Silver Mountain’s Kellogg Peak stream starts on selection. At Ruka and Pyhä, arrows indicate where each fixed PanoCloud camera points. At Zermatt, hover for a thumbnail, select the pin to look around the panorama, then choose **Show snapshot** for a larger still.
Willamette Pass, Grouse Mountain, Sundance, Levi and Stöten offer video on selection. Norefjell groups numbered images by station. Oberstdorf Kleinwalsertal shows eight panoramas and 14 stills.
Saalbach and SkiWelt offer 13 interactive panoramas. Schmittenhöhe has seven video players with matching previews. Check the capture time on the Austrian stills, including Kitzbühel, since the last daylight view can persist after dark.
At Kvitfjell and Hafjell, the view number distinguishes cameras at a shared station. Hafjell also has a live broadcast that changes viewpoints.
Eaglecrest looks up and down the Ptarmigan lift line. Baldy Mountain’s Eagle and Sugarlump views face northwest and northeast. Lost Trail and Showdown open video on selection.
Cypress Mountain adds a Sky Chair panorama and two snow stake players. Banff Sunshine, Mont Orford and Sovereign Lake pair live video with snapshots. Caledonia Nordic’s cameras look west and east across the stadium. Kimberley Nordic opens two Nest players on selection.
Red Lodge’s Turnpike view faces northeast and Waterville Valley’s base view faces west. Snowbird shows Little Cloud and Massif du Sud opens the summit refuge player.
The Sun Peaks snow figure uses two image sizes from the latest capture. Cherry Peak’s summit and stake face west and south. Arctic Valley’s lodge camera faces east.
Blue Knob opens a video player. Whitecap streams live images locally while the preview or viewer is visible. Keystone and Breckenridge add local snow stakes and eight video previews. Sierra-at-Tahoe adds a summit image and three video previews.
[Big Powderhorn](https://bigpowderhorn.net/webcams/), [Pajarito](https://www.pajarito.ski/weather-conditions-webcams/webcams/) and [Sunlight](https://sunlightmtn.com/explore/mountain-status/) show stills on hover and play video on local selection.
Cooper, Gunstock and Skibowl West open video on selection. Jay Peak, Granite Peak and Shames show snapshots. Powder Mountain now includes the snow stake and SR-158 road view.
Revelstoke, Mount Washington and Palisades Tahoe use Ozolio posters for previews. Seven Springs offers four local snapshots. Burke opens the selected video on demand.
[Alyeska](https://www.alyeskaresort.com/webcams/) includes a Glacier Bowl panorama and 13 daytime stills. [Sugar Bowl](https://www.sugarbowl.com/webcams) pairs video previews with a separate dated view of Mt. Disney’s east face.
Spirit Mountain, Magic Mountain, Lookout Pass, Ski Apache and Sandia Peak pair new video players with still previews. Winter Park’s town camera opens locally. Jackson Hole, Loveland and Crystal Ridge have additional snapshots.
Ski Saint-Bruno, Mont Édouard, Mont Rigaud, Mont Blanc, Mt. Norquay and Val-d’Irène show a smaller Skaping still before opening the photo viewer or panorama. **Show snapshot** loads the large image.
Eldora opens HDRelay video locally and offers snapshots on other hosts. Bromont has a summit panorama and five photo histories with capture times.
The expanded viewer requests a fresh snapshot every minute while visible. The operator controls when the camera takes the picture.

Enable **Driving** to see square road cameras. Hover to preview an eligible agency snapshot or select the camera to keep the image open.
The [road camera card](../../src/features/ski-status/SkiDrivingMapCard.tsx) lets visitors switch views at a shared location.
The December 23 local inventory had 25,596 road views at 19,897 distinct sites across 45 providers. At Versahl on the B188, switch between the [Land Tirol](https://verkehrsinformation.tirol.gv.at/web/html/wc.html) views toward Ischgl and Kappl. At Tyndrum on the A82, the local map shows both Traffic Scotland directions. The A93 snow gates show the approach to Glenshee from either side. Try Ray on US 2 in North Dakota to switch between road directions and pavement, or Broadway at Bolivar in Lexington for a four-way intersection view. In Fairbanks, select Airport Way at Noble Street to switch between intersection and pavement views. I-64 at Birdseye, I-70 at Gage Boulevard and Route 1 at Albany illustrate camera headings in Indiana, Kansas and Prince Edward Island. Check I-90 through the Berkshires, I-64 near the Blue Ridge and the Alaska Highway near Whitehorse. Select the I-80 pin at West Kimball, Nebraska, to switch between east and west. At Manchester, Iowa, the US 20 menu distinguishes zoomed views. CTroads adds public stills on the approach to Powder Ridge. New Brunswick, Nova Scotia, Newfoundland and Labrador, and Saskatchewan add cameras from the Atlantic ferry routes to the prairies. Switch lenses at Grand Bay-Westfield to see both directions on Route 7. The Clinton ferry terminal in Washington also has two views. Mobilitat adds 69 views in Andorra, including the Grandvalira approach at El Tarter. Minnesota cameras with fresh agency capture times also work on the hosted map. Fintraffic covers 94 stations in northern Finland. Switch between views toward named towns and pavement close-ups. Caltrans covers corridors in all 12 districts, including the San Diego approach to Big Bear. Washington’s expanded coverage includes I-5 to White Pass, Sea-Tac to I-90 and US 12 toward Bluewood. Washington’s direction directory is matched to the camera map by ID and image address. Idaho’s reviewed labels distinguish the two sightlines at each of 20 more stations from downward pavement views.
The app showed 6,718 compass bearings and 24,970 views qualified for local previews. Tirol names destinations for 276 views. These labels are separate from the compass count. Eligibility changes with agency updates. An agency can also show an offline image in place of a current picture.
If no camera matches the selected approach, the route panel labels nearby views on other roads separately.
The trip comparison and route details offer previews for cameras on nearby approach roads even when live road reports are unavailable.
Check the agency timestamp before using an image. [Road data and coverage](../../projects/ski-status/readme.md#driving-data-and-coverage)

**Go to…** frames named lifts, runs, landmarks and cameras while keeping manual tilt and rotation. The camera menu reaches views hidden by terrain or nearby pins and restores the camera layer when needed.
[Layers](../../src/features/ski-status/SkiLayerPanel.tsx) controls vertical exaggeration and blends photos with relief without moving the camera.
The [imagery review](2026-12-18-ski-status-resort-imagery.md) found no local winter captures at 24 sampled aerial points. Use cameras for current conditions.

## One date across all three views

Make **Today**, **Tomorrow**, **This weekend** and **Choose date** available without selecting a pass.
Show calendar dates in the resort's local time. Resolve the weekend to two explicit dates and share those dates.
On Sunday, offer today and the next weekend separately. Beyond the forecast window, show pass rules and dated operating plans.

Keep **All resorts** as the default. Preserve **Ski today** as an explicit filter for current open or limited reports.
When someone chooses a future day from **Ski today**, visibly switch to all candidates for that day.
Restore the prior filter on return to today. Keep pinned choices visible with an explanation if a filter excludes them.

Use the same labels in the map preview, results, comparison and resort details.
**No current report** should lead to the official source. Show expired figures under **Last reported** with the observation date.
Keep measured zero distinct from missing data. Explain a refresh failure even when an earlier observation remains valid.

The [filter code](../../src/features/ski-status/skiFilters.ts) currently reads `skiDate` only with a pass product.
Keep existing links valid. Let the new trip date supply the pass evaluation date unless the link uses only the legacy field.
Use one visible date control. Never apply today's operating status to a future date.

**Forecasts covered more resorts than operating reports in the local sample.**
At 17:10 UTC on December 18, a local snapshot had 298 current operating answers, including closures, for 598 entries.
Only four areas had a named lift with a current, known status in their own inventory.
Meanwhile, 532 had complete 24-hour forecast rows for both December 19 and 20, including all 12 example resorts.
The forecast comparison can help even when current lift information is sparse.
This sample measures data availability at one instant. Hosted coverage requires [separate checks](../../projects/ski-status/TODO.md#operating-reports).

## How the map should move

**Keep selection independent of the camera.** Think of a skier comparing Tahoe resorts, inspecting Heavenly in 3D, then looking for alternatives.
Zooming out should show the surrounding mountains where the skier stopped. **Previous view** should return to the exact earlier comparison.

There is a catch when the skier typed “Heavenly”. The name filter can hide every alternative at any zoom.
Offer **Show nearby resorts** beside the selected name. Explain that this clears the name search.
Keep the pass, dates and other filters. If an applied area still limits results, offer **Update area** separately.
Never silently broaden the search.

### From exploration to a specific resort

| Action | Map behavior | Effect on the task |
| --- | --- | --- |
| Zoom between continent and region | Blend groups into pins as space permits. Fade in main roads near zoom 6 and names around 7–9.5. Reverse on the way out. | Keep the chosen metric, pass, date and list. Offer **Search this area** when the visible set changes. |
| Choose a named region or saved list | Frame its members once with room for the results pane. Start north-up. | Name the applied scope. **Fit results** moves the camera. **Update area** explicitly changes the boundary. |
| Tap a pin or result | Highlight the resort. Pan only as needed to reveal it above the details sheet. | Open a compact summary. Keep the other candidates visible. Do not start 3D or imagery downloads. |
| Zoom over terrain without a selection | Reveal outlines near 9 and detailed lines near 11. Preview the network near the center when lines are present. | Keep the list open. Panning to a neighbor changes the preview only. No auto-selection, rotation or refit. |
| Choose **Show runs and lifts** or double-click a marker | Save the earlier camera. Fit the network, base and peaks. Use the existing uphill orientation for a clear face. | Focus the chosen resort. Offer **2D**, **3D**, **North up**, imagery and **Previous view**. |
| Choose **Show approach on map** | Fit the chosen road section and entrance in 2D, north-up. Give road markers priority even at trail zoom. | Retain the resort and arrival. Provide a return to the mountain or the comparison that opened it. |

The map builds a hierarchy for the current results in world coordinates. Panning keeps membership stable.
Counts crossfade with smaller groups or pins over the last 0.4 zoom level before each split. Reversing direction follows the same curve.
The more visible layer handles interaction. Isolated resorts remain visible. At zoom 7 every resort has its own pin.
These transitions leave pitch, bearing, date, product and search scope under the skier's control.

### From a mountain back to the region

The original camera reduced pitch but preserved Heavenly's 160° bearing at zoom 8.75.
This left the surrounding region nearly upside down until **North up** was pressed.
The [zoom behavior](../../src/features/ski-status/mountainZoom.ts) now adjusts the heading the app chose, including in a rotated 2D fit.
The [browser tests](../../tests/e2e/ski-status.spec.ts) cover manual angles, reversing the gesture and returning to the comparison.

I calculated fitted cameras for 530 mapped downhill or mixed areas.
**348 start at least 90° from north.** Of these, 188 start at least 140° away.
Rotation is a routine case. A single fixed exit zoom would also abandon some large mountains at their initial fit.

| Available map size, CSS pixels | Fit below zoom 11 | Fit at or below 9.5 | Smallest fitted zoom |
| --- | ---: | ---: | ---: |
| 320 × 308 | 99 | 25 | 8.60 |
| 390 × 341 | 74 | 16 | 8.85 |
| 1022 × 790 | 16 | 0 | 10.27 |

**Keep the existing 1.5-level interval.** Start at the smaller of zoom 11 and the mountain's fitted zoom.
For a free preview, start at 11. A 390 × 341 fit starts the transition at 10.36 for Whistler Blackcomb and 11 for Heavenly.

| Heavenly, slow zoom out | Pitch | Bearing | What the skier sees |
| --- | ---: | ---: | --- |
| 11.00 | 40° | 160° | Full terrain, uphill view, lift and run detail. |
| 10.25 | 20° | 80° | Motion stops. Labels thin out. Imagery blends into relief. Lift overview and the selected marker overlap briefly. |
| 9.50 | 0° | 0° | Flat, north-up map. Regional roads and nearby resort pins have priority. Heavenly stays selected. |
| 8.75 | 0° | 0° | Same center the gesture chose. The comparison and its dates remain available. |

1. Follow the zoom gesture. Keep the point under the fingers or cursor stable. Never launch a new camera animation for each wheel event.
2. Reuse the [pitch curve](../../src/features/ski-status/mountainView.ts). Let `p` be the fraction of the 1.5 levels already crossed, limited to 0–1.
   Multiply the starting pitch and bearing by `1 − p²(3 − 2p)`. Use the shortest turn to north. Keep 2D pitch at zero.
3. Fade the [imagery and detailed shading](../../src/features/ski-status/skiMapOverlays.ts) with that weight. Keep attribution visible until the last image disappears.
   Keep true terrain height while tilted. Detach the 3D surface only when flat. Restore the browsing projection and prior layer choices.
4. If the skier reverses before exit, reverse the same curve. Commit the exit once movement settles beyond the threshold.
   Collapse the mountain panel to the selected resort summary. Leave the date, shortlist and applied area intact.
5. After exit, ordinary zoom-in can preview nearby terrain. Only explicit focus restores the uphill fit and resort imagery.

**Cancel automatic heading changes on a deliberate twist.** Keep **North up** available.
Respect an explicit 2D choice. **Refit mountain** can resume the suggested bearing.
For a fast leap across most of a large turn, settle directly north-up with a brief fade. Avoid a delayed spin after release.
With reduced motion, use immediate endpoints, static marks and no animated flight.

**Keep one return point for the whole mountain visit.** Restore the prior camera, pane, shortlist position and keyboard focus on explicit return.
Escape dismisses a popup first. With no earlier view, offer **Show nearby resorts** around the selection.
Replace the settled camera in the URL. Never add history entries for individual frames.
Restore shared cameras exactly, including partial tilt. Keep a manual bearing on restore.
Share resort IDs, dates and public choices. Keep a precise origin on the device.
An old response for a different resort must never move the camera or replace the current labels.
Keep Results, Compare and official links usable if the map, imagery or feeds fail.

## Build order

This order assumes repeat day trips are the priority. If pass purchases drive most visits, move the two-region comparison to first place.
Effort is relative. These are proposed product changes alongside the [existing release checks](../../projects/ski-status/TODO.md#release-checks).

| Order | Deliverable and reason | Effort and dependencies | Ready when |
| --- | --- | --- | --- |
| 1 | **Dated shortlist.** Compare two or three resorts for today or two weekend dates. Include operator, camera, parking and road links. | Medium. Share forecast data between the [shortlist](../../src/features/ski-status/SkiShortlist.tsx) and [resort details](../../src/features/ski-status/SkiAreaDetails.tsx). | A phone user chooses a day and a backup without opening every resort or scrolling sideways. Missing reports remain visible. |
| 2 | **Return to the region.** Separate selection, preview, fitted mountain and approach. Add the north-up exit. | Medium. Reuse the camera and layer controls. Change the test that expects 160° after exit. | Zoom-out preserves the gesture's center. Explicit return restores the comparison. Both work in 2D and 3D. |
| 3 | **Repeat trips.** Save editable local lists, support a shared shortlist and surface exceptions for the selected approach. | Medium for lists and links. Larger for verified feeds. Use the [driving rollout](../../projects/ski-status/TODO.md#driving-map) independently. | Shared dates and candidates reopen on another device. An agency outage leaves correct links for each arrival. |
| 4 | **Compare regions.** Add the two-region pass matrix and declutter dense pins. | Medium. Reuse [geographic matching](../../src/features/ski-status/skiGeography.ts) and [pass evaluation](../../src/features/ski-status/passRules.ts). | The January example reproduces exactly. The skier can inspect the excluded areas, shared allowances and missing rules. |
| 5 | **More precise mountain reports.** Link named records to terrain and add dated camera previews where permitted. | Small for links. Large for new timed inventories and imagery rights. [Operator plan](2026-12-16-ski-status-direct-operator-plan.md) | A stale lift, a camera with unknown capture time and a dated aerial image never appear live. |

The [shortlist](../../src/features/ski-status/SkiShortlist.tsx) now supports three choices, cards and a compact matrix.
[SkiStatus](../../src/pages/SkiStatus.tsx) keeps the selections independent of filtered results and camera position.
The list, comparison and resort summary use the same dated forecast.
Load detailed inventories only for a selected resort or visible preview. Load road feeds and images on demand.
Keep current imagery optional. Defer predicted queues, automatic “best resort” scores and turn-by-turn guidance.

## How to test the plan

Run the same tasks in the current and proposed designs. Alternate the order.
Start with six skiers who include local regulars, pass shoppers and less familiar visitors.
Use fixed data for both designs. These are proposed targets for a first usability test.

| Task | What to measure |
| --- | --- |
| Compare Colorado and New England for January 16. Change the pass or date. | Correct explanation of a blackout and a shared allowance. Track time to the first correct answer. |
| Choose between three Puget Sound areas and pick a backup. Repeat with Denver during a feed outage. | Correct day, forecast location, approach and source. Count panel visits and sideways scrolls. |
| Open Heavenly, inspect a lift, switch to 3D, then look for alternatives. Repeat using **Previous view**. | Identify north, the selected resort and the earlier shortlist. Count corrective pans, rotations and lost selections. |

Aim for at least five of six independent completions per task and a 25% lower median time for the regional decision.
Treat any false reading of “open”, “road clear” or “live image” as a reason to revise and retest.
Use this small round to identify mistakes. It cannot establish population preferences.

Automate phone and desktop cases for a slow pinch, fast wheel, reversal, manual rotation, reduced motion and resize.
Include Whistler's wide fit, Whaleback's small network, a shared terrain group and an area without runs.
Check local midnight, partial forecasts, failed tiles, stale roads, switching resorts during load and Back/Forward.
Test on a physical phone before choosing the rotation speed. [Existing browser coverage](../../tests/e2e/ski-status.spec.ts)

### Measurement notes

I checked the December 18 working tree, including the resort imagery changes in `d7c6190`.
I ran the app's catalog, date, pass and camera functions locally. This review includes no new field or participant tests.

- For each [mapped network](../../projects/ski-status/data/resort-mountains.json), filter the catalog to downhill or mixed skiing.
  Run `mountainView` and `mountainCamera` at each listed size with the default bearing and 3D mode. Count absolute bearings and unrounded zooms.
- Count [visitor records](../../shared/skiResortAccess.ts) once per area using the latest season. A webcam entry records a viewer link, without guaranteeing a live image.
- At the snapshot time, apply [skiDayStatus, currentTerrainItem and isCurrentForecast](../../src/features/ski-status/conditions.ts).
  For lifts, require a name and a status other than unknown. For each forecast day, require 24 hours.
  Local file prefixes were `reports-2ac5865a0054` and `forecasts-3ecd33974c99`. No hosted availability is inferred.
