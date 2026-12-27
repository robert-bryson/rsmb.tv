# ski-status guide

ski-status maps North American ski areas and worldwide pass destinations.
Use the comparison table for mountain statistics. Open an operator link to check current conditions.
Run [`npm run ski:status`](#pull-current-operating-reports) to refresh the local map and list the current reports.

[Find an area](#use-ski-status) · [Terms](GLOSSARY.md) · [Maintain the catalog](#catalog) · [Run tests](#local-checks) · [Publish conditions](#conditions-publication) · [Plan a drive](#driving-access) · [Project tasks](TODO.md)

## Use ski-status

Open `/projects/ski-status/map`. The map opens in **All resorts**.
This view shows all areas that match your filters, even when the report service is unavailable.
The first count gives the number of matching areas. The second gives the number with current operating reports.
Use **Ski today** to find areas that report open or limited skiing for the local ski day.
Check the lift report time before you travel. A resort can offer skiing today and stop its lifts before you arrive.
The details separate lifts reported open, scheduled lifts and lifts on hold.
Both counts use your search, pass filters and applied map area. A current closure counts as a report.
The app keeps the latest verified results during a report check.
If the check fails, the app shows a warning. A missing or stale report cannot confirm a closure.
Shared links keep the selected status. A missing or invalid status opens **All resorts**.
Search for a resort in **Ski today** to see its status, even when the report is unavailable.
Open **Check official conditions** to verify a named match with the resort.
If a broad search finds no confirmed skiing, select **Browse all** with the result count. On phones this opens **Results**.
A pass product filter lists matches with verified terms. The access notice counts unverified partners separately.
For one unverified partner, follow its pass link. For several, remove the product filter to browse the family.

### Find an area

- Search by name, alternative name, town, state, province, country, or skiing type. Select **Clear search** to remove the search text.
- Use the same search field for lifts, runs, trails, peaks, cameras, parking, lodges, cafés and other facilities. Try **Café Soleil Sun Peaks**, **Ridge Run Heavenly** or **P2 Cimone**. Results include the resort and, when available, the base or host building. Accents are optional.
- Choose a suggestion with the arrow keys and Enter. Press Escape to close the suggestions.
- To share an area filter, enter the resort name. Press Enter without selecting a suggestion, then select **Share current view**.
- A search can find resorts outside the selected region. Selecting a result removes conflicting location filters for that view.
  If only features match, the list shows their ski areas.
- Selecting the search field loads the feature directory. A saved query also starts the download.
  If the download fails, area filters still work. Leave the field and select it again to retry.
- Pan the map to cancel a pending move to a search result.
  Press Escape to close the active panel. Press Escape again to remove the landmark.
- Search covers [598 resorts and 46,301 feature records](research/visitor-facilities/parking-onsite/README.md#search-coverage). A mapped result opens its line, place, camera or point. **No mapped position** opens the resort with the matching name. Unnamed lifts and trail sections have descriptive, numbered labels.
  Search treats punctuation-only names as missing. For example, search for `Zao unnamed downhill run 1` to open the mapped run.
- Select one or more pass buttons. An area matches if any selected pass gives included access. **Results** lists the matching passes if you select more than one. Select an active pass again to remove it. Pass filters keep the map at its current position and zoom. Select **Fit results** to zoom to the matches.
- Open **Filters**. Browse **Continents**, **Countries**, or **States & provinces**. You can also search all three groups by name or code. For example, **CA** finds Canada and California.
- Select **Include**, then select one or more places. An area can match any included place. Select **Exclude** to hide areas in a place. Exclusions take priority.
- Each location count uses your other filters, search, and map area. The **Show results** button gives the total after location filters. It counts each ski area once.
- Select a location again to remove it. You can also use the × beside its name. The browser saves exclusions. A shared link uses its own list for that visit. Only changes to those places affect your saved list.
- From the location search, press Down Arrow to move to the list. Use the arrow keys to move between places. Press Space or Enter to select a place. Press Escape in the search field to clear its text.
- Changes take effect immediately. **Reset filters** clears the choices in the dialog. It keeps your resort search, map area, and units. Select **Show results** to close the dialog. On a phone, this opens **Results** from the map.
- Select **Indy discounts** for Alpine Allied discounts and the North Cascade Heli offer. Remove other active filters from the header.
- Set **Ski date** to compare forecasts and check **Pass product** rules. Product rules apply to that pass family.
  A blank date uses the local date at each area.
- For Indy Add-On, select your **Home ski area**. The product excludes that area even when the resort has no published product rule.
- Select a month under **Typical season in**. Open an area to see its season dates and sources.
- Select **Conventional downhill** for outdoor areas with ski lifts. This filter also includes areas that have Nordic trails. Select **Cross-country only** for Nordic centers. Select **Specialty skiing** for Nordic-only and indoor areas, among other types.

### Inspect and compare areas

- Select a marker, result, or table row to open the area details. Open **Official conditions** for the operator's report. Some areas show **Resort website and conditions**. Select **Show runs and lifts** to see the mapped terrain.
- Check **Today** for operating status, report time, and reported counts. **Unavailable** marks a count or snow reading that the report omits.
- Check **Tomorrow** for the forecast date in the resort time zone. Each 24-hour forecast shows its source, location, and time range.
- Select **Getting there** to check the arrival point and road reports.
- Open **Visitor information** for trail maps, day-ticket prices, lodges, parking, shuttles, and webcams. Check the recorded season and date. Prices use local currencies. Use the source links to check current prices and access.
- Select a state, province, or country in a resort location to focus the map on that place. The view switches to the map when necessary. The search and filters stay in effect.
- Open Google Maps for a verified resort listing or visitor entrance. The map search uses the area's name, location, and ski activity. A Wikipedia link opens a verified article or ski area section.
- Open **Season and snowfall** to see snowfall, snow depth, and the typical ski season on one chart. Select a month to read its values. Open **Snow sources** to check the measurement sites and periods.
- Select **Close details**. If the control that opened the panel is visible, the app returns focus to it. Press Escape on the map or select empty space to clear the selection. Use skip links to reach search, the map, or results.
- On a wide screen, the map and results appear side by side. On a phone, switch between **Map** and **Results**.
- **Results** shows each available resort icon next to its name. Choose a field to change the sort order. Each result shows its value for that field. If the value is missing, the result shows **Unknown**.
- In the **Full table**, select a column header to sort. Use **Previous** and **Next** to move through pages of 50 areas.
  A new search, filter or search boundary returns you to the first page.
- Select **Columns** to change the fields. **All resorts** shows mountain statistics first. The status views show report columns first.
- Select **Export CSV** to save all matches. The file uses the chosen fields and their export permissions.

### Compare resorts for a trip

Select **+ Compare** on a result or resort panel to pin an area. You can pin three areas across separate searches.
Select **Compare** to see the shortlist. With no pins, **Compare** opens the full table.
Two resorts fit side by side on a phone. Three use cards on narrow screens.
On larger screens the map frames the shortlist. Select **Fit shortlist** to return to those resorts after you pan.
**Outside current results** marks a pinned resort that does not match the filters.
Select **Browse resorts** to change your choices. Select **Full table** for all filtered results and the CSV export.

Choose **Today**, **Tomorrow**, a weekend day or a calendar date. **Today** uses the local day at each resort.
Weekend shortcuts use the first pinned resort’s calendar. The link saves the date.
Compare forecast snow, gusts, freezing level and pass restrictions for that day.
For a selected date, the map, shortlist, results, full table and CSV use the same local forecast day.
The app checks the base forecast first. If that day is missing, it checks the summit forecast.
Partial forecasts show the number of hours covered. Missing days stay blank in the CSV.
Season closures stay visible for future dates. Select **Today** to restore the previous operating status filter.
Check the report time and service warning before you use a lift count.

Choose an approach under **Getting there**. The choice stays with the resort when you open and close its details.
The **Parking** row shows the lot for a verified arrival.
Open **Lots in the access guide** to compare other seasonal options when no arrival matches.
The resort map can show additional parking sites without verified access information.
**Last reported** identifies a saved road bulletin when the agency feed is unavailable or out of date.
Road reports and camera images have their own times. Check them again before you leave.

Select **Share current view** beside the result count. Use the system share menu when it opens. The app can copy the link or show it in a dialog.
The link saves the search, filters, result sort order, shortlist, region and pass choices, trip date, selected area, view, map position and layers.
The browser saves units and columns.

### Compare regions and passes

Open **Compare regions** from the map, shortlist or full table. Pick two places, two pass products, a skiing type and a date.
The comparison starts with your current choices when possible. The defaults are Colorado and New England, Ikon Base Pass and Ikon Pass, and conventional downhill areas.
Each column uses the full catalog for that geography and skiing type. Panning, name searches and saved exclusions leave those totals alone.

- Read each count as included areas out of the pass family's listed partners. Check the exceptions for blackouts, excluded products, discounts, unverified terms and other restrictions. **Today** uses the local date at each resort.
- Select a count to map that product in both places. On a phone, switch between **Pass map** and **Compare**. **Fit regions** frames both places again.
- Choose **View … partner rules** to see the shared day limits, filter by access, follow official links or pin an area with **+ Compare**. Open your **Shortlist** to apply the selected pass and check the pinned resorts for that day. Shared days form a single allowance. Confirm availability and operations with the resort.
- Compare terrain medians, ranges and sample sizes across all qualifying areas. Acreage excludes lower bounds. Typical season appears when both places have records for at least three areas and at least half the areas in each place.
- Select the ski area count under a place for all its areas, or **Map … pass matches** for the product search, including conditional matches. Both replace the current search filters and keep the date and shortlist. **Browse** returns to the existing search.

A border resort counts once in each matching place and once on the combined map.
For example, compare the two Ikon products on January 9 and January 16, 2027 to see how holiday blackouts change the results.

### Check build and data status

Open **About** to find the site version, build date in UTC, and contact information.
The **rsmb.tv** link opens the main site from local and hosted previews.
Select **Open admin panel** to check catalog coverage and live conditions.
The panel is public and read-only.

The coverage counts use the full catalog. The live counts use each area's local ski day.
The panel shows the date and source of each snapshot. **Bundled** means the build supplied the data.
**Last verified** means a refresh failed and the app kept an earlier download.
**Snapshot unavailable** means the manifest loaded but one of its snapshot files failed verification or download.

### Map display

Pan or zoom the globe to explore. The map area control shows the number of matches in view.
A resort counts once if the view includes its marker, winter access point or terrain center.
Select **Search this area** to apply that area to **Results** and **Compare**.
After you move the map, select **Update area** to use the new view.
Results use the applied area until you update or clear it.
Open **Status key** to identify the operating status symbols.

Clear the area from the map control, the **Map area** filter, or the empty results panel.
Back, Forward, and shared links restore the map position and applied area. [Map area search research](../../docs/reviews/2026-11-21-ski-status-map-area-search.md)

At wide zooms, nearby areas share a count. Select it to zoom closer. The operating status layer shows areas reporting skiing out of current reports.
A question mark next to the area count means none have a current report. On the pass comparison map, counts show included areas out of partners.
These groups follow proximity and can cross a regional boundary. The selected resort stays separate.
Groups split into individual pins by zoom level 7 and regroup as you zoom out. Manual rotation and tilt carry through the transition.
**Resort icons** shows the resort logo or a mountain symbol.
Icons grow as you zoom in. Resort names appear between zoom levels 7 and 9.5 where space permits.
The operating status layer uses symbols and colors. A gold outline marks the selected area.

When the map and **Results** appear side by side, hover over a row or use the Tab key to focus it.
A cyan ring marks the matching resort on the map.
Pause over a marker to bring its row into view and highlight it. Moving across other markers quickly leaves the list in place.
The preview uses the selected layer, including units, pass access or daily snow. Move onto it to read it, or press Escape to dismiss it.
Hovering keeps the map position and selection. A group count previews what the numbers mean. Select the group to zoom in.

**Skiing status unknown** means the app has no verified operating report for today. Use **Check official conditions** in Results where an operator report is available.
Select a marker or a row for resort details, source links and location zoom controls. One tap works on a phone.
Use **Layers → Peaks and terrain in view** to inspect named features on the browsing map when available.

#### Find the lodge and the entrance

The marker shows the main day lodge or trail center when its location is known.
At a resort with several bases or no single lodge, the marker can show public skier services.
If the building is unknown, the map uses the winter entrance, lower lift station or terrain center, in that order.

Open **Visitor information** → **Bases and parking** to check the building name, source and review date.
**Approximate building location** means a site plan, address or nearby feature helped identify the likely building.
The building can be far from the road. Use **Getting there** for directions.
Weather forecasts use separate locations.

#### Mountain view

Select a resort and choose **Explore 3D** for a tilted view of the whole mountain. Use **Show runs and lifts** to start overhead.
Look for **round purple camera pins** in 2D or 3D. Hover or focus a pin to see the viewpoint. Select it to open that camera.
Turn on **Layers → Driving** to see **square road cameras** at zoom 11 and above. [Road previews](#driving-data-and-coverage)
Arrows on round resort pins show approximate viewing directions and turn with the map. Road previews and cards show the agency’s camera direction when known.
A short line connects an offset pin to its site when two cameras share a location or a label is nearby.
A dashed pin marks an approximate area. The operator has identified the sector or elevation but the mounting point is uncertain.
**Layers → Resort cameras** hides or restores the pins. Use **Go to… → Cameras** to find any in-app view, including cameras beyond the screen or behind a ridge.
Choosing a camera restores the layer, centers the map on the site and opens the viewer. Your tilt and rotation stay the same.
The **Cameras** list in resort details includes links to operator-only views.

Pause over a pin or focus it to see the viewpoint. If the resort supplies a snapshot and space permits, the preview includes the image.
Select the pin to load a player or open a panorama, gallery or full image.
The preview shows elevation, estimated air temperature and viewing direction when available, for example **7,756 ft · ≈27 °F · Facing NE**.
Switch units to see metres and Celsius. The full viewer retains the camera site and lift terminal.
The app uses published camera heights first, followed by mapped lift endpoints or the terrain height from [Open-Meteo](https://open-meteo.com/en/docs).
On preview, it sends the mapped camera coordinates and any known height to Open-Meteo. The ≈ symbol marks a current model estimate.
It reuses estimates for up to 15 minutes and hides missing or outdated values. A dashed pin covers an approximate area.
Try Silver Fir at [The Summit at Snoqualmie](https://www.summitatsnoqualmie.com/webcams), or compare the two views from the top of Ptarmigan at [Lake Louise](https://www.skilouise.com/mountain-cam/).
Snapshots refresh once a minute while the viewer is open and the tab is visible. **Refresh snapshot** requests a new image immediately.
The resort sets the capture schedule. Check the timestamp on the image or resort page to judge its age.

Some players require a second tap to play. Try **Reload player** if a feed stalls.
At [Fernie](https://skifernie.com/conditions/mountain-cam/), **Show snapshot** switches from the Cedar Bowl video to the operator’s still image.
Use **Show video** to return. At Aspen Snowmass, hover to see the latest panoramic still and select the marker to explore the panorama.
Choose **Show snapshot** or **Show panorama** to switch between the two. Cameras without an in-app feed link to the provider’s site.

Turn on **Layers → Ski terrain**. Zoom in until you see runs and lifts.
Keep the ski area near the center of the map.
At zoom level 11 or higher, the map shows a mountain preview when it finds ski lines near the center.
The preview includes **2D** and **3D** controls. You can pan to another resort with the results list open.

The default view is **2D**. Pale ridges and dark valleys show the relative height of the terrain.
Outdoor areas use shading unless you turned off **Terrain relief**.
Select **3D** to tilt the map at your current position. Arrows point uphill.
Zoom out to flatten the map. Zoom in again to restore the tilt.
The preview changes from flat at zoom level 9.5 to a 40° tilt at level 11.
Shared links and browser history restore the camera angle, including a partial tilt.
Select **2D** to keep the map flat when you zoom.

To see the whole ski area, double-click its marker. You can also select **Show runs and lifts** in the resort details.
The map fits the arrival point, the main ski network and nearby peaks from the trail map.
When most lifts climb the same face, the map puts that direction at the top.
A wide area can open with only the lift lines. Zoom in to see the runs.
For an area without mapped trails, select **Show mountain view** to find the arrival point.
Open **Visitor information → Trail maps** for the operator's map. The interactive map can show only part of the trail network.
On a phone, **Explore 3D** collapses the details panel for more space. The camera button stays beside the resort name.
Select **Resort details** to open the panel again.

Use **Go to…** to find a base, peak, lift, run or visitor site.
Select a line on the map to inspect it. At a crossing, choose a feature from the list.
Select the center of a dining or camera symbol to open it.
A drag or a pinch cancels the selection gesture.

The report opens above the resort details. If the details panel is closed, the report opens on the map.
You can pan or preview another line while the selection stays visible.
Use **Show lift**, **Show run** or **Show on map** to return to the selection.
For a mapped run, the outline includes all sections of that feature in the tiles loaded at selection time.
Other runs with the same name keep their own outlines.
A unique lift with a known route can show the full path between terminals.

**Collapse report** keeps the name and status visible. **Close feature details** returns to the previous panel. A lift can be open while the resort has limited service.
Check the source and time. **Last reported** describes older evidence. **Status unknown** means there is no verified match for that feature.

Escape dismisses one item per press. Close an open menu or viewer first, then a preview, then the selected feature.
Selecting empty map space also clears the feature. **Refit mountain** returns to the whole resort.

#### Find a resort place

1. Select **Layers → Resort places** to show buildings, parking and other visitor sites.
2. Choose a pin or open **Go to…** to find a place by name.
3. Check the location type, review date and source on the place card.
4. Press **Escape** to close the card. Focus returns to the original control if it is still visible.

**Source** opens the evidence for the selected place. **Building** opens a separate source for the host building, if available.
Some sources have no date. The aerial view can help you identify a roof or a parking surface.
Use **Places data** to download the selected area's records.

#### Interpret a parking pin

| Map item | What it shows |
| --- | --- |
| Lot outline | The mapped boundary. The blue fill excludes islands inside the lot. |
| Parking section | Only the part of the lot that the review could identify. |
| Approximate parking area | The general site. The limits remain uncertain. |
| Parking garage | The building or site. Select **Show** on the card to find a linked approach, if available. |
| Road junction | The turn toward a garage. Follow signs to the entry lane. |
| Parking entrance | The mapped entrance. Check local signs for winter restrictions. |

At Avet, Möslbahn, Täsch and Disentis, the garage and approach cards link to each other.
At Moonlight, Montage and Perca, the place card links to an alternative day lot.
Selecting a place leaves the driving destination unchanged. Confirm access, fees, reservations and hours with the resort.

The [visitor inventory](research/visitor-facilities/parking-onsite/current.csv) covers 412 areas, 2,185 pins and 2,676 searchable entries.
Of these areas, [408 have parking](research/visitor-facilities/parking-onsite/areas.csv). The map shows 534 complete lot outlines and 60 partial outlines.
See the [winter photographs and operator guidance](research/visitor-facilities/parking-onsite/README.md), [five approximate sites](research/visitor-facilities/parking-onsite/followups.csv) and [four areas without parking pins](research/visitor-facilities/area-parking/README.md#four-areas-without-a-pin).

#### Adjust the terrain

In 3D, **Layers → Vertical exaggeration** offers true height, 1.25× and 1.5×. Extra height makes small ridges easier to see and changes apparent steepness.

**Terrain** is the default in 2D and 3D. Toggle **Aerial** or **Imagery** on the map, or choose a source in **Layers → Resort imagery**.
Adjust **Photo opacity** to blend photos with shaded terrain. Shared links keep the source, opacity and 3D height setting.

- **USDA aerial photography** covers the contiguous U.S. The [USGS overview](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) stays visible as you zoom in for [NAIP detail](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer). Capture dates vary. No key is needed.
- **[Mapterhorn imagery](https://mapterhorn.com/data-access/)** offers a global mosaic without a key. Dates and resolution vary.
- **Esri World Imagery** shows detailed aerial and satellite photography. The date and season can change across the map.
- **Sentinel-2** opens the newest qualifying image. Use **Capture date** to look for winter snow. If clouds obscure the slopes, try a different day.

The map requests imagery only when selected. [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a) supplies Sentinel-2 color imagery at 10 m per pixel.
The search covers the past year. It includes images with at most 20% cloud cover across the entire scene.
The map shows the capture date in the ski area's time zone. Operating reports have separate timestamps.
A shared link keeps the capture you select. If that capture leaves the catalog, select another date in **Layers**.
The date disappears when you move outside the image.
The map shows the first available tiles and keeps the underlying map in the gaps.
If no tiles appear within 15 seconds, select **Retry imagery**.
**Previous view** closes the imagery layer.

To enable Esri locally, set `VITE_ARCGIS_API_KEY` in `.env.local`. Restart Vite.
For production, set the same variable in the build environment. Rebuild the site.
Use a [browser key restricted to basemaps and permitted referrers](https://developers.arcgis.com/documentation/mapping-apis-and-services/security/security-best-practices/). It is included in the client bundle. Without a key the Esri option is disabled.
[Imagery samples, licensing and costs](../../docs/reviews/2026-12-18-ski-status-resort-imagery.md)

Select **Previous view** to restore the earlier map position or return to the comparison you opened the mountain from.
Zoom out to explore the surrounding resorts instead. Over 1.5 zoom levels, detail and imagery fade,
the camera levels out and the automatic uphill heading turns north. Zoom back in during the transition to reverse it.
After zooming out, the resort stays selected and the shortlist stays available in **Compare**.
If a name search hides nearby areas, use **Show nearby resorts** to clear just that search.

Right-drag, use Shift with the arrow keys, or twist and slide two fingers. **Layers** also has **Rotation** and **Tilt** sliders.
Select **3D** to tilt a mountain. Manual changes to either angle persist while zooming, and the other angle can still adjust automatically.
Use **Refit mountain** to resume both automatic adjustments.

| Control | Action |
| --- | --- |
| **North up** | Turn the map so north is at the top. |
| **Refit mountain** | Restore the initial view. If the map cannot load the landmarks, use this control to try again. |
| **3D** | Tilt the map to see the slopes at their true vertical scale. A ridge can hide a run. |
| **2D** | Return to the overhead view. |
| **Previous view** or Escape | Restore the map position, zoom and angle that you used before opening the mountain. |

Open **Layers** for landmark names and heights that do not fit on the map.
A summit and the upper lift station can have different elevations. The ≈ symbol identifies an estimate from mapped lift data.

**Check the status of a lift or run**

Select a lift or run to see its reported status. You can also select a line in the overview.
The popup shows the source and the local observation time when available.
**Time unknown** means the operator supplied no usable observation time for that lift or run.
For a daily trail bulletin, the popup can show only the date.
Check the operator's trail map and reports before you ski.

- Gray means the operator reported a closure. **Last reported closed** includes closures with old or unknown times.
- **Moving means open** indicates that each moving symbol has a current open report.
- In **All resorts**, **Illustrative motion** shows travel direction.
  Scheduled lifts can move before opening, even when the resort reports zero lifts open.
  A lift or run marked open can move even if its report has no time.
  Lifts on hold, scheduled runs and closed routes stay still.
  Check the operator's report for current openings.
- In **Ski today**, only lifts and runs with current open reports can move.
- The map shows a sample of routes. A stationary line does not establish a closure.
- **Zoom in to see motion** means the visible routes are too short for the symbols at this scale.
- Chairs follow each other uphill. Each gold dot on a chair represents one seat. A hollow chair indicates unknown capacity.
- Cabins represent gondolas and trams. Colored dots follow turns downhill and show run difficulty.

The symbols illustrate direction and capacity. They do not track people or vehicles.
Open **Layers**. Use the animation switch to pause or resume movement.
The map starts with motion off if your device requests reduced motion.
Gray closure marks remain visible when you pause motion. Turn off **Ski terrain** to hide the lines and symbols.

#### Map layers and sources

The map fits countries, states, and provinces using shared geographic bounds. The continent filter matches the `CONTINENT` and `ISO_A2_EH` fields in Natural Earth v5.1.2. [Natural Earth country data](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/), [Terms of use](https://www.naturalearthdata.com/about/terms-of-use/)

Select the **Layers** icon next to **Fit results**. The panel opens next to the map controls.
Layer changes apply immediately. You can pan or zoom the map while the panel is open.
Press Escape or select **Close** to return focus to **Layers**.
If a driving card and **Layers** are open together, Escape closes **Layers** first.
Use **Map markers** to show resort icons, operating status, pass access, a mountain statistic or **Daily snow forecast**. Choosing a trip date defaults to forecast snow unless you picked another marker layer. A gray marker in a metric layer means that the value is unknown.

Turn on **Driving** in **Layers** to show mountain passes and road reports. Zoom in to see cameras and parking entrances.
Select a marker on the map. To use the keyboard, open **Driving features in view** in **Layers**.

Open **Driving access** in the resort details. Select an arrival and an approach. Select **Show approach on map** to fit the reviewed road sections.
Select **Get directions** to open the selected entrance in Google Maps.
Shared links include the layer and selected approach. A location filter clears the approach when it removes the selected resort. [Driving data and coverage](#driving-data-and-coverage)

Select the information icon at the bottom right of the map. It shows the source credits and data license.
Download the catalog points, base points, lodge points, mountain views or terrain from this panel.
The lodge file uses [OpenStreetMap](https://www.openstreetmap.org/copyright) and [Overture](https://docs.overturemaps.org/attribution/) data, including [Microsoft building footprints](https://github.com/microsoft/GlobalMLBuildingFootprints).
Other sources include [USGS aerial imagery](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer) and [GSI Japan maps and imagery](https://maps.gsi.go.jp/).

The pass layer uses brand icons for included access. A yellow **+** marks a multi-pass area. The badge gives priority to a selected pass that matches the area. Orange marks discount-only access. Gray marks unconfirmed access.

The app serves pass images with its site files. If an image fails, the map uses a colored dot. Pass controls show initials.

| Pass | Source |
| --- | --- |
| Ikon | [Ikon Pass favicon](https://www.ikonpass.com/favicon/favicon-white-32x32.png) |
| Epic | [Vail Resorts My Epic app icon](https://apps.apple.com/us/app/my-epic-skiing-snowboarding/id395375487) |
| Indy | [Indy Pass website icon](https://www.indyskipass.com/themes/custom/origin/images/favicon/apple-touch-icon.png) |
| Mountain Collective | [Cached Mountain Collective site icon](https://www.google.com/s2/favicons?domain=mountaincollective.com&sz=64) |

An acreage value such as `200+` gives a minimum. The table sorts by that minimum. If the minimum leaves more than one possible color range, the map shows a gray dot.

The globe uses the CARTO Dark Matter background. Land-use details, waterways, and water labels appear from zoom level 3. In **Layers**, turn on **Terrain relief** to see shaded slopes. The shading starts to fade in at zoom level 4. It increases up to level 13. The first view fades in after the visible tiles load. Mapterhorn supplies the elevation tiles. [CARTO Basemaps](https://docs.carto.com/faqs/carto-basemaps), [MapLibre hillshade](https://maplibre.org/maplibre-style-spec/layers/#hillshade-exaggeration), [Mapterhorn elevation tiles](https://mapterhorn.com/data-access/)

State and province lines fade in from zoom level 3. They reach 50% opacity at level 4 and full opacity at level 6. The lines draw above the terrain and snow layers.

Interstates and other major highways start to fade in near zoom level 6. They get brighter near level 9 so you can follow them over the terrain and snow layers. Route shields fade in between levels 9 and 10 where the basemap has a route number. Place and ski area labels have priority. The detailed basemap roads take over at level 12.

Turn on **Snow depth** to see NOAA estimates for the contiguous United States. The layer fades in at regional zoom. It starts to fade out when resort outlines appear at zoom level 9. It is barely visible at level 13 and disappears at level 14. NOAA uses grid cells about 1 km across. Open **Layers** for depth ranges in the selected units. [NOAA Snow Analysis](https://www.nohrsc.noaa.gov/nsa/), [Snow depth service](https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer)

Resort boundaries appear at zoom level 9. Runs and lifts appear at level 11.
At level 12, the cyan boundary fill disappears. The dashed outline stays visible.
The map shades only runs with a mapped area. A trail line cannot create a shaded area.
Lift stations appear at level 13. Dashed gold lines show lifts.
Station points can cover a closed lift. The map hides them in the fitted view and in previews with lift closures.

Run colors follow the local difficulty scale. Cyan marks Nordic trails. Violet marks ski touring routes.
Hover over a run or lift, or tap it to see its name and type.
Open **Layers** for the difficulty key and the **Ski terrain** control.

Mountain peaks use triangle markers. Trail-map triangles appear at zoom level 8. They grow at level 9 and get names at level 10. The basemap can supply other peaks within 10 km of a catalog ski area. These peaks use the same steps at levels 10, 11, and 12. Hover or tap a triangle to see the peak name. If the source gives an elevation, the popup shows it on a second line. It rounds the elevation to the nearest whole foot or meter in your selected units. Use **Layers → Mountain peaks** to hide the markers. [Peak records](#mountain-peaks)

Use **Results** or **Compare** during a map failure. If the background fails, select **Retry background**. If the map or its markers fail, select **Retry map**. The new map opens at the last saved position. It keeps the filters and selected area. The map receives keyboard focus after the retry.

If a shading layer fails, turn **Terrain relief** or **Snow depth** off. Turn it on again to load new tiles.
If the 3D surface fails, select **2D**. Then select **3D** to reload the surface.
If mountain details fail to load in a preview, select **Retry mountain**.
The map keeps your position. In the fitted view, select **Refit mountain** to retry.

If the ski terrain fails, select **Retry ski terrain** at resort zoom. This retry keeps the map position and filters. [Terrain coverage and updates](#runs-and-lifts-at-resort-zoom)

## Catalog

On December 15, 2026, the catalog had 598 map points in 21 primary countries.
The United States had 334 points. Canada had 80. Other countries had 184.
The country filter also includes Germany through shared areas.
There are 136 areas with included Ikon access and 98 with Epic access. There are 297 areas with included Indy access and 34 with Mountain Collective access.

All 598 areas have at least one published statistic. The catalog has 534 conventional downhill areas, including areas with Nordic trails. Of these, 449 have all six main comparison fields. Mapped terrain values cover 539 areas.
These totals include historical downhill data for Eagle Point and Snowstar.
For 2026/27, Eagle Point is closed and Snowstar offers tubing only. [Season notices](#indy-destinations)
The downhill and night skiing filters exclude both areas. The downhill filter returns 532 areas, including 447 with all six fields.
Both areas remain available in a name search without these filters.
There are 336 direct Wikipedia links and 26 verified Google Maps destinations.
All 598 areas have a bundled resort icon.
The map loads its markers first. It requests icons for individual markers in view as groups split.
The **Resort icons** layer shows a mountain symbol until an icon is available.
The map keeps loaded icons when you pan. A background retry also retries missing icons.
[Catalog review](../../docs/reviews/2026-11-21-ski-status-catalog-coverage.md) · [Data quality batches](research/data-quality-log.md) · [Icon index](data/runtime-icons.json)

| Published field | Areas |
| --- | ---: |
| Skiable acreage | 455 |
| Vertical drop | 551 |
| Lift count | 555 |
| Trail count | 577 |
| Base elevation | 552 |
| Summit elevation | 536 |
| Downhill trail length | 134 |
| Nordic trail length | 102 |
| Highest lift terminal | 185 |
| Lowest lift terminal | 145 |
| Night skiable acreage | 10 |
| Difficulty breakdown | 398 |
| Season window | 70 |
| Official conditions link | 566 |
| Planned season dates | 272 |
| Average annual snowfall | 247 |
| Average monthly snowfall | 78 |
| Monthly snow depth series | 96 |

Indy Pass profiles give acreage, elevations, and difficulty figures for individual areas. Use the operator or tourism authority when it gives a more precise area boundary. [Arctic Valley profile](https://www.indyskipass.com/our-resorts/arctic-valley), [Hohsaas area elevations](https://www.valais.ch/book/en/service-providers/saastal-ski-tickets)

| File | Use |
| --- | --- |
| [Area statistics](data/areas.json) | Resort sites, published mountain statistics, and official report links. Empty fields display as unknown. |
| [Locations and mapped terrain](data/locations.json) | Terrain points, local time zones, and mapped values from the November 16 OpenSkiData build. Each point has source links. |
| [Resort bases](data/resort-bases.json) | Visitor entrances verified against operator directions and lower lift stations matched from OpenSkiData. |
| [Lodge points](data/resort-lodges.json) | Marker coordinates and sources for day lodges, trail centers and public skier services. See [Marker records](#marker-records). |
| [Resort terrain index](data/resort-terrain.json) and its [NAS archive](#local-assets) | Footprints, runs, lifts and lift stations for 585 areas. The index records checksums and shared terrain groups. |
| [Reviewed terrain supplements](data/terrain-supplements.json) | Selected lift sections, stations, runs and OpenStreetMap paths. See the [first 24 checks](research/terrain-sources-2026-12-18.md) and [14 follow-up checks](research/terrain-follow-up-2026-12-18.md). |
| [Resort peaks](data/resort-peaks.json) | Summit locations and evidence from official trail maps. |
| [Runtime icon index](data/runtime-icons.json) | File paths and SHA-256 checksums for the icons in the app. |
| [Pass memberships](data/passes-2026-27.json) | Family access for the 2026/27 season. The details show discounts and listings with unconfirmed access. Each entry links to a source. |
| [Pass products](data/pass-rules/) | Verified product rules by family, season, resort, and local date. |
| [Season dates](data/seasons.json) | Actual first and last ski days, planned dates, and published recurring windows. |
| [Snow history](data/snow-history.json) | Published annual snowfall, historical monthly snowfall totals, and snow depth. Values use centimeters and include sources. |
| [Resort links and icons](data/resort-links.json) | Verified Google Maps destinations, Wikipedia article titles and sections, and sources for bundled icons. |
| [Checked operator reports](data/conditions/operator-reports.json) | Dated operations, open terrain counts, and some named lifts and runs. |

Use the same area ID in the area, location and pass records. Add one terrain center per area. Add one membership per pass family.
Put the map point's country in `country`. Put other verified countries that the same area covers in `otherCountries`. Add the state or province code where applicable. [Catalog validation](../../src/features/ski-status/catalog.ts)
Use the area ID as the resort icon file name. Give each bundled icon a source. For a Google Maps destination, keep the operator directions or other source with the URL. Use the location, ski area ID, or operator site to match Wikipedia articles. If the town or mountain shares the article, link to the ski area section. [Resort links and icons](data/resort-links.json), [Wikidata ski-area identifier](https://www.wikidata.org/wiki/Property:P6400)

Use operator fact sheets, trail maps, and lift inventories. Use regional ski associations or public tourism agencies when they describe the same area. If the figures disagree, compare what each source includes. [Measurement rules](#comparable-mountain-statistics)

Record the source URL, fields, and verification date in `statSources`. List each field once. Use the note to explain conversions, calculated totals, and terrain scope.
Set `reportCheckedOn` when you verify an official conditions link. Use `exportLicense` on a field citation when its terms permit CSV export.
Use `statsUrl` for published fields without a field-specific citation. Use absolute HTTPS links without credentials. Keep the pass access source in the pass record. [Catalog validation](../../src/features/ski-status/catalog.ts)

Panorama's summit elevation covers Goldie Plateau. Its highest lift terminal covers the Summit Quad. Lutsen reports 825 feet of lift-served vertical. [Panorama mountain stats](https://www.panoramaresort.com/public/while-you-are-here/mountain-stats), [Lutsen mountain stats](https://www.lutsen.com/mountain-info/trail-map-mountain-stats)

The **Mapped** columns use OpenSkiData. **Mapped elevation span** subtracts the mapped low point from the mapped high point.
It covers 537 areas. The **Base**, **Summit**, and lift terminal columns show published elevations or documented ground estimates for those locations.
The catalog has counts for named mapped downhill runs at 484 areas and for Nordic trails at 45.
Each count uses operating routes of the given activity. Segments with the same name count once. Routes without names can contribute to the mapped distance. [OpenSkiData dataset and license](https://www.openskidata.org/#license)

### Season and snowfall

The area details label dates **Recorded**, **Scheduled**, or **Estimated**.
If only older records are available, the dates appear under **Last recorded season**.
The **Typical season** row gives the usual dates and their source. When enough completed seasons are available, it also gives the typical length in days.
In **Compare**, open **Columns**. Select **Typical season length** to compare or sort the values.
The month filter and comparison columns use the same typical season as the details. [Date rules](#opening-and-closing-dates)

The chart appears if a month has a snow measurement or falls within the typical season.
Snowfall bars and the depth line share a scale that starts at zero.
A strip below the month labels marks months in the typical season. Without monthly measurements, the chart shows only this strip and the month labels. [ONS axes and gridlines guide](https://service-manual.ons.gov.uk/data-visualisation/guidance/axes-and-gridlines)

The chart shows October through May in the Northern Hemisphere. It shows April through November in the Southern Hemisphere.
The chart uses the ski area's local date. A vertical line marks today when the date is in this range.
The chart selects the current month if it is visible. Otherwise, it prefers the first month with both measurements.
If no month has both, the chart selects the first month with a reading.
Without readings, it selects the first month of the typical season on the chart.
A zero is a measurement. A refresh keeps the month you selected.

Hover or tap a month to inspect it. With a keyboard, press Tab to enter the chart. Press an arrow key to select another month.
Open **Monthly values** for a table and links to available measurements.
A gap in a series indicates a missing reading. Reported zeros appear at the baseline. [W3C radio group pattern](https://www.w3.org/WAI/ARIA/apg/patterns/radio/), [W3C table headers guide](https://www.w3.org/WAI/tutorials/tables/two-headers/)

Monthly snowfall is the average of the monthly totals. Snow depth measures settled snow at the given location.
Open **Snow sources** for the source of each measure. Citations with the same provider, site, and period share an entry.

1. Use the same area ID in the snow history and the catalog.
2. Record snow measurements in centimeters. Use month numbers `1` to `12`.
3. Keep reported zeros. Omit a month when its value is unknown.
4. Give each series a source. Include its measurement location and period when available.
5. If the annual figure uses a different source, add an `annualSource` object. Set its `label` and HTTPS `source`. Add `location` and `period` when known. The reader also accepts an HTTPS URL in `annualSource`.

Use `survey` for snow depth surveys. Use `station` for averages of daily station readings. Use `monthly-peak` for the average of each month's maximum snow depth.

#### Snow history methods

- Copper Mountain averages October through April totals from its 2005/06 through 2024/25 seasons. Mt. Baker averages November through April totals from 11 seasons, 2015/16 through 2025/26. [Copper Mountain snowfall history](https://www.coppercolorado.com/the-mountain/mountain-safety-stats/winter-mountain-stats/), [Mt. Baker snowfall archive](https://www.mtbaker.us/the-mountain/snowfall-statistics/)
- The 28 USDA station series use at least five consecutive winters from 2015/16 through 2024/25. Each month from November through April needs at least 90% of its daily depth readings. Each winter has equal weight. The Sunshine Village snow course uses early-month measurements. [USDA Snow Survey station index](https://wcc.sc.egov.usda.gov/nwcc/yearcount?counttype=statelist), [Alberta snow survey](https://rivers.alberta.ca/Contents/SnowPack/2016/4/aprmsc.pdf)
- The NOAA daily series use U.S., Canadian and Norwegian stations. Historical series for Dryden Airport, Shanty Bay, Kenora Airport, and Allison Pass identify the station and its distance from the winter entrance. The Diamond Lake SNOTEL record gives recent measured depth. Each series uses at least five consecutive winters from November through April. Use only readings that pass NOAA quality checks. Monthly snowfall needs all daily readings. Monthly depth needs at least 90% of daily readings. Each winter has equal weight. [NOAA daily data](https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily)
- The Swedish SMHI depth series use quality-checked daily readings at Abisko and Katterjåkk A. Each series covers five consecutive winters. Each month from November through April has at least 90% of its daily readings. Monthly means give each winter equal weight. [SMHI snow-depth observations](https://opendata-download-metobs.smhi.se/api/version/1.0/parameter/8.json)
- U.S. snowfall normals use the 1991–2020 period. Each month shown uses at least 20 years of readings. Match stations within 7.5 km and 200 m of the resort base or mapped low point. [U.S. Climate Normals](https://www.ncei.noaa.gov/products/land-based-station/us-climate-normals)
- The Canadian climate normals use 1991–2020 data from federal and Québec weather stations. New matches use a distance of up to 7.5 km and an elevation difference of up to 200 m. [Canadian Climate Normals](https://climate.weather.gc.ca/climate_normals/index_e.html), [Québec monthly normals](https://www.donneesquebec.ca/recherche/dataset/normales-climatiques-mensuelles)
- The Silver Star Mountain snow course near Sovereign Lake uses BC River Forecast Centre surveys from 1991 to 2020. Each monthly value averages accepted depth readings within seven days of the first. The five winter months use 9 to 27 surveys each. [BC manual snow survey archive](https://www.env.gov.bc.ca/wsd/data_searches/snow/asws/data/allmss_archive.csv)
- The Bloods Creek snow course near Bear Valley Adventure Company uses California DWR measurements from 1991 to 2020. Each monthly mean uses one unflagged depth measurement per winter within seven days of the first. The February, March and April means use 30, 30 and 29 surveys respectively. [Bloods Creek station and survey data](https://cdec.water.ca.gov/dynamicapp/staMeta?station_id=BLD)
- The Japan Meteorological Agency series use 1991–2020 normals for monthly snowfall totals and maximum snow depth. Each depth value is the average of that month's maxima. [Hakuba climate normals](https://www.data.jma.go.jp/stats/etrn/view/nml_amd_ym.php?prec_no=48&block_no=0396&year=&month=&day=&view=)

### Marker records

1. Match the public winter facility to an operator map and a mapped building or named point.
2. Store the area ID, facility name, coordinates and HTTPS source in [the lodge file](data/resort-lodges.json).
   Use longitude first. Keep the record even when the marker and entrance share coordinates.
3. Use `lodge` for a day lodge or trail center. Use `skier-services` for a public ticket office or service building.
4. Set `approximate` to `true` when the building match is uncertain. Omit the record if the evidence conflicts.
5. The file's `checkedOn` date applies to the initial review. For later checks, set `checkedOn` on each facility you review.
   Save sources and unresolved locations in the [batch log](research/data-quality-log.md).
6. Store verified entrances in [the base file](data/resort-bases.json). Keep the same entrance coordinates in the seasonal `mapPin` record.

The marker can differ from the first lodge in the seasonal list.
For example, the June Mountain marker identifies June Meadows Chalet. Drivers arrive at the lower J1 ticket office.

### Runs and lifts at resort zoom

OpenSkiMap uses OpenSkiData. OpenSkiData combines OpenStreetMap ski features with Skimap.org area records. It adds place names from Who’s On First and elevations from Mapterhorn. Ski-status builds its tiles from the downloadable data under ODbL. [OpenSkiData source and license](https://www.openskidata.org/#license)

The December 18 build combined the December 13 [OpenSkiData snapshot](https://www.openskidata.org/#whats-in-the-data) with 88 [OpenStreetMap ways](https://www.openstreetmap.org/copyright) from December 17, including one extension at Nelson Nordic.
The archive covers 585 of 598 areas. It contains 457 footprints, 49,995 run features, 6,411 lift features and 8,661 lift stations.
A trail or lift can have several segments. Two resorts can share a segment. Use the operator report to check current openings.
Some maps show only part of a network. Open **Visitor information** and select **Trail maps** to see other routes and sources.

Each footprint, lift, run and station has a string `sourceId`. MapLibre uses this value as the feature ID.
The importer uses `<source layer>:<feature_id>` for OpenSkiData and `osm:way/<way ID>` for supplemental ways.
It rejects empty or duplicate IDs in each source layer before it makes the tiles.
All parts of a feature keep the same ID across tiles and zoom levels. A new source ID in a later snapshot changes the map ID.
The operator report still matches each lift or run by resort, type and name.

1. Download the GeoPackage and its `metadata.json` from the same build. [OpenSkiData downloads](https://www.openskidata.org/#downloads)
2. Install the Python bindings for GDAL and the Tippecanoe command. [Tippecanoe](https://github.com/felt/tippecanoe)
3. Run the importer.

   ```bash
   python3 projects/ski-status/scripts/build-resort-terrain.py path/to/openskidata.gpkg path/to/metadata.json
   ```

4. Review missing and shared area matches. Check the [supplement rules](#partial-networks). Compare the base points with the previous file.
5. Update the [terrain fixture](#terrain-fixture) if the tile fields change or if the data for Heavenly or Lake Louise changes. Run the archive tests.
6. Keep the full PMTiles file on the NAS. Commit the index, `resort-mountains.json`, bases, and any changes to `locations.json` or `terrain-supplements.json` together.

#### Partial networks

Use `terrainSources` in [locations.json](data/locations.json) for complete sectors that match the resort and activity.
For a partial network, check the operator's winter map. Record its HTTPS URL without credentials in [terrain-supplements.json](data/terrain-supplements.json).
Use one method per area.

- Set `runSector` to an OpenSkiData area ID for Nordic trails or guided snowcat runs. This adds only lines for the selected activity.
- List individual OpenSkiData feature IDs in `runs`, `lifts` and `stations` for a resort that shares a larger network.
- For a missing section of an existing Nordic or touring network, use `extensions`. Start at a confirmed upstream endpoint within 3 m. Review the route if any later vertex comes within 5 m of the network. This avoids adding a second copy when the upstream map changes. Keep the reviewed winter extent even when the underlying way continues farther.
- For Nordic or touring routes absent from OpenSkiData, record each OpenStreetMap way in `ways`.
  Include a unique numeric ID, a name and at least two distinct points. Enter longitude first.
  Keep all points within 12 km of the resort. Check each route against the winter map. Exclude paths for other activities.
  Set `osmTimestamp` to the source time in UTC, for example `2026-12-17T21:20:51Z`.

If a reference disappears, check its status and location in the new source.
If a resort gains upstream trails, compare them with the saved ways before you update the selection.
The importer rejects duplicate keys and records the SHA-256 checksum of the supplement file it read.
Keep the existing `resort-bases.json` in the data directory during a rebuild. It supplies the verified entrances.
The importer excludes partial matches from base selection. Guided runs have no skier animation.

#### Mountain data and status matching

The importer builds [one record per mapped area](data/resort-mountains.json) before it clips the lines and removes elevations.
Each record includes an outline for the camera and an elevation range when available.
For lift-served areas, the outline excludes distant Nordic and touring routes. These routes remain in the map tiles.
Areas without qualifying lifts keep their trail network and activity types in the overview.

- Lift paths start at the lower terminal. The importer excludes private lifts, tubing lifts and zip lines from uphill paths.
- Both terminals need elevations. The rise must reach 5 m and 3% of the horizontal distance between terminals.
- Chair capacity must be one to eight seats. The importer omits a count that conflicts with the chair name.
- Each named run keeps its longest qualifying descent. The importer tolerates up to 2 m of height variation.
- A descent must drop at least 8 m over at least 60 m. Its average grade must reach 4%.

The [status matcher](../../src/features/ski-status/mountainStatus.ts) checks the area, feature type and name.
It ignores accents, case and punctuation. A lift abbreviation must identify one lift in both lists.
At Big Sky, a final number can indicate chair capacity. The mapped seat count must confirm this match.
At Heavenly, the matcher recognizes **Gondola**, **The Tram** and **Mott** from the operator's lift list.
It matches **Cloud Nine** to **Cloud 9** and **Dipper Return Lower** to **Lower Dipper Return**.
The matcher keeps upper and lower runs separate. It skips names shared by different trail activities.
If one list contains both a full name and its abbreviation, the map cannot select a unique report.
That line stays still. The map does not assign a status to it.
Resort totals cannot establish the status of a single lift or run.

When the camera stops, the map checks visible ski lines near the center.
It waits for the ski tiles. A slow snow or elevation tile cannot delay this check.
It loads one mountain file and requests the complete report if the compact report omitted runs.
The compact report lists every reporting area. The map can show examples for an area absent from this list.

A terrain group identifies a set of ski lines in the map tiles.
The map checks the group before it applies a report to a name.
Resorts with identical terrain groups share observations, current closures and zero counts. Panning between their markers keeps these limits in effect.
Each observation keeps its original source and time.
A current observation takes priority over an old or undated one.
For observations of equal age class, a closure takes priority, then a hold, then a schedule, then an opening.
For partial overlaps, the map cannot identify a common line by name alone.
It keeps the reports separate and suppresses examples for the affected list.

**All resorts** checks lifts and runs separately for illustrative motion.
If the operator supplies no list, the map can use eligible mapped paths.
In that case, the map cannot identify individual closures.
The [hosted feed](../../shared/skiHostedReport.ts) excludes private operator lists, including the Vail Resorts list for Heavenly.
If the operator lists a scheduled lift by name, the matching lift can move. Its status stays **Scheduled**.
An undated opening can serve as an example. A dated opening that expired qualifies only after the whole list expires.
The map ignores future observations and future retrievals.
Gray lines keep the last reported closure in **All resorts**. The popup keeps the original time or date after the report expires.
A current count of zero cancels earlier open observations for that type of route.
With zero lifts open, only lifts marked **Scheduled** can move.
With zero runs open, all skiers stop.
A later observation with a precise time can confirm that a lift or run reopened.
If the zero count has only a date, the map cannot determine which report came first.
Examples never change status, closure colors or totals.

The map uses the [observation times for the reported list](#operating-status-and-terrain).
Each lift needs its own observation time to confirm current service.
An undated trail can use the bulletin date only if both records came from the same source and retrieval.
A current resort closure stops all motion.
A matched closure applies to each named segment and polygon, including features without animation paths.
An explicit operator color takes priority over the mapped downhill grade.
The map uses the local grading system when the report gives no recognized color.

The [build plugin](../../scripts/ski-mountain-data-plugin.ts) publishes one file per area.
Map credits link to the full dataset. The browser validates each file and stops a stalled request after 12 seconds.
The camera gives lifts with more vertical rise greater weight. It keeps north up when the main lifts face opposite directions.
Check the custom views for Heavenly and Snowshoe after each import.
See the [design study](../../docs/reviews/2026-12-17-ski-status-terrain.md) for the original measurements.

#### Area and base selection

The importer checks the file size, layer names, feature counts, and build times. It matches each area by source ID or by a footprint that fits its location and activity.
When separate upstream records cover a single catalog area, list the verified sector links in `terrainSources`. Each link must resolve to one operating sector with the area's country and activity. An explicit OpenSkiMap object link can identify a verified trail group without a named source record. The same country and activity checks apply.
The tiles assign only Nordic trails to cross-country areas. They assign only ski touring routes to ski touring areas.
The importer keeps verified entrances for areas in the current catalog.
It considers mapped bottom stations near operating ski lifts.
It excludes private lifts, tubing facilities and zip lines from the lift count.
It checks access tags and lift names because some records omit the access tag.
It counts only the lower terminal when the two elevations differ by at least 5 m. It can consider both ends of a flat lift.
The importer groups all sectors of each resort before it selects a base.
It counts a shared lift or station once per resort.
The inferred base requires a lift cluster, or one qualifying lift at a single-lift area.
An inferred base can supply a forecast location. It supplies the marker only when the resort has no building record.
The terrain import leaves lodge records unchanged. Use a verified entrance for directions.
The importer updates named route counts when the location file uses the same build. It accepts hexadecimal IDs and UUIDs.
Kimberley Nordic Club has an interactive terrain group from December 13. Its mapped comparison fields await a matching location snapshot.

The importer builds files in a temporary directory. It verifies the archive before it updates the index.
It saves each archive in a NAS folder with its checksum as the folder name.
If a file replacement fails, the importer restores the previous JSON files.
The `data/resort-terrain.pid.lock` file prevents simultaneous builds.
If a build leaves this file, verify that the process has stopped. Then, remove the file.

### Mountain peaks

Check the operator's trail map for named summits in and near the ski area. Use a geographic names office or a topographic map to verify each summit location. Use the name on the trail map when it identifies the summit. Match any difference in names before you add a point.

Add one record per summit to `data/resort-peaks.json`. Give the point as longitude and latitude. Record `locationSource` and the check date in `checkedOn`. Add the direct operator map URL and the area ID to `trailMaps`. If more than one ski area shows the same summit, add each area to that list. Set `elevationFt` when a source gives the summit elevation. Give the URL in `elevationSource` if a separate source gives that value. Use the location of the summit for the point. Lift stations and trail endpoints have their own terrain records. [Peak data](data/resort-peaks.json), [Data checks](../../src/test/skiStatusResortData.test.ts)

Use `forecast: true` on at most one mapped summit per area. Match the named summit and published elevation to the operator’s winter terrain. The collector sends the verified elevation to Open-Meteo in meters. The resort details show the location, elevation, and validity period. [Open-Meteo elevation parameter](https://open-meteo.com/en/docs)

### Local assets

The ski-status asset folder is `N:\projects\ski-status\assets` on Windows. On WSL, Vite uses `/mnt/n/projects/ski-status/assets`.
Connect to the share in Windows. If WSL cannot see the drive, mount it from an Ubuntu shell.

```bash
sudo mount -t drvfs N: /mnt/n
```

If you use a different path, set `SKI_ASSETS_ROOT` in `.env.local`. Restart Vite.
Set the same variable in the shell before you run the archive tests or the terrain importer.
The importer also accepts `--assets-root`.

- `runtime/pass-icons/` and `runtime/resort-icons/` hold the release icons. Update the checksum in `data/runtime-icons.json` when you change an icon. Keep the source in the catalog or pass documentation.
- `runtime/terrain/<checksum>/resort-terrain.pmtiles` holds the archive named in the terrain index. Vite sends the byte ranges that the map requests.
- `trail-maps/` and `resort-icons/` hold research copies. Open Vite on localhost to use these copies.
  Vite lists available files from the batch manifests. The app uses the icon previews and links to matching NAS trail maps.
  When a file changes, give the new copy a different path and record it in the next manifest.
  Refresh the page after a batch saves a new manifest.

Vite checks the SHA-256 checksum before it serves a runtime or research file.
For a research file, Vite also checks the byte count in the manifest.
Vite reuses the checksum check while the file's size, identity, and timestamps stay the same.

### Release assets

Vite packages the runtime files in the icon and terrain indexes.
Each URL includes the file's SHA-256 checksum. The browser loads the files from the same origin as the site.

1. Set `SKI_ASSETS_ROOT` to the verified asset directory on the NAS or in local staging. Run `npm run build`.
2. Copy missing files from `dist/data/ski-status/assets/runtime/` to the mirror's `runtime/` folder.
   Keep earlier checksum folders. Stop if an existing file has different bytes.
3. Set `SKI_ASSETS_BASE_URL` to the HTTPS folder that contains `runtime/`. Use a URL without credentials, a query, or a fragment.
   Set this variable in the Amplify app environment. [Preview validation](../../docs/release-validation.md#ski-status-build-assets)
4. Set `SKI_ASSETS_ROOT` to an empty directory. Run a clean build. Compare the packaged files with the verified checksums.
5. Run the release checks on the preview. Confirm its revision and Amplify job. [Release checks](#release-checks)

Vite reads the local files first. It reads missing files from the mirror.
The build reads up to 1 MiB per icon and 64 MiB for the terrain archive. These limits apply to both sources.
A missing file, a file that exceeds its limit, or a checksum error stops the build.

### Ikon destinations

The catalog covers the 26/27 Ikon destination list, including Europe, Asia, Oceania, and Chile. It uses separate points for the three NZSki areas, the three Grandvalira areas, and the nine St. Moritz areas. Each of the 12 Dolomiti Superski regions has one point. Search by group name, such as **Dolomiti Superski** or **SkiBig3**, to find its areas. The pass links give shared limits and product rules. [Ikon destination map](https://www.ikonpass.com/en/destinations), [Ikon access comparison](https://www.ikonpass.com/en/compare-benefits)

The five Valle d’Aosta ski areas share their Ikon allowance with the Skyway Monte Bianco cableway. Using Skyway and another participating area on the same day uses one day from that allowance. Skyway serves unmarked, unpatrolled freeride terrain. CMH Purcell and Mike Wiegele offer credits on qualifying heli-ski trips. Their operator pages give the booking terms. [Ikon access FAQ](https://www.ikonpass.com/en/faq/), [Skyway terrain](https://www.montebianco.com/en/useful-information/frequently-asked-questions), [CMH credits](https://www.cmhheli.com/planning/booking/ikon-passholders), [Mike Wiegele credits](https://www.wiegele.com/Ikon-Pass-Holders)

Ischgl / Samnaun, Galtür, Kappl, and See share seven Ikon Pass days. They share five Ikon Base days. The date filter uses each area's published winter schedule. [Ikon access at Ischgl](https://www.ikonpass.com/en/destinations/ischgl), [Ischgl / Samnaun schedule](https://www.ischgl.com/en/winter/operating-times-prices/ski-network-tickets/ikon-pass), [Galtür schedule](https://www.galtuer.com/en/bergbahnen-galtuer/winter/ski-pass-prices-silvapark), [Kappl and See schedule](https://www.see.at/en/winter/operating-times-prices/skipass-prices-see-kappl)

### Epic destinations

The catalog covers the 26/27 Epic Pass list. It includes 44 North American areas and 54 areas in Europe, Japan, and Australia. The map has a pin for each of the 36 named European partners. Brides-les-Bains uses the Olympe gondola base. Search by group name to see its ski areas. For example, **Hakuba Valley** finds ten areas in Japan. [Epic Pass list](https://www.epicpass.com/pass-results/college.aspx), [European partners](https://www.epicpass.com/regions/europe.aspx), [Hakuba Valley](https://www.epicpass.com/regions/japan/hakuba-valley.aspx)

The three Australian resorts have access in the 2027 winter season. Select **Epic** in an area's details to read the current terms. Partners can share a day limit. Ski Arlberg also requires a stay booked directly with a lodging partner. [Australia access](https://www.epicpass.com/regions/australia.aspx), [Ski Arlberg access](https://www.epicpass.com/regions/europe/austria/ski-arlberg.aspx)

### Indy destinations

The catalog covers all 302 cards from the December 9 roster. It also includes Gore Mountain Nordic Center from the issuer announcement and keeps the earlier Snowstar listing. The 304 records include 297 memberships with ski access and five discounts. Eagle Point is closed for 2026/27. The current roster omits Snowstar. [Snowstar](https://www.skisnowstar.com/) offers tubing only for 2026/27. Ski Mont Blanc in Québec is a new entry. [Indy resort roster](https://www.indyskipass.com/our-resorts) · [Indy November additions](https://www.indyskipass.com/this-is-indy/news/whiteface-gore-and-belleayre-join-allied-program-as-indy-pass-announces-15-additional-resorts-for) · [Ski Mont Blanc profile](https://www.indyskipass.com/our-resorts/mont-blanc) · [Eagle Point season closure](https://www.eaglepointresort.com/eagle-point-resort-announces-2026-27-winter-season-closure-following-cottonwood-fire/)

Gore has a pin for downhill discounts and a separate pin for included Nordic access. Manning Park also has separate downhill and Nordic pins. Use the group link for shared day limits and redemption rules. Portes du Soleil appears under France and Switzerland. Oberstdorf Kleinwalsertal and Steinplatte appear under Austria and Germany. Each group has one representative pin. [Innsbruck access](https://www.indyskipass.com/our-resorts/innsbruck-region), [Portes du Soleil access](https://www.indyskipass.com/our-resorts/portes-du-soleil), [Oberstdorf and Kleinwalsertal ski areas](https://www.ok-bergbahnen.com/en/skigebiete/), [Steinplatte ski area](https://www.steinplatte.tirol/en/steinplatte-winklmoosalm-ski-area-in-winter.html)

The Indy XC Pass gives two trail days and a 25% third-day discount at participating Nordic venues. Product rules cover 16 venues in Canada and the U.S., including Bear Basin Nordic Center. [Indy XC terms](https://www.indyskipass.com/shop/indy-xc-pass)

The catalog uses the published roster figures for vertical drop, lifts, trail count, night skiing, and terrain parks. Use the operator's figures when the operator gives a more precise value for the same area. Leave fields empty when the source gives no comparable figure. The **Skiing** and **Night skiing** columns describe the venue. Open the pass link to check which activities and sessions it covers. [Indy access rules](https://www.indyskipass.com/this-is-indy/how-it-works), [North Cascade Heli discount](https://www.indyskipass.com/our-resorts/north-cascade-heli), [Stoke Mountain profile](https://www.indyskipass.com/our-resorts/stoke-mountain)

## Local checks

The [December map review](../../docs/reviews/2026-12-18-ski-status-code-review.md#verification) records the browser scenarios and coverage results.
Repeat the [map tests](../../tests/e2e/ski-status.spec.ts) after changes to feature selection, focus, previews or camera feeds.

Install the repository dependencies. Run `npm run dev` to start Vite. Open `/projects/ski-status/map` on the local server.
If the trip media path is unavailable, start Vite directly for ski-status.

```bash
npx vite --host 127.0.0.1
```

Check the production files after a change to the catalog or the season chart.

```bash
npx vitest run scripts/__tests__/productionBuild.test.ts
```

The test checks each JavaScript file against the 1,400 kB limit after minification.
The ski page loads the catalog on entry. Resort details and the data panel load snow history on demand.
Keep snow history out of modules that the map or results list imports at startup.
The phone map mounts the results list when the user first opens it. It keeps the expanded list across view changes.
Vite lists the available place files without requesting each URL from the development server.
The production build keeps each place file as a separate JSON download with a hashed name.

Check the report sources, operator snow reports and source inventory after a collector change.

```bash
npm run test:ski-collectors
```

The [collector tests](vitest.collectors.config.ts) use local fixtures. They do not contact resort websites.
Each of the three files must reach 80% coverage for statements, branches, functions and lines.
See `coverage/ski-collectors/coverage-summary.json` for the results by file.

Run the project tests with V8 coverage. Use the same test filters and source paths for each comparison.

```bash
npm run test:coverage -- src/test/ski src/test/resortImagery.test.ts scripts/__tests__/ski \
  src/test/useMountainView.test.ts scripts/ski-mountain-data-plugin.test.ts \
  src/test/useSkiDriving.test.ts scripts/ski-driving.test.ts scripts/ski-driving-feed.test.ts \
  scripts/__tests__/syncSkiStatus.test.ts scripts/__tests__/lakeLouiseConditions.test.ts \
  scripts/__tests__/mammothConditions.test.ts scripts/__tests__/operatorSnowConditions.test.ts \
  scripts/__tests__/snotelConditions.test.ts scripts/__tests__/releaseSkiTerrain.test.ts \
  scripts/__tests__/priorityConditions.test.ts scripts/__tests__/vailConditions.test.ts \
  --coverage.include='src/features/ski-status/**' \
  --coverage.include='src/pages/SkiStatus.tsx' \
  --coverage.include='projects/ski-status/scripts/*.ts' \
  --coverage.include='scripts/ski-*.ts' \
  --coverage.include='shared/ski*.ts'
```

Run the repository suite for the shared search, report collectors, and release checks.
The suite includes Python tests for the terrain importer and candidate review.
The Python tests run without GDAL or Tippecanoe.

```bash
npm test
```

Run the browser tests for filters, resort reports, and map behavior.
The tests check downloads, terrain byte ranges and report age.
They check preview selection, the 2D pitch limit and the 3D surface during a continuous zoom.
They restore partial tilts from links and browser history.
They delay a snow tile and the detailed report. They also check recovery after network failures.
A test ridge hides an upper lift station in 3D. The station must appear again in 2D.
They compare every marker with the catalog and repeat a search around the June Mountain entrance after a reload.
At phone width, they check that the snow chart scrolls behind the resort heading.
The mobile driving test delays the basemap while the user selects a parking approach.
It checks the route, map focus and keyboard controls when the map becomes ready.

```bash
npm run test:e2e -- tests/e2e/ski-status.spec.ts --project=chromium
```

CI runs the Chromium smoke tests on one worker.
This keeps flight globes, maps, and terrain from competing for the software renderer.
The terrain and imagery tests have a separate time limit.
Add the `@ski-terrain` tag to new tests that render these scenes.
To use the same settings locally, run the command below.
Omit `--grep @ski-terrain` to run the full Chromium suite.

```bash
PLAYWRIGHT_SPLIT_TERRAIN=1 npm run test:e2e -- --workers=1 --grep @ski-terrain
```

Run the WebKit smoke tests. These tests cover map controls, sharing, downloads, and report failures.

```bash
PLAYWRIGHT_WEBKIT=1 npm run test:e2e -- tests/e2e/ski-status.spec.ts --project=webkit --grep @ski-webkit
```

### Terrain fixture

The browser tests use the terrain fixture when the local archive is missing.
Set `SKI_ASSETS_ROOT` to the local assets directory to test with real icons.
The tests use a sample image for each missing pass or resort icon in the catalog.
An unknown URL or an incorrect checksum still fails the request.
The full archive check verifies the checksum and opens the Heavenly tooltips.
With the full archive, the Sunlight test checks that only polygons receive a fill.
The Whaleback test checks the zoom instruction for short routes.
The fixture contains only Heavenly and Lake Louise geometry from OpenSkiData. It keeps the source credits and ODbL license. [OpenSkiData license](https://www.openskidata.org/#license)
The [browser tests](../../tests/e2e/ski-status.spec.ts) select Sky Express and Maggie's with a mouse and with touch input.
They compare the feature IDs at zooms 13 and 14. They check that the highlight includes each loaded section of Maggie's and excludes a second run with the same name and grade.

To refresh the fixture, run these commands from the repository root.
Tippecanoe's `tile-join` records its arguments in the file. Use relative file names to keep local paths out of the metadata.

```bash
(
set -e
asset_root="${SKI_ASSETS_ROOT:-/mnt/n/projects/ski-status/assets}"
index='./projects/ski-status/data/resort-terrain.json'
checksum=$(node -p 'require(process.argv[1]).archiveSha256' "$index")
filter=$(node -p 'const { groupsByArea } = require(process.argv[1]); JSON.stringify({ "*": ["in", "group", ...groupsByArea.heavenly, ...groupsByArea["lake-louise"]] })' "$index")
work=$(mktemp -d)
trap 'rm -f "$work/resort-terrain.pmtiles" "$work/terrain.pmtiles" && rmdir "$work"' EXIT
cp "$asset_root/runtime/terrain/$checksum/resort-terrain.pmtiles" "$work/"
(cd "$work" && tile-join --no-tile-size-limit --feature-filter="$filter" \
  --output=terrain.pmtiles resort-terrain.pmtiles)
cp "$work/terrain.pmtiles" tests/fixtures/ski-status/terrain.pmtiles
)
```

### Mobile map startup

The map shows the globe through zoom 7.5. It changes smoothly to Mercator by zoom 8.5.
Resort links open at zoom 9. At this scale, MapLibre can skip the globe depth pass on the first frame.
The mountain view and tilted previews keep their fixed Mercator projection.

Run each timing check separately. Each page has a 390 × 844 viewport and a cold browser cache.
The test measures time from navigation until the basemap and ski area source are ready.
Each page has a five-second budget. A local background fixture excludes live provider latency.
The Playwright server skips React Fast Refresh and omits inline source maps for scripts and styles.
Use the normal development server to debug with source maps. The production build keeps its hidden maps.

#### Chromium resort view

Each repetition opens two pages in one Chromium browser. The pages share the graphics process.
The test applies a 4× CPU slowdown.

```bash
SKI_MAP_PERFORMANCE=1 npm run test:e2e -- tests/e2e/ski-map-performance.spec.ts --project=chromium --workers=1 --repeat-each=6 --trace=off
```

On December 26, 2026, a local comparison used Chromium 161 on an Apple M4 Pro.
It opened The Summit at Snoqualmie six times in pairs with the same Vite server and local terrain archive.

| Time from navigation | Default globe transition | Earlier transition |
| --- | ---: | ---: |
| Median | 5,058 ms | 2,824 ms |
| Slowest | 5,954 ms | 3,239 ms |
| Pages over five seconds | 6 of 12 | 0 of 12 |

A second check alternated the projections for eight pages each.
The median time to the first frame with a queryable selected resort marker fell from 2,731 ms to 2,040 ms.

#### Diagnose a slow Chromium resort link

Compare the first two pages with the next two on the same Vite server. Each page has a cold
browser cache. Vite can reuse the modules it transformed for the first two pages.
Check `canvasAttachedMs` first. Subtract it from `readyMs` to measure the remaining wait.
If that wait is long, record a Chromium trace and check for `GLES2::ReadPixels` on the main thread.

Two pages took 5,282 and 5,373 ms on December 26, 2026. Both attached the canvas at about
2,810 ms. That run had no graphics trace. In a separate reproduction, Chromium waited
up to 730 ms for one WebGL readback. This operation copies pixels from the graphics buffer.
React could leave **Loading map…** on screen for several frames after the resort data loaded.

The map now updates the notice on the first rendered frame with a loaded resort source.
It still waits for the basemap before it reports `ready`. The browser test checks the notice
when it can first query the selected resort marker. Vite also omits the redundant source map
for the generated visitor directory. This reduced the development response from 6.53 to 1.27 MB.

The comparison below used Chromium 161 on an M4 Pro with a 4× CPU slowdown and six
background CPU workers. The macOS log showed Game Mode was on during the comparison.
Each run opened two pages with a fresh Vite cache and local terrain. We ran each version
four times and alternated which version went first. The baseline was `3e910da3`. Host load varied.

| Measure | Before | After |
| --- | ---: | ---: |
| Median wait from canvas attachment to ready | 2,621 ms | 1,026 ms |
| Median wait from navigation to ready | 6,450 ms | 3,468 ms |
| Pages over five seconds | 8 of 8 | 0 of 8 |

In a separate run of the six-repeat check above, all 12 pages met the limit. The slowest took 3,282 ms.
These timings measure the page state. The graphics process can still delay presentation or input.

#### WebKit globe view

Each repetition opens ten pages at the same time in one WebKit browser.
The test records the ready state inside each page. It also runs the normal five-second
Playwright check and opens **Layers**. This detects delays in polling and user input after the first frame.

```bash
PLAYWRIGHT_WEBKIT=1 SKI_MAP_PERFORMANCE=1 npm run test:e2e -- tests/e2e/ski-map-performance.spec.ts --project=webkit --workers=1 --repeat-each=3 --trace=off
```

On December 26, 2026, a local comparison used WebKit 27.2 on an Apple M4 Pro.
Each run used the same local icons and terrain archive. The initial phone view requested
3 resort logos instead of 598. The globe no longer loads the visitor directory for a closed parking card.
Directions and the official parking link remain available if that directory fails to load.

| Measure across three groups of ten pages | Before | After |
| --- | ---: | ---: |
| Median time to ready | 4,710 ms | 3,033 ms |
| Slowest time to ready | 5,552 ms | 3,346 ms |
| Pages ready after five seconds | 9 of 30 | 0 of 30 |
| Playwright readiness timeouts | 22 of 30 | 0 of 30 |
| Median time from navigation to confirmation that Layers opened | 8,448 ms | 3,549 ms |

A second run of the updated map had no timeouts in 30 pages. Its median time to ready
was 2,024 ms. Local CPU load affects these results.

To measure the app change separately, a local check alternated two Vite builds in test mode.
Each build used three groups of ten cold WebKit pages and the same background fixture.
Both builds met the five-second limit. Median time to ready changed from 1.28 s to 1.32 s.
The main improvement was the first interaction. Median time from navigation until the
**Layers** panel appeared in the page fell from 2.78 s to 1.68 s.
In a separate single-page check, WebKit recorded 639 resources before the change and 43 after it.
Decoded resource size fell from 10.22 MB to 6.09 MB, measured 2.3 s after map readiness.

#### Bundled mobile globe

The logo requests ran after the map was ready. Removing most of them helped the first interaction.
The browser still waited for the ski page and its catalog before it requested MapLibre.
Map navigation now starts both downloads together. React could also keep a loading screen
visible after a download finished. The ski page and renderer now display as soon as each is ready.
The page must mount before navigation can move keyboard focus. Link prefetch and direct visits
to Compare still skip the renderer.
The build validates and joins the static catalog once. The app still validates live reports.
The catalog chunk grew from 1.24 MB to 1.28 MB before compression. With gzip at level 6,
it decreased from 276 kB to 272 kB.

Run this check by itself. It builds the app in Vite’s `trip-test` mode and serves it on a temporary local port.
The build uses the real ski catalog and the tracked posts from CI. You can skip blog sync.
Each repetition opens two cold pages of the same build per browser. The test enables touch,
sets the device pixel ratio to 2, and checks that **Layers** opens. Only Chromium uses a 4× CPU slowdown.
Use the [same icon files](#terrain-fixture) for each build you compare.

```bash
npm run test:ski-map-performance -- --repeat-each=4
```

On December 26, 2026, a separate comparison used Chromium 161 and WebKit 27.2 on an Apple M4 Pro.
Each of eight pairs opened one page of commit `2c3d2b6a` and one updated page at the same time.
The launch order alternated. The table shows median times from navigation with local assets.

| Milestone | Chromium before | Chromium after | WebKit before | WebKit after |
| --- | ---: | ---: | ---: | ---: |
| MapLibre request | 471 ms | 103 ms | 191 ms | 51 ms |
| Canvas attached | 856 ms | 536 ms | 371 ms | 225 ms |
| Map ready | 2,574 ms | 1,486 ms | 553 ms | 374 ms |
| First queryable resort marker (six separate pairs) | 1,765 ms | 899 ms | 537 ms | 388 ms |

The updated map was ready first in all eight pairs in each browser.
All pages met the five-second budget. The marker check queried the rendered layer after each
frame for a point visible at the current zoom. It does not measure pixels on a phone screen.

Ten simultaneous WebKit pages can still exceed the budget. Six groups opened five pages of
each build together to share the same host load. The updated median was lower in all six groups.
Across those groups, the median fell from 2.56 s to 1.78 s. Five of 30 pages per build exceeded
five seconds, all in the busiest group.

A separate check alternated three groups of ten pages per build. Host load varied sharply.
Group medians for the updated build ranged from 2.33 s to 14.65 s. The overall median fell from
15.18 s to 12.75 s. Both builds exceeded five seconds on 20 of 30 pages. These stress tests
measure competition for one computer's resources. Use the paired runs for a direct comparison.

The optional ten-page WebKit test on the Vite development server also missed its budget under
load. All 30 updated pages took more than five seconds (median 15.08 s). A separate check ran
five pages of each revision together for three rounds. The median fell from 16.11 s to 12.91 s.
Each revision missed the budget on all 15 pages. The two-page bundled command above passed
four repetitions per browser. The slowest of its 16 pages took 3.37 s.

#### Ten-page WebKit follow-up

Run the development check above or use this command for ten cold mobile pages of the bundle.
The default bundled check still uses two pages. Both checks keep the five-second limit,
wait for the resort source, and open **Layers**. The report includes the time the canvas
entered the page. Use it to separate page startup from the wait for the map data.

```bash
SKI_MAP_WEBKIT_STRESS=1 npm run test:ski-map-performance -- --project=webkit --repeat-each=4
```

At widths below 64 rem, a map that starts below zoom 7 requests one MapLibre worker.
WebKit previously started three on the test Mac. The map keeps its initial workers when you zoom in.
Wider screens and initial zoom levels of 7 or more use the configured worker count.
The app restores that setting after map construction, even if construction fails.

The app creates column controls only in Compare. Your column settings persist when you return to Compare.
Vite also serves the validated catalog in development. Each page skips five raw data imports and their validation.

On December 26, 2026, a local comparison used WebKit 27.2 on an Apple M4 Pro.
Groups of ten pages alternated between commit `6781f596` and the update. The launch order
reversed after each pair. Both versions used the same local assets and background style.
The table shows medians from navigation and the slowest page, in milliseconds.
Each CPU worker ran a separate calculation during the check.

| Load | Pages per version | Ready before | Ready after | Slowest before | Slowest after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development, 6 CPU workers | 40 | 3,025 | 2,695 | 3,661 | 3,224 |
| Bundle, 6 CPU workers | 40 | 1,684 | 1,544 | 1,988 | 2,012 |
| Development, 6 CPU workers and Vitest | 40 | 3,184 | 2,922 | 3,939 | 3,472 |
| Development, 9 CPU workers and Vitest | 20 | 3,242 | 3,069 | 3,692 | 3,362 |

In the bundle, the median wait from canvas attachment to readiness fell from 686 to 483 ms.
The median time until **Layers** opened fell from 2,089 to 1,964 ms.
Both versions passed every group in the table. In two earlier development runs with six
CPU workers, all 20 pages of the original version took 14–18 seconds. The same version
then passed 20 of 20 pages before the fix. Host load varied. These results show a shorter
typical wait but do not establish the cause of the worst stalls.

For the final check, Vite started with an empty cache. All 30 updated pages met the limit
with six CPU workers. Median readiness was 2,646 ms. The slowest page took 3,285 ms.

#### Diagnose long WebKit stalls

Run the checks one at a time. Set `SKI_MAP_RUNNER_LOAD=1` to simulate a busy test runner.
The runner does a fixed amount of CPU work on each event loop turn during navigation and input.
Leave the variable unset for the standard check. Each command starts ten independent pages per repetition.

```bash
SKI_MAP_RUNNER_LOAD=1 PLAYWRIGHT_WEBKIT=1 SKI_MAP_PERFORMANCE=1 npm run test:e2e -- tests/e2e/ski-map-performance.spec.ts --project=webkit --workers=1 --trace=off --repeat-each=2
SKI_MAP_RUNNER_LOAD=1 SKI_MAP_WEBKIT_STRESS=1 npm run test:ski-map-performance -- --project=webkit --repeat-each=2
```

WebKit paused every request when the test installed a Playwright route. Even requests that
did not match the route waited for the driver. In development, ten pages made more than
2,000 requests. The MapLibre worker also waited for the driver to acknowledge its startup.
The local test server supplies the style, an empty archive index and any missing icons.
Only benchmark pages send the `x-ski-map-benchmark: 1` header. The server restricts these
pages to local resources. Other tests can still simulate network and style failures.
A separate process handles the WebKit protocol. The app and the five-second limit stay the same.

On December 26, 2026, the comparison used WebKit 27.2 on an M4 Pro. Each version ran twice
with six additional CPU workers and the runner load above. The order reversed for the second
pair. Both versions used the same app files. Times are medians from navigation.

| Check | Ready before | Ready after | Pages over 5 s before | Pages over 5 s after | Layers before | Layers after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development | 17,915 ms | 2,687 ms | 20 of 20 | 0 of 20 | 23,370 ms | 4,379 ms |
| Bundle | 5,152 ms | 1,625 ms | 15 of 20 | 0 of 20 | 10,338 ms | 3,075 ms |

With six CPU workers and no extra work in the runner, all 30 development pages per
version passed. Median readiness changed from 2,680 ms to 2,387 ms.
A separate trace measured the time from the worker script download to the first worker message.
With a busy runner, the median fell from 7,797 ms to 161 ms after the driver moved to a separate process.

Check the host as well. The earlier 14–18 second stalls coincided with macOS Game Mode.
It [gives a game priority for CPU and GPU resources](https://support.apple.com/en-la/105118).
A separate ten-page check bypassed request interception and used no added CPU load.
Median readiness in development was 17.06 s while Game Mode was active and 2.73 s after
it ended. The same bundle took 11.15 s and 1.60 s. These are observations on one host.
In a separate run with runner load and six CPU workers, the runner recorded a 1.72 s delay
during a system load spike. All ten pages missed the limit in that group. The next 20 passed.
All 30 passed on a repeat of that run. The slowest page took 2,827 ms.

With a fresh Vite cache, the final three groups also passed. The slowest of 30 pages took
3,175 ms. The runner load alone reproduced the problem without the six CPU workers.
In one group per version, median readiness changed from 11,894 ms to 2,380 ms.

#### Check WebKit under heavy load

The phone globe can open before the skier needs the pass rules, season calendar or resort links.
The app validates those inputs on first use and keeps the results. A link with active filters
still applies them on entry. The map skips the saved sort until Results or a comparison needs it.
It draws the operating status icons only when the map uses them.

On the Playwright server, the median size of decoded resources fell from 10.14 MB to 7.32 MB per page.
This includes the page scripts and the MapLibre worker.

On December 26, 2026, a comparison used WebKit 27.2 on an M4 Pro and commit `3e910da3` as the baseline.
Both versions excluded the separate change to the loading notice in `50d068e7`.
The table shows median times from navigation in milliseconds. The limit stayed at 5,000 ms.

| Test | Pages per version | Canvas before | Canvas after | Ready before | Ready after | Late before | Late after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Game Mode, development | 10 | 9,660 | 8,793 | 16,453 | 13,764 | 10 | 10 |
| Game Mode, bundle | 10 | 4,148 | 4,512 | 9,297 | 9,216 | 10 | 10 |
| 16 CPU workers, development | 20 | 2,942 | 2,670 | 3,838 | 3,420 | 0 | 0 |
| 16 CPU workers, bundle | 20 | 1,417 | 1,594 | 2,099 | 2,264 | 0 | 0 |

In two initial development runs during Game Mode, all 20 baseline pages failed before the canvas appeared.
The longest delay in the runner was 40 ms. A separate trace measured when the maps became ready.
It opened five cold pages of each version together and reversed the order for the second group.
The trace did not open **Layers**. The Game Mode rows show those trace results. Other workloads varied.

The CPU check used the normal ten-page test, including **Layers**, with `SKI_MAP_RUNNER_LOAD=1`.
Sixteen additional CPU workers started at navigation. Each run stopped them at exit or after 12.5 seconds.
The order was baseline, update, update, baseline. Game Mode changed during this check.

The repeat below reversed the order. Game Mode was active throughout. Each column shows the median
time to readiness for ten cold pages in milliseconds. The last two columns count all pages over budget
or without a readiness measurement.

| 16 CPU workers | Update 1 | Baseline 1 | Baseline 2 | Update 2 | Baseline misses | Update misses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bundle | 10,440 | 9,562 | 9,300 | 2,426 | 20 of 20 | 10 of 20 |
| Development | 25,240 | 13,418 | 14,443 | 3,358 | 20 of 20 | 10 of 20 |

In the first updated development group, one page had no readiness measurement. The median uses the other nine.
The median time to `DOMContentLoaded` alone was 14,198 ms across all ten. The longest runner delay was 216 ms.
The same build passed all ten pages in the last group. Host load can dominate these results.
Development startup improved in the paired trace. The bundle showed no consistent gain.

The final check included the loading notice change in `50d068e7`. Game Mode was active at both navigation starts.
With the same 16 CPU workers and runner load, all ten development pages and all ten bundled pages passed.
Median readiness was 2,218 ms in development and 2,284 ms in the bundle. The slowest pages took 2,565 ms and 2,291 ms.
This check had no simultaneous baseline. It does not establish a speedup or rule out further stalls.

#### Locate a long wait before the first frame

On December 26, 2026, the ten-page WebKit test reproduced a long delay at commit `3eb8e2ce`.
Game Mode was active. The runner was busy and 16 CPU workers started at navigation.
Vite received the first document request 129 ms after the runner started and finished it in 5 ms.
It finished a module request at 3,086 ms and received no more requests until 11,937 ms.
Median `DOMContentLoaded` was 12,087 ms. All ten maps missed the limit. The next run of the
same build had a median of 534 ms to `DOMContentLoaded` and all ten passed.

Also check for a delay **before** navigation. In a separate baseline run, the median wait
from the runner start to the browser time origin was 13,016 ms. The ten start times were
only 4 ms apart. The longest runner delay was 135 ms. The app cannot run during that wait.
The timing data alone cannot identify which process the operating system held up.

The app now uses a small list of article routes for short links, prefetch and analytics.
The home page shows the introduction and selected projects immediately. It loads the
recent articles, trip summaries and thumbnails separately. An earlier trial deferred
the whole home page. That delayed the heading by about 300 ms and added three script
requests to the bundled map. The final version avoids both costs.

For the Playwright server only, Vite also minifies the dependencies in its browser cache.
It still serves the app in development mode. The production build does not use this setting.

The table compares WebKit 27.2 on an M4 Pro during Game Mode. Each test opened five cold
pages of each version together, then reversed the order. Four groups gave 20 pages per version.
Sixteen CPU workers ran from the start of each group until exit or 12.5 seconds.
The trace did not open **Layers**. Times are medians in milliseconds from navigation.
The resource totals are median decoded bytes before `DOMContentLoaded`. They exclude the HTML.

| Test | Bytes before | Bytes after | DOMContentLoaded before | DOMContentLoaded after | Pages over 5 s before / after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development, app change only | 1,763,742 | 1,735,166 | 3,210 | 3,208 | 5 / 5 |
| Development, app and dependency changes | 1,763,742 | 981,018 | 2,215 | 2,161 | 5 / 5 |
| Bundle | 496,594 | 488,167 | 351 | 467 | 0 / 0 |

The last column counts late `DOMContentLoaded` events. Compare versions within a row.
Host load changed between tests. In the last development group, WebKit waited
12,025–12,550 ms from navigation to the document request. The baseline server finished
each HTML response in 1–2 ms. Median `DOMContentLoaded` was 13,859 ms before and 13,905 ms
after. From the end of the HTML response to that event, the median fell from 1,557 to
1,361 ms. Smaller downloads cannot prevent a wait before the request.

The development trace with both changes stopped after `DOMContentLoaded`. The other two
traces continued to map readiness. In development, 15 of 20 pages per version missed
the five-second limit. Median readiness was 17,590 ms before and 17,862 ms after.
In the bundle, 10 of 20 pages per version missed the limit. The medians were 5,064 and
5,541 ms. These results show fewer bytes at startup and no consistent gain in readiness.

The standard test ran each version separately with ten pages, the runner load,
the same 16 CPU workers and the **Layers** check. The development run tested the
update first. The bundle run tested the baseline first. Each cell shows a median in ms.

| Build | Wait before navigation | DOMContentLoaded | Ready |
| --- | ---: | ---: | ---: |
| Development before | 12,804 | 3,144 | No marks |
| Development after | 13,196 | 1,798 | 13,458 |
| Bundle before | 12,900 | 516 | 6,786 |
| Bundle after | 12,809 | 396 | 6,422 |

All 40 pages missed the limit or had no readiness mark. The separate tests showed
shorter document times on the update. The paired tests did not show the same gain.
Keep the host load and the time before navigation in view when you compare runs.

After macOS reported that Game Mode was off, a paired development trace repeated
the same 16-worker load with the final settings. All 40 pages met the limit.
Across 20 pages per version, median `DOMContentLoaded` fell from 552 to 489 ms and
median readiness fell from 2,514 to 2,413 ms. Other host activity also changed.
The comparison cannot isolate the effect of Game Mode.

Without the extra CPU workers, the updated version passed the standard Chromium and
WebKit checks in both builds. Two more ten-page WebKit groups passed in the bundle.
Median readiness in those groups was 1,538 ms. The slowest page took 1,727 ms.

#### Read the startup report

Read the `ski-map-startup` JSON attachment or the terminal output after each run.
The test records available timings during cleanup, including after a failed interaction or timeout.
Each timing array follows the same page order. The first entry is page 1.
A missing measurement appears as `null`. Do not count it as zero.

| Field | What to check |
| --- | --- |
| `status`, `failures` | Check the run status first. After all page checks finish, each failure lists the page number and error. |
| `startedAt` | Match the start time to the system log in UTC. |
| `navigationDelayMs` | Compare the runner start with each browser's time origin. This includes dispatch and scheduling delays. Use this field only if both clocks agree. |
| `navigationSpreadMs` | Check the time between the first and last navigation starts. |
| `maxRunnerDelayMs` | Check for a delay in the test runner. |
| `requestStartMs`, `responseStartMs`, `responseEndMs` | Check when the browser sent the document request and received the first and last bytes. Compare these times with the server log. |
| `domInteractiveMs`, `domContentLoadedMs` | Check when the parser finished and when the browser finished the event handlers. A long gap can include module downloads and script execution. |
| `canvasAttachedMs`, `readyMs` | Check when the canvas appeared and the map became ready. Each map must be ready within 5,000 ms of navigation. |
| `layersVisibleMs` | For a globe, check when the browser first measured the **Layers** dialog on the page. |

The page timings from `requestStartMs` through `layersVisibleMs` use the start of that page's navigation.
Do not add them together. A small `navigationSpreadMs` can hide a long wait if all pages start late.

The earlier **Layers** results above include the time for the test runner to confirm visibility.
Keep those results separate from measurements in the browser.
Run comparisons on a dedicated host or outside Game Mode. Keep failed runs in the results.

On a Mac, use this command to list recent Game Mode changes without app names.
An empty result does not establish the current state.

```bash
/usr/bin/log show --style compact --timezone UTC --last 20m --info \
  --predicate 'process == "gamepolicyd" AND eventMessage BEGINSWITH[c] "Game mode"' |
  awk '{t=tolower($0); if (match(t,/game mode (enabled|disabled|status is now on|status is now off)/)) print substr(t,1,19), substr(t,RSTART,RLENGTH)}'
```

### Lighthouse

The November 20, 2026 checks used Lighthouse 13.6.0. The previews used `vite build --mode test` and the live CARTO basemap. The checks used the default mobile settings and the desktop preset.
Open the globe at `/projects/ski-status/map`. Open all resorts in Compare at `/projects/ski-status/map?view=table`.

| View | Performance before | Performance after | Total blocking time before | Total blocking time after |
| --- | ---: | ---: | ---: | ---: |
| Compare on mobile | 66 | 73 | 8,457 ms | 1,731 ms |
| Globe on mobile | 66 | 67 | 9,132 ms | 7,891 ms |
| Globe on desktop | 65 | 67 | 2,853 ms | 1,823 ms |

Compare rendered 2,009 elements on the first page, down from 50,356. Opening Compare directly skips the MapLibre download. The globe sets its projection and initial camera before drawing. It limits the canvas pixel ratio to 1.5. The Chromium test used Moto G4 emulation. The time to use the basemap and markers fell from 3.83 seconds to 2.52 seconds.

Accessibility and SEO scored 100 in all six audits. Best Practices scored 96 in each run while the hosted conditions manifest returned HTTP 403. Lighthouse’s largest paint on the globe page measures visible text in the interface. [Lighthouse performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring/)

## First release

Include active public conventional downhill areas in North America with at least 100 published skiable acres. Include official pass destinations. Add specialty venues when an operator or managing organization documents the activity. Record the access type for each pass. Keep eligible areas in the catalog during the off-season. [Ikon destination map](https://www.ikonpass.com/en/destinations), [Epic Pass list](https://www.epicpass.com/pass-results/college.aspx), [Indy resort roster](https://www.indyskipass.com/our-resorts)

Whaleback has 86 skiable acres and qualifies through Indy lift access. Use skiable acreage for the threshold. Resort property acreage can include lodging and terrain outside the ski area. [Indy Whaleback profile](https://www.indyskipass.com/our-resorts/whaleback-mountain), [Monterreal property description](https://www.monterreal.com/)

### Map and table

Pass product and ski date filters use the area's local date. Current operating status requires a fresh report for that local ski day. Gray markers represent stale, unverified, or missing reports. The resort panel identifies those states in words.

Keep measured snow and forecast snow in separate columns. Compare each field in common units. Put unknown values last in both sort directions.
Group columns by mountain statistics, conditions, and season dates. Save column settings on the device.
CSV uses the current comparison filters, sort order, units, and column choices. The file includes report times, source links, and license credits.
With a trip date, forecast columns use the local date, hours covered and daily high temperature.
Without a trip date, they use the rolling forecast period and its starting temperature.
The export checks permission for the forecast site that supplied the values.
Export includes area identity, OpenSkiData values, and fields with verified export permission.
A field can appear for some areas and be blank for others.
When a seasonal notice replaces the skiing type or night skiing value, the CSV leaves that field blank. [Release tasks](TODO.md)

### Comparable mountain statistics

| Field | Definition |
| --- | --- |
| Area identity | Store the official name, website, ID, region, and country. Keep former names for search. Put the point near a base, trailhead, or visitor entrance. |
| Skiable acres | Use the operator's published skiable area. Record which mountains or terrain the figure covers. |
| Guided terrain | Use the published area of the terrain that the heli-ski or cat-ski operator serves. Record it in **Guided terrain**. |
| Lifts | Use the operator's total for the same area. Include surface lifts. |
| Elevation and vertical | Store lift terminal elevations in their own fields. Use the operator's published skiable vertical. If you calculate vertical, use elevations from the same skiable descent. Give the calculation in the source note. |
| Trails | Store the total and the number for each published grade. |
| Difficulty | Set `grades.of` to `trails` for trail count, `length` for trail length or `terrain` for terrain area. Keep the published percentages. Do not assign a missing share to a grade. |
| Trail length | Record downhill and Nordic trail lengths in separate fields. Use `nordicKmQualifier` for a published minimum. The app shows that minimum with `+`. |
| Night skiing | Store yes, no, or unknown. Show night skiable acres when the operator publishes them. Keep a published lower bound, such as `200+` acres. Track scheduled night operations in the conditions report. |
| Season window | Use the operator's published season window. Use **Year-round** for areas with lift access in all seasons. |

Store area in acres. Store elevation in feet. Store trail length in kilometers. Give the original unit in the source note for converted values. The table uses the selected display units. [Big SNOW specifications](https://www.bigsnowamericandream.com/press-room/), [Palisades Tahoe mountain statistics and season windows](https://www.palisadestahoe.com/footer/mountain-statistics)

Check the base, summit, and vertical together. If a source defines vertical for a particular descent, give that scope in the source note.
The catalog rejects equal base and summit elevations for areas with a positive vertical drop. [Catalog validation](../../src/features/ski-status/catalog.ts)

Pomerelle's operator gives an 8,762 ft summit and a 1,002 ft vertical drop. The catalog calculates a 7,760 ft base from those values.
Pizol publishes a 1,718 m vertical between Pizolhütte and Wangs. The connecting lift reaches 2,250 m. [Pomerelle mountain data](https://www.pomerelle.com/the-mountain), [Pizol mountain data](https://pizol.com/en/company/company/)

Hohsaas uses the published 1,640 m descent from 3,200 m at Hohsaas to 1,560 m at Saas-Grund. Ober Mountain uses the operator's 500 ft ski-area figure and the 2,682 ft base and 3,208 ft ski slope elevations on its map. [Hohsaas descent](https://www.myswitzerland.com/en-gb/experiences/hohsaas-ski-run/), [Ober slope report](https://www.obergatlinburg.com/slope-report), [Ober mountain map](https://www.obermountain.com/wp-content/uploads/2024/01/23Winter_brochure_web.pdf)

Amihari Onsen's lift-served descent drops about 558 m (1,831 ft) from the upper Lift 3 terminal to the Karamatsu finish.
The calculation uses the operator map and terminal elevations from Japan's 1 m lidar survey. [Descent and source notes](data/areas.json#L710)

## Inventory and data quality

### Recurring data batches

Open a Codex session at the repository root. Use the prompt below to verify one batch. Check the batch log for completed work and follow-up checks. [Data quality skill](.agents/skills/ski-status-data-quality/SKILL.md), [Batch log](research/data-quality-log.md)

Start with the largest downhill ski areas by published skiable acreage. Finish the checks for each area before you move to a smaller area. Include winter highway approaches and mountain passes in each resort review. [Batch order](.agents/skills/ski-status-data-quality/SKILL.md#choose-a-batch), [Road approaches](.agents/skills/ski-status-data-quality/SKILL.md#road-approaches)

Use a separate access file for each local ski season. Vite checks the files and uses the latest record for each area.
The site includes the fields that **Visitor information** displays. Research notes stay in the repository.
The panel shows map editions when the source gives them. Camera links open the published image, player, or operator page. [2026/27 resort access](research/resort-access-2026-27.json), [2026 resort access](research/resort-access-2026.json)

On December 18, 2026, seasonal records covered 396 resorts with lodge information and 195 with checked winter access points.
They covered 379 resorts with parking information, 412 with trail maps, 238 with adult day prices and 291 with webcams.
Of these 412 resorts, 402 have map links in the 2026/27 file and 10 in the 2026 file.

The [marker review](../../docs/reviews/2026-12-17-ski-status-marker-review.md) covered all 598 resorts.
Of the 590 building records, 396 identify lodges or trail centers and 194 identify public skier services.
The map labels 120 of these locations as approximate after the [Sundance roof check](research/visitor-facilities/precision-review/README.md) and [Björkliden ticket office check](research/visitor-facilities/access-review/README.md).
[Eight resorts](research/data-quality-log.md#open-locations) still use a winter entrance, lift station or terrain center.

```text
Follow projects/ski-status/.agents/skills/ski-status-data-quality/SKILL.md.
Complete one batch of up to 10 resorts in acreage order.
Apply verified changes. Run the checks and save the checkpoint.
Finish with the NAS asset archive and run summary.
```

Use a Goal for an initial sweep that continues across batches. [Codex Goals](https://developers.openai.com/cookbook/examples/codex/using_goals_in_codex)

```text
/goal Follow projects/ski-status/.agents/skills/ski-status-data-quality/SKILL.md.
Review the next 30 resorts in acreage order. Use batches of up to 10.
Validate each batch and save its checkpoint before you start the next batch.
Stop if no more cases are due. Save the NAS archive and report the results.
```

For regular maintenance, review a manual run before you schedule the one-batch prompt. Use a dedicated checkout with the skill, the data files, and the research log. Run one batch at a time. Keep the machine and desktop app running for local project access. [Scheduled tasks](https://learn.chatgpt.com/docs/automations?surface=app)

### OpenSkiData audit

The November 19 download contained 12,440 world records. The audit selected named rows with `has_downhill=yes` and `status=operating`. The matching metadata reports a November 16 UTC build. Website counts indicate a populated source field. Lift counts indicate at least one mapped lift. [Ski-area CSV](https://tiles.openskimap.org/csv/ski_areas.csv), [Build metadata](https://tiles.openskimap.org/metadata.json)

| Geography | Candidate rows | Website present | Mapped lifts | Mapped elevation range |
| --- | ---: | ---: | ---: | ---: |
| United States | 571 | 529 | 511 | 526 |
| Canada | 273 | 239 | 235 | 257 |
| Mexico | 1 | 1 | 1 | 1 |
| Greenland | 3 | 2 | 3 | 3 |
| **Total** | **848** | **771** | **750** | **787** |

The audit counts candidates before the acreage and pass checks. A named row can describe one base area. Verify the acreage and elevations with the operator. The CSV shows 3–4 m of elevation for indoor Big SNOW. The operator reports 160 ft of vertical and four skiable acres. [OpenSkiData schema](https://www.openskidata.org/#schema), [Big SNOW specifications](https://www.bigsnowamericandream.com/press-room/)

The CSV has SHA-256 `9c5a372b8d02aedd281fd387c581c16f48915d89abacec7eba0faa53726a9df5`.

The November 20 review recorded an initial decision for each candidate. As of November 21, 459 of 848 candidates remain unresolved, including 25 in Ontario. Filter the review log by region and decision. Review Mexico and Greenland in their own groups. [Candidate review log](research/north-america-2026-11-16.csv), [Regional counts](research/north-america-2026-11-16-summary.csv)

Use the same CSV for the mapped terrain values and the existing points. Match one operating row by its upstream source URL and coordinates. Check that the row covers the ski area. Leave the field empty when one row combines multiple areas that the catalog lists on their own. Use the downhill and Nordic lengths that apply to the venue. Keep the terrain source URL in `mappedTerrain`. [OpenSkiData statistics and source IDs](https://www.openskidata.org/#whats-in-the-data)

### Build the catalog

1. Import names, points, source IDs, and candidate websites from a versioned OpenSkiData file. Use regional directories to find missing areas. Check directory terms before you collect source data. [OpenSkiData downloads](https://www.openskidata.org/#downloads), [NSAA inventory by state](https://nsaa.org/NSAA/About/Media/Industry_Stats/NSAA/About/Media/Industry_Stats.aspx), [Canadian Ski Council directory](https://www.skicanada.org/ski-area-list/), [Québec ski area directory](https://maneige.ski/en/stations-et-conditions/)
2. Match by source ID or a verified name and location. Assign a stable local ID for links, reports, and visits. OpenSkiData feature IDs can change between builds. [OpenSkiData feature IDs](https://www.openskidata.org/#whats-in-the-data)
3. Review uncertain matches. Group bases when the operator publishes combined statistics. Palisades Tahoe publishes combined resort statistics. Keep independently operated areas separate if they share a pass allowance. [Palisades Tahoe statistics](https://www.palisadestahoe.com/footer/mountain-statistics), [Ikon access comparison](https://www.ikonpass.com/en/compare-benefits)
4. Verify eligibility with operator acreage, an official pass listing, or a source for the specialty venue. Record the upstream reference, decision, reason, source, and date. Give each unresolved case a next check. Check for duplicate, closed, and private areas before release. [Indy Pass website terms](https://www.indyskipass.com/website-terms-of-use)
5. Add operator statistics for each eligible area. Record the source, date, and scope of each figure. Use map data to check large differences. Verify the figure with the operator before changing the record. [OpenSkiData data definitions](https://www.openskidata.org/#whats-in-the-data)
6. Reconcile the decision counts with all candidates in each region. Compare field counts before and after each update. Check official conditions links for a current report or off-season status.

## Pass access by product and date

Create a reviewed file for each season and pass family. Record the product, area, access type, valid dates, and day allowance. Record shared allowances, blackout dates, and reservation rules. Include consecutive-day and weekday restrictions when they apply. Keep the source and verification date on each rule. Keep rules for past seasons.

| Program | Launch products and rules to verify |
| --- | --- |
| Ikon | Ikon, Base, and Session variants. Alta and Snowbird share Ikon days, with Snowbird access under Base. Store each partner's reservation and access rules. [Ikon 2026/27 comparison](https://www.ikonpass.com/en/compare-benefits) |
| Epic | Epic, Epic Local, and Day Pass variants by duration, resort tier, and peak-date option. The 4–7 day All Resorts products can include Canadian Rockies partners. Verify specialty products before adding their filters. [Epic products](https://www.epicpass.com/), [Epic partner rules](https://www.epicpass.com/regions/partner-resorts.aspx), [Peak dates](https://www.epicpass.com/info/peak-restricted-dates.aspx) |
| Indy | Base, Indy+, and Add-On variants. Track excluded dates and reservations by area. Record Allied discounts separately from included ski days. [Indy products](https://www.indyskipass.com/shop), [Blackouts and reservations](https://www.indyskipass.com/blackout-dates-reservations) |
| Mountain Collective | Included days, any published bonus days, and advance reservations where required. [Pass terms](https://mountaincollective.com/), [Destination reservation rules](https://mountaincollective.com/how-to-use-my-pass/) |

The family filter shows included partners for the season. The product filter uses verified rules and the resort's local ski date.
Season dates select the rules that apply during a winter season. Apply exact resort access windows where the pass operator publishes them.
Use the resort details to check the published allowance and reservation requirements. Check reservation availability on the operator's site.
Use the [catalog coordinates](https://github.com/photostructure/tz-lookup) to look up the time zone.
Check the result near a national border. Valle Nevado in Chile uses `America/Santiago`.

Epic Day Pass offers one to seven shared days in each of the three resort tiers. The 22-resort tier includes ten Midwest areas, eight Pennsylvania areas, and four New Hampshire areas. The 32-resort tier adds ten areas in Colorado, California, Washington, Vermont, and New York. The Restricted options apply November 27–28, December 26–31, January 16, and February 13–14. [Epic Day Pass configurator](https://www.epicpass.com/passes/epic-day-pass.aspx), [Epic peak dates](https://www.epicpass.com/info/peak-restricted-dates.aspx)

All Resorts includes Andermatt–Sedrun–Disentis and Crans-Montana at every duration. Four to seven days also include Telluride and the six Resorts of the Canadian Rockies. Telluride accepts the physical pass card at the lift. Matching Midwest bonus days apply to All Resorts at Afton Alps, Mt. Brighton, and Wilmot. [Andermatt access](https://www.andermatt-sedrun-disentis.ch/en/stories/epic-pass-general), [Crans-Montana access](https://epicpass.zendesk.com/hc/en-us/articles/25359856291227-Does-my-Pass-have-access-to-Crans-Montana), [Telluride terms](https://www.epicpass.com/regions/us/rockies/telluride.aspx), [Epic Midwest bonus days](https://epicpass.zendesk.com/hc/en-us/articles/4412221543451-Does-the-Epic-Day-Pass-include-bonus-days-at-Wilmot-Mt-Brighton-and-Afton-Alps)

The Ikon Pass includes two separate days at each of 14 Bonus Mountains. Their blackouts are December 26–30, January 16–17, and February 13–14. The details give ticket-window or direct-to-lift instructions. Standard Ikon lift reservations are required at Deer Valley, Jackson Hole, and Loon for products with access. [Bonus Mountain terms](https://www.ikonpass.com/en/bonus-mountain-program), [Ikon reservation rules](https://www.ikonpass.com/en/how-to-use-your-ikon-pass)

The 2026/27 Ikon Pass shares seven days across the four Aspen Snowmass mountains. Ikon Base gives five days at Snowmass, with blackout dates. Show your pass at a ticket window. Both products allow visits without a lift reservation. [Aspen Snowmass pass guide](https://www.aspensnowmass.com/partner-passes/ikon-pass/ikon-pass-holders-guide-to-aspen-snowmass)

Indy Add-On access requires verification of an unrestricted home season pass. Select a home area to apply the exclusion. The app shows the requirement in the pass terms. [Indy Add-On rules](https://www.indyskipass.com/this-is-indy/how-it-works)

113 Indy areas have verified product rules. Of these, 108 have rules for all four general products.
Of 297 included partners, 111 have at least one product rule. The other two areas with rules have a discount or exclusion. Cannon, Pats Peak, and Red Lodge publish dated Base blackouts. Cannon recommends advance reservations. Pats Peak requires advance reservations. Mt. Hood Meadows, Ragged Mountain, and St. Johann have verified Indy+ terms. [2026/27 Indy rules](data/pass-rules/indy-2026-27.json), [Cannon Indy terms](https://www.cannonmt.com/indy-pass), [Pats Peak Indy terms](https://www.patspeak.com/plan-your-visit/planning-tools/indy-pass/), [Red Lodge pass terms](https://www.redlodgemountain.com/season-passes/), [Mt. Hood Meadows Indy terms](https://www.skihood.com/explore/indy-pass), [Ragged tickets](https://www.raggedmountainresort.com/all-tickets/), [St. Johann Indy terms](https://www.bergbahnen-stjohann.at/en/indy-pass-skiing-in-st-johann-in-tirol.html)

Ski Arlberg requires a direct booking with a lodging partner. The app shows this requirement with the shared three-day allowance. [Ski Arlberg pass terms](https://www.epicpass.com/regions/europe/austria/ski-arlberg.aspx)

Review the pass lists at the start of each season. Check for changes each week. Confirm each change with the pass operator. Keep pending changes visible until the review completes.

## Current conditions

### Operating status and terrain

Use **Open for skiing** to find areas with a current open or limited report. **Closed** includes temporary and seasonal closures.
Some operators report the day's operations before the lifts start. Use the operator's link to check hours and changes.
The table uses totals from the same report as the open counts. It labels stale counts and percentages. It also labels values with an unknown age. Opening hours and night operations use the same age labels.

Open **Reported lifts and trails** in the area details to see the rows. The list starts with the items that the source reports as open.
The collector reads public CC0 lift and trail records for all 12 Dolomiti Superski regions. Alta Badia, Val Gardena / Alpe di Siusi, 3 Zinnen Dolomites, and Kronplatz also have matching regional summary feeds.
These records have their own dates and times. A lift record expires after one hour. A trail record expires after 24 hours. Both expire at local midnight.
An undated trail can use the time of its own bulletin. A separate daily report cannot date the trail. The full area counts keep their own source and scope. Regions with only named records show an unknown overall status. [Open Data Hub lift dataset](https://databrowser.opendatahub.com/dataset-overview/ad42b408-e5eb-412b-8b0a-f7e8e9dab2b7), [Content API metadata](https://docs.opendatahub.com/use-data/content-api/reference/)

On November 20, 2026, five of the six checked areas reported limited skiing. Telluride reported zero open runs before its December 5 planned opening.
Each checked report expires at the end of its local ski day. Alberta uses UTC−06:00 from November 1, 2026. [Checked reports and sources](data/conditions/operator-reports.json), [Alberta Time](https://www.alberta.ca/albertas-new-time-system-abt), [Telluride schedule](https://tellurideskiresort.com/ski/)

### Opening and closing dates

The season file has 240 records of actual dates for 102 areas. It has plans for 272 areas.
For 2026/27, 67 areas have a recorded first ski day and 268 have at least one scheduled date. [Season dates and sources](data/seasons.json)

Use operator records or reports to confirm the first and last lift-served ski days. Record the confirmed dates. Leave an unconfirmed date empty. Record passholder previews and breaks in daily operation. [Blue Mountain Ontario records](https://www.bluemountain.ca/mountain/opening-day), [SkiBig3 season recap](https://www.skibig3.com/blog/23-24-ski-big3-season-recap-shredding-through-the-highlights/), [Killington records](https://killington.com/hours), [Loveland records](https://skiloveland.com/openingclosingdates/), [Alta recap](https://www.alta.com/stories/2024-25-season-recap), [Peak Resorts 2019 filing](https://www.sec.gov/Archives/edgar/data/1517401/000155837019005982/skis-20190430x10k.htm)

Use `closingSource` when a different operator page gives the closing date. Use the same rule for planned dates.

The app uses up to five complete seasons from the five years before the check date. It calculates the median opening date and the median closing date.
It counts the calendar days from the first through the last ski day of each season. It shows the median of those counts, rounded to the nearest whole day. The count includes any breaks in operation between those dates.
With fewer than three complete seasons, the length is unknown. The app uses the operator's usual season window for typical dates when available.
The window can come from the season calendar or from the operator's month range in the catalog.
The month filter includes the first and last months of that window. Those months can include limited or weekend-only skiing.

The app shows remaining planned dates in the area's time zone. A recorded opening clears the opening plan for that season. A recorded closing removes its remaining plan.
A current operator report can give a new planned opening date. The app pairs it with a planned closing only if both dates fit the same season.
The details and comparison table use the same plan. CSV export includes the reported opening only when the operator permits export.

Opening-day figures apply to the day in the record. Use daily records to compare how much terrain usually opens later in the season. [Season calendar design](#season-conditions-calendar)

### Sources and pilot

| Source | What it can supply | How to use it |
| --- | --- | --- |
| Resort reports | Operating status, lifts, trails, acres, base depth, measured snowfall, and night operations. Whistler has separate pages for snow and terrain. | Start with operator links. Add feeds from sources that permit reuse. [Killington mountain report](https://killington.com/mountain-report), [Whistler snow report](https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/snow-and-weather-report), [Whistler lift and terrain status](https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) |
| [OnTheSnow](https://www.onthesnow.com/rocky-mountains/skireport) and [SNOLIO](https://snolio.ski/en/conditions/) | Regional ski reports for individually identified areas. | Check the [daily status rules](#regional-operating-reports). Keep time and source for each report. |
| USDA NRCS SNOTEL | Hourly snow depth at a named station. | Use the station timestamp and link to the station. Keep readings under snow by location. [NRCS reporting method](https://www.nrcs.usda.gov/state-offices/montana/montana-snow-survey/frequently-asked-snow-survey-questions-montana) |
| Open-Meteo | Temperature, precipitation probability, snowfall, wind, gusts, and freezing level. | Use a named pilot point or a recorded outdoor base first. Label a forecast at a mapped area point as an estimate. Request a separate forecast at the published elevation of each selected summit. Show the location, elevation, and forecast period. [Forecast API](https://open-meteo.com/en/docs), [Noncommercial access](https://open-meteo.com/en/pricing) |
| SnoCountry | Resort and regional feeds with counts of open lifts, trails, and acres where available. | Evaluate the feed if operator reports leave large gaps. The full feed requires a paid key. Verify coverage and terms before use. [SnoCountry API](https://feeds.snocountry.net/) |
| Mountain News and Skiresort Service | Paid resort and mountain data feeds. Mountain News includes report times and fields that resorts supply. | Compare the resort list and field coverage before using a paid feed. [Mountain News partner API](https://partner.docs.onthesnow.com/api-reference/ski-resort-snowreport-api), [Skiresort Service product description](https://www.skiresort-service.com/fileadmin/user_upload/skiresort-service/content/engl/Skiresort-access-snow-reports-ski-resort-data-ski-weather.pdf) |

#### Compare a SnoCountry sample

On December 16, 2026, the [SnoCountry demo](https://feeds.snocountry.net/) returned three Vermont areas.
Bolton Valley and Burke matched the catalog. Bromley was outside the catalog. All three reports gave opening plans and omitted current lift and trail counts.
The sample added no confirmations. It does not establish the value of the full feed.

To evaluate a larger sample, save the response to a private file. Use the local collector snapshot for comparison.

```bash
npm run ski:snocountry -- --sample .cache/sno-sample.json --output .cache/sno-comparison.json
```

The [offline comparison](scripts/evaluate-snocountry.ts) checks the catalog revision and the report checksum. It makes no requests.
By default, the command uses the current time. For a repeatable comparison, save the sample, manifest and matching report file together.
Use `--directory` to select the saved manifest directory. Use `--as-of` to set the sample capture time.
Include the UTC offset, for example `--as-of 2026-12-16T11:00:00-07:00`.
The tool rejects a future cutoff or a manifest published after the cutoff.

The December 16 inventory identified 54 US and Canadian downhill areas with no operating source and 219 that depend on Mountain News alone.
The 17 missing benchmark areas overlap these groups. Compare the same areas at the same local time before you consider a subscription.
Use `--mappings FILE` to add verified identities. Supply an array of objects with `id` as a string, `areaId` and `resortName`.
The checker also matches the country and state or province. Pass `--zone` with an IANA time zone only if the provider confirms the clock for the sample.
An unverified clock cannot establish freshness. A reopening plan cannot confirm a closure.

#### Release sources and the local pilot

The December 9 implementation check returned 341 base forecasts, 16 summit forecasts, and 35 area records.
Nine records met the ski-day rule at that check.
The default release collector checks 30 resort summaries and 59 ski association reports.
The summaries include 18 direct operator reports and 12 platform reports.
It checks 43 Japanese areas in one request. The [source inventory](#daily-coverage) lists all 132 configured areas.
Only a successful resort summary poll can pass the initial publication check.
Eight more Dolomiti regions supply only named terrain.
The Open Data Hub requests use the ski-status URL as their referrer. [Local check results](../../docs/reviews/2026-12-09-ski-status-live-data-improvement-plan.md#what-is-available) · [Open Data Hub request quotas](https://docs.opendatahub.com/use-data/authentication-and-access/quotas-and-tools/)

The seven USDA stations cover Park City, Heavenly, Vail, Kirkwood, Beaver Creek, Crested Butte, and Big Sky. The collector checks station identity, a measured `SNWD` series in inches, and the observation time in Pacific Standard Time year-round. The app displays these dated readings under **Snow by location**. Big Sky keeps its operator report alongside the independently timed Lone Mountain reading and links both sources. [Thaynes Canyon](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=814), [Heavenly Valley](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=518), [Vail Mountain](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=842), [Carson Pass](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=1067), [McCoy Park](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=1040), [Butte](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=380), [Lone Mountain](https://wcc.sc.egov.usda.gov/nwcc/site?sitenum=590)

Big White supplies its alpine snow depth and dated open lift and trail counts. Castle Mountain supplies dated mid-mountain readings at 1,915 m. Its separate lift and trail tables lack an observation time. Lost Trail supplies separate upper and lower snow depths, snowfall totals, and lift and trail counts. A zero count alone cannot confirm a day-long closure. The operator-page reports are excluded from CSV export. [Big White report](https://www.bigwhite.com/daily-snow-report), [Castle Mountain report](https://www.skicastle.ca/snowreport/), [Lost Trail report](https://losttrail.com/snow-report/)

Brundage returned HTTP 403. The collector skips that page on all installations, including those with an empty journal.
The personal map uses the independent regional report. The default hosted collector has no Brundage operating source.
Keep the link for manual checks. Review access before you enable the adapter again.

Keep the [Garnet Hill trail report](https://www.garnet-hill.com/outdoor-center/winter-sports/trail-conditions/) and the forecast available.
The personal collector uses its own access checks. The [hosted source list](scripts/conditions-report-sources.ts) suspends the page across runs.
See the [Garnet Hill source review](#garnet-hill-hosted-reports) before you change this setting.

Jay Peak reports a snow-depth range and named lifts.
Its timestamp omits the year. The collector accepts it on a matching local ski day.
At Jay Peak and [Mount Washington](https://www.mountwashington.ca/the-mountain/snow-report/), check every lift name and state against the dated report.
At Mount Washington, remove exact duplicate rows first. Require unique names and matching open and total counts. If the tubing carpet is open, omit the Mount Washington ski lift count from live service.
[Brundage report](https://brundage.com/on-the-mountain/snow-report/), [Jay Peak report](https://digital.jaypeakresort.com/conditions/snow-report/snow-report/)

The personal command and local development map also check [Red Lodge](https://www.redlodgemountain.com/mountain/snow-report/).
The snow post and report date must agree. If the dates conflict, check the separate regional report for that ski day.
The hosted collector excludes Red Lodge reports. The hosted reader filters older snapshots.
It keeps the official link and independent forecast. [Operator terms](https://www.redlodgemountain.com/terms-conditions/)

Mammoth Mountain publishes its report through Report Pal. The collector uses the feed for Main, Canyon, and Eagle lodges. It counts the alpine lift and trail records and stores their names and status. When available, it also stores lift type, trail difficulty, grooming, and snowmaking. The feed can list trail segments separately. The fact sheet counts named trails. [Report Pal feed directory](https://postman.resorts-interactive.com/), [Mammoth Mountain report](https://www.mammothmountain.com/on-the-mountain/mountain-report#lifts-and-trails), [Mammoth fact sheet](https://www.mammothmountain.com/-/media/project/mammoth/library/pdfs/Fact-Sheets/26-27_Marketing_MMSA_Fact-Sheets_85x11)

The Mammoth feed supplies snow by location. The collector uses the base location for the summary. It keeps reported zeros and leaves blank readings empty.
The December 9 recheck found that the Mammoth, Winter Park, and Deer Valley feed times changed while snow and terrain values stayed the same.
The Mammoth feed cannot date lift service or confirm daily skiing. The app keeps the inventory and snow readings visible.
A separate regional report can confirm skiing for the day. Winter Park and Deer Valley still need a verified observation time for Report Pal. [Mammoth feed](https://reportpal-cdn.resorts-interactive.com/mtnxml/525) · [Winter Park feed](https://reportpal-cdn.resorts-interactive.com/mtnxml/93) · [Deer Valley feed](https://reportpal-cdn.resorts-interactive.com/mtnxml/1935)

The other Report Pal feeds cover Big Sky, Brighton, Cypress Mountain, Jackson Hole, Loon, Sugarloaf, Sunday River, and the Summit at Snoqualmie.
When both inventories have verified times, the earliest feed, lift or trail time sets the report age.
The latest complete inventory determines which lifts and trails to list. Each item keeps its most recent observation.
The collector recalculates the counts from those items. An unknown item prevents an exact open count for that group.
The map overview omits trails. It cannot supply a new trail count.
The listed items can confirm limited skiing and individual lift updates. Full service requires independent resort totals.
The app shows the source and time for each dated lift and trail record.
Snow keeps its measurement date when the feed updates after midnight. The app excludes Report Pal data from CSV export. [Report Pal syndication](https://resorts-interactive.com/reportpal) · [Big Sky conditions](https://www.bigskyresort.com/current-conditions) · [Jackson Hole report](https://www.jacksonhole.com/mountain-report)

The Lake Louise XML lists daily operations and named terrain. The collector compares the open counts with the named records. It uses the verified local ski day for the operations report. Snow and temperature keep their measurement dates. The XML generation time changes on each request. The report has a ski date with no exact report age. The app marks Lake Louise data as display-only. [Lake Louise feed](https://api.skilouise.com/docs/MTN-XML.php), [Snow report method](https://www.skilouise.com/things-to-do/how-we-report-snowfall-mountain-conditions/)

[Banff Sunshine](https://xml.skibanff.com/) supplies lift and trail counts with a local report time.
[Fernie](https://skifernie.com/wp-content/themes/kallyas-child/reportData/snowReport.json) supplies a daily bulletin.
The collector checks the resort, local time, UTC offset, dated opening text and both counts.
The [separate lift report](https://skifernie.com/wp-content/themes/kallyas-child/reportData/liftReport.json) dates ten named lifts.
Automatic transitions count as scheduled. If one feed fails, the other keeps its own clock. The inventory alone cannot confirm skiing or a resort total.
[49° North](https://www.ski49n.com/mountain-info/expanded-conditions) publishes a dated report with separate snow and weather rows.
The operating lift field can contain a count or a list of names. Count each listed lift once, including the conveyor.
Reject duplicate names, unknown names and counts above seven.
If “Closed today” replaces the operating list, record zero operating lifts. The field can include “POWER OUTAGE”.
Keep the status unknown if the report still lists open trails.
Check the operator's notes for a hold, closure or scheduled opening.
Apply a general hold to all lifts. If a notice lists several lifts, apply the hold to each lift in that list.
Read separate operating statements in the same sentence independently.
If a note contradicts the operating list, withhold the lift count and mark skiing as unverified.
Keep the dated snow measurements. A notice about a different chair does not cancel the listed service.
Keep the trail count numeric. The report time applies to the summary. It cannot confirm when an individual lift ran.
Check the [lift inventory](https://www.ski49n.com/mountain-info/trail-map-stats) before you change the accepted names.
Confirm a closure only if the operator gives a full-day date range that includes the report day.
Check the stated weekdays against the dates. Both the open chair count and the open trail count must be zero.
Keep the status unknown for a conditional notice, a night-only closure or conflicting counts.
Missing snow data does not invalidate a dated operating report. The daily status expires at local midnight.

The [Vail collector](scripts/vail-source.ts) checks eight priority resorts. It reads the weather and terrain pages separately.
It checks the weather URL, measurement units and snow time. Whistler's printed PST is UTC−08 even when the local civil clock uses UTC−07.
The terrain reader checks the resort ID and uses the single inventory with an ISO timestamp and named states.
Exclude transport lifts, tubing, uphill access, cross-country areas and unknown trail types.
Check the area and activity as well as the name. Park City has a downhill run named **Tube**.
A page update gives no lift observation time. Show named terrain with its time marked unknown.
Use a separate regional bulletin for daily operations. Exclude both Vail pages from the resort poll count.

The weather page and terrain page can change or fail independently.
Read the snow measurement and retrieval times from **Resort snow report** in `snowByLocation`.
Use `terrain.retrievedAt` for the inventory. A change to one page must preserve the other page's retrieval time.
At Park City, Heavenly, Vail and Kirkwood, the station reading also keeps its own time and source.

The local Rockies comparison covers Lake Louise, Banff Sunshine, and Mt. Norquay. Only Norquay remains exclusive to the pilot.
Use the operator's conditions page to check the counts during a feed outage. [Rockies spot checks](../../docs/reviews/2026-11-21-ski-status-engineering-review.md#rockies-spot-checks)

The collector accepts up to 4 MiB per JSON response and 256 KiB per XML response. It rejects redirects and invalid UTF-8. The XML reader also rejects document types. The SkiBig3 reader requires one value for each count and an exact report time.

Open Data Hub and LTS supply the Dolomiti Superski resort counts and snow data. The collector can update named terrain during a failure of the resort report. The app uses gray markers when the resort report has no verified time or ski day. [Open Data Hub dataset](https://databrowser.opendatahub.com/dataset-overview/f15d894a-b77f-43cf-a802-e1590fc38068), [Pilot measurements](../../docs/reviews/2026-11-20-ski-status-first-release-work.md#conditions-pilot)

On December 9, four Icecoast public feeds returned valid XML. Attitash and Killington carried parser timestamps. Killington’s open counts matched the resort report, but its total trail count was 164 versus the operator’s 155. The Mammoth feed was stale and the Silverton feed had no conditions. All four omitted base depth. Recheck timestamps, field scope, and reuse terms before adding a collector. [Feed documentation](https://icecoast.us/developers/feeds), [Icecoast terms](https://icecoast.us/terms-and-conditions), [Killington mountain report](https://killington.com/mountain-report)

#### Garnet Hill hosted reports

GitHub runners received HTTP 403 on [December 24](https://github.com/robert-bryson/rsmb.tv/actions/runs/51661362132)
and [December 26, 2026](https://github.com/robert-bryson/rsmb.tv/actions/runs/51989561702).
The logs do not identify the cause. On December 26 the personal collector received HTTP 200 with the usual request headers.
The bulletin was dated December 25. A new download cannot extend a report past local midnight.

| Source checked on December 26 | Result |
| --- | --- |
| [Operator JSON](https://www.garnet-hill.com/wp-json/wp/v2/pages/454) | The article has an edit time. It omits the trail count and the total, classic and skate distances. |
| [SKI NY](https://www.iskiny.com/mountains/snow-reports/adirondacks-region/) and [Nordic Pulse](https://www.nordic-pulse.com/ski-areas/US/NY) | Neither directory listed Garnet Hill. |
| [Skiwise](https://www.skiwise-app.com/trails/garnet-hill) and [OpenSnow](https://opensnow.com/location/garnethill/snow-report) | Skiwise had no operator grooming reports. OpenSnow linked to the same operator page for terrain status. |
| [SnoCountry](https://snocountry.com/snow-report/new-york-cross-country/) | The public list omitted Garnet Hill. The [paid API](https://feeds.snocountry.net/) defines Nordic fields. Coverage for this area is unverified. |

The [hosted source list](scripts/conditions-report-sources.ts) excludes Garnet Hill, even in a dry run.
A dry run prevents publication to AWS. It still contacts the configured providers.
The [workflow](../../.github/workflows/sync-ski-status.yml) skips the collection job when `SKI_STATUS_SCHEDULER` is `lambda`.

1. Confirm permission for hosted use of the source.
2. Configure the permitted source on a test branch. Keep the suspension on `main` during the check.
3. Run **Sync Ski Status** on the test branch with `dry_run=true`.
4. Download the `ski-conditions-run` artifact. Open `ski-conditions-run.json`.
5. Find `run.byArea["garnet-hill-xc"].resort`. Require `poll: "accepted"`, `retained: false` and `freshness: "current"`.
6. Compare `reportedOn` with the local ski date. Check the trail count and distances against the operator bulletin.

To confirm skiing, require positive values for `counts.trails.open` and `nordic.openKm`.
At least one of `nordic.trackedKm` (classic) and `nordic.skateKm` (skate) must also be positive.
A season closure requires an explicit statement and zeros for all four values.
If a closure conflicts with any positive value, the status is `unknown`.
Visitor hours and page edits cannot confirm skiing or renew an old bulletin.

### Report and forecast rules

- Store operating status with each report. Use open, limited, temporarily closed, season closed, or unknown. Store hours and planned opening dates when the operator publishes them.
- Show open and total lifts, trails, and acres when the operator reports them. Calculate percentages from counts with the same scope and time.
- Keep daily skiing and lift service separate. An open trail and a scheduled or held lift do not confirm skiing. Zero lifts alone cannot confirm closure.
- Honor a catalog suspension for the current pass season even if a report claims skiing. Keep the area searchable and retain its independent weather and snow readings.
- Show the lift observation time. To confirm current service, match the number of named lifts and the number open to the operator's totals. Each lift must have a known status and a time within the past hour on the local ski day.
- Mark service as unverified if the inventory is incomplete. Keep earlier counts with their time. Mark an undated lift **age unknown** even if the daily bulletin is current.
- Compare incoming counts with the previous report before you retain either report. Flag a change in the open count or the total at the same report time.
- Withdraw a skiing confirmation when the operator corrects an open count to zero.
  Also withdraw it when a complete, timed inventory shows no open lifts or no open trails.
  Keep the last confirmation and its source time if a count disappears. A failed poll cannot renew it.
- Keep the snow depth unit, range, and measurement location. Keep separate sites for depth and new snow when the sites differ. Show the period for new snow. Show forecast snow in its own column. Show reported zeros as zero.
- Store the source report time and the retrieval time. Calculate age from the source report time. Check that the report date matches the timestamp in the resort time zone. Collect a date-only report during its local ski day. Set its deadline within that day.
- Keep an observed temperature with the station and measurement time. Show this reading separately from the forecast.
- Mark pilot reports older than 24 hours as stale. Expire the daily status when the local ski day ends. Apply the provider deadline if it comes first.
- Keep the last report and its date visible when a refresh fails. Use gray markers for stale or unverified reports in the operating status layer.
- Show each 24-hour forecast at its own location and elevation. Show up to five local dates when forecast hours align with local midnight. The first date can cover fewer than 24 hours. Clock changes can produce 23- or 25-hour days. Leave a metric unknown if the provider omits its units or required hours. Expire the forecast at the end of its 24-hour summary. [Open-Meteo hourly variables](https://open-meteo.com/en/docs)

The collector uses 413 base or pilot locations and 181 mapped area estimates. For 143 estimates it requests the published base elevation.
For the other 38 it uses the model elevation at the mapped point. The two indoor areas and two dry slopes stay outside the snow forecast.
An estimate supplies no entrance or directions. The details, comparison results and CSV identify the forecast location.
A recorded base replaces the estimate on the next catalog refresh.

The app and collector use the same resort clock for observations and forecast dates.
For `America/Vancouver`, they use UTC−07 after November 1, 2026, even on devices with older time zone data. [B.C. Pacific Time](https://news.gov.bc.ca/releases/2026AG0013-000209)

## Repository and hosting design

The project uses React, TypeScript, Vite, and MapLibre. The `/projects/ski-status` route opens `/projects/ski-status/map`.
Keep data preparation in `projects/ski-status/`. Keep feature code in `src/features/ski-status/`.
Use the shared CARTO configuration and map recovery. [CARTO basemap configuration](../../docs/carto-basemaps.md), [Project routes](../../src/App.tsx)

The map uses a GeoJSON source for resort markers. The map, results, and comparison table use the same search filters and committed map area. The app serves the PMTiles archive with its site files. It requests byte ranges from the archive at resort zoom.

Join static facts, pass rules, resort reports, and forecasts by the local area ID.

```mermaid
flowchart LR
    A[OpenSkiData and operator statistics] --> E[Area catalog]
    B[Official pass rules] --> F[Season and product rules]
    C[Resort operations reports] --> G[Operations snapshots]
    D[Weather models] --> H[Forecast snapshots]
    E --> I[Map and sortable table]
    F --> I
    G --> I
    H --> I
```

Update verified pass rules by hand. Publish catalog and pass files with the site revision.
Use scheduled jobs for reports and forecasts. Keep provider keys in those jobs. [Repository geospatial delivery review](../../docs/reviews/2026-11-13-geospatial-delivery-research.md#reusing-s3-and-cloudfront)

Credit sources where their data appears. Publish modified OpenSkiData with its license and credits.
Verify each feed's terms for storage, display, and export. Limit automatic OpenSkiData downloads to once per day. [OpenSkiData terms](https://www.openskidata.org/#license), [OpenStreetMap Foundation licensing guidance](https://osmfoundation.org/wiki/Licence/Community_Guidelines)

### Daily coverage

[Daily Ski Coverage](../../.github/workflows/ski-coverage.yml) runs at 02:43 UTC after all three local windows.
The hourly job reads published snapshots and collection artifacts. The Lambda job reads private, dated audit files.
Neither check can publish reports.
Both jobs check all 598 areas at 08:00, 11:00 and 17:00 local time. This gives 1,794 checks per complete day.
The checks use existing data. They do not send requests to ski areas.
The first window can fall on the previous UTC date in New Zealand. The last window can fall on the next UTC date in Alaska.

Keep the [fixed benchmark](scripts/coverage-registry.ts) of ten Epic, ten Ikon and ten Indy resorts from the [December 15 review](../../docs/reviews/2026-12-15-ski-status-live-coverage.md).
Both jobs count skiing and confirmed closures separately. They warn if fewer than 15 of these 30 resorts have a current status at 11:00.
**Keep the hosted switch on hold.** Only 13 benchmark resorts have a hosted operating source by default.
A report can be stale, incomplete or inconclusive. Snow measurements, undated terrain and links cannot confirm skiing.

Run the [source inventory](scripts/source-inventory.ts) offline. The output includes provider names, shared report sites, candidate IDs and the next check for each area.
Start with `operators`. This list puts benchmark resorts without a hosted source first. It excludes suspended pages.
Prefer a dated operator report. Keep the regional source as a fallback and measure agreement at each cutoff.

```bash
npm run ski:sources -- --output .cache/ski-sources.json
```

Use an existing output directory. The command replaces the file only after it writes the complete inventory.
On POSIX systems, only the owner can read or write the new file.
If the output path is a symbolic link, the command replaces the link and leaves its target intact.
Add `--json` to print the inventory instead of the summary.

| Service | Areas | Personal sources | Default hosted sources | No operating source |
| --- | ---: | ---: | ---: | ---: |
| Downhill | 534 | 439 | 131 | 95 |
| Nordic | 52 | 2 | 1 | 50 |
| Indoor and dry slopes | 4 | 0 | 0 | 4 |
| Heli and cat departures | 5 | 0 | 0 | 5 |
| Area access | 3 | 0 | 0 | 3 |
| **Catalog** | **598** | **441** | **132** | **157** |

These counts show configured areas. Use `catalog[].current` for confirmed statuses at a cutoff.
Use `rows[].sources` to check the publisher, provider family, collection modes, sector and report clocks.
Use `rows[].observations` for separate snow and terrain feeds. These feeds cannot confirm daily service.
Check `hostedSuspended` for a restriction on hosted collection only. A `suspended` entry applies to all collectors.
The `direct` flag identifies an operator website or its own feed.
The inventory lists 20 operator areas and 12 areas that use Report Pal or Open Data Hub.
The `trials` list contains private candidates. These areas receive no credit for the candidate in the configured totals.
The area details identify the selected report and its age. A date without a time appears as `time unavailable`.
A regional fallback can replace a resort, platform or association report. It keeps its own clock.
Use `byProvider` for the selected sources. Use `dependency.outages` for the effect of losing each provider family.
OnTheSnow and Mountain News share a family. Ski NH identifies SnoCountry as its supplier.
The audit counts a backup only when an independent report agrees on skiing or closure and remains current at the cutoff.
It excludes conflicting, expired and unverified reports. An older sample without backup evidence counts as exposed.
If one source changes its status or counts at the same report time, the collector records a conflict.
The private journal keeps that conflict across restarts. A cached check or identical response cannot restore backup credit.
Check `dependency.disagreements` for current reports from independent providers that disagree on skiing or closure.
Each affected row gives the other provider family and its status in `disagreement`.
The hourly archive has no independent backup history. Use the trial journal for that comparison.
Check `stale`, `inconclusive`, `unconfigured` and `gaps` separately. A gap means the monitor lacks a usable sample.
The `namedLifts` count includes areas with at least one named lift update in the last hour.
The `timed` count requires a complete inventory and matching counts from the same source.
An independent lift update can remain current when a regional summary replaces an expired operator report.
Both checks use the local date and the cutoff time.
Older trial records can identify only complete counts.

Each `catalog` window includes a row per area, totals by service and an `inSeason` group for downhill areas.
Use recorded opening and closing dates first. Fill missing boundaries with dates from the same season plan.
If a complete date range is unavailable, use the typical opening and closing months.
A calendar can place an area in the comparison group. It cannot set an operating status.
The 11:00 goal is 85% of that group. Check `unknownSeason` before you interpret the result.
For December 15, 143 downhill areas qualified, 28 were outside their window and 363 lacked a complete window.
Keep the full downhill count visible. Compare hosted results separately from the [personal trial](#scheduled-collection-and-private-trial).

Run the hourly comparison for the latest completed local day.

```bash
npm run ski:coverage -- --output .cache/ski-coverage.json
```

For a replay, add `--date YYYY-MM-DD`. Use `--directory PATH` for a local archive of manifests and snapshots.
The default audit excludes personal reports and their poll history, even in a local archive.
For personal results, use `--personal --directory .cache/ski-status`.

Use `--diagnostics PATH` for a directory of collection JSON files.
The reader matches `publishedAt` to an exact publication in the verified manifest history.
It skips a poll if `run.checkedAt` is later than that publication. An idle run can return an earlier manifest.
Older files without `run.checkedAt` still match by publication time. Files with only provider totals supply no poll evidence.
An unreadable file produces a warning.

The reader verifies each linked manifest and each report snapshot it uses. It follows up to 2,432 publications.
This history can include successful polls before 08:00. The five-minute monitor reads date folders instead.
For each resort, use the last publication at or before each local cutoff of 08:00, 11:00 and 17:00.
A missing publication or a delay over three hours is a gap. The command saves the result before it reports a gap.
Compare 08:00 with 11:00 and 11:00 with 17:00 for late or withdrawn confirmations.
Skip a comparison if either window has a gap.
A failed poll can coexist with a current retained report. Missing diagnostics leave poll failures unknown.
Check `lastAcceptedAt` for the last successful poll. Check `lastVerifiedDay` and `lastVerifiedCounts` for the last confirmed status.
These values can come from different polls. Use `reason` to check why a fresh report is inconclusive.
Compare seven complete days before drawing conclusions about a new provider.

### Direct operating reports

- The [Chamonix reader](scripts/chamonix-source.ts) checks Balme, Grands Montets, Brévent and [Les Houches](https://leshouches.montblancnaturalresort.com/fr/info-live).
  Match the sector ID. Require an open sector, a running ski lift and an open downhill run with local-day timestamps.
  The older of the two confirmations sets the report age. The latest eligible lift or run update determines the order of reports.
  Brévent alone can confirm limited skiing for Brévent–Flégère.
  Use each lift’s own update time. A page build time cannot date a lift.
- The [4 Vallées reader](scripts/operator-snow-source.ts) gets Verbier and La Tzoumaz in one request.
  Match the lift and trail panels and their update times for each sector. Exclude the Le Châble–Verbier village gondola.
  Require an open ski lift and an open ski run. Ignore sledding runs in the same panel.
  Keep the lift panel time on each named lift. Neither Alpine reader uses a sector list to set a resort total.
- The [Mt. Bachelor reader](scripts/bachelor-source.ts) requires matching bulletin times and an explicit statement about alpine service or a full-day closure.
  Nordic service, access routes and untimed lift lists cannot establish downhill skiing.
- [Montana Snowbowl](https://www.montanasnowbowl.com/trails-report/index.php) dates the lift and trail tables together.
  Require an open chair or T-bar and a named downhill run marked open.
  Hours alone indicate a schedule. Closed lifts do not prove a full-day closure.
- For [Great Glen](https://greatglentrails.com/snow-report/) and Garnet Hill, require a dated open trail measure and positive classic or skate distance.
  Great Glen can label a morning or afternoon update and use an ordinal date. Keep the date on the bulletin.
  If the bulletin omits the year, accept it only when the month and day match the current local ski day.
  Use a local update time only if the operator gives a clock time. A new download cannot renew yesterday's report.
  Compare source times before accepting a delayed bulletin or its distances.
  On the same day, an afternoon update takes precedence over a delayed morning update.
  Reject a time that contradicts the label. Reject an afternoon update before local noon.
  The private journal stores the update period. The public report keeps the original date and any published time.
  The hourly GitHub runner loses the private label between runs. After local noon, a morning report cannot
  restore service after a same-day withdrawal with no known time or label. An afternoon report can restore it.
  Otherwise, use receipt order when a label or time is missing.
  A grooming update alone cannot confirm skiing. Only an explicit closure can confirm a season end.
  Keep the distances separate because the routes can overlap. The private audit and personal status command show the distances.
  The public v1 report includes the daily status. A date-only confirmation expires at local midnight.

### Optional Mountain News reports

The [partner reader](scripts/regional-reports.ts) is off by default. The [API](https://partner.docs.onthesnow.com/api-reference/ski-resort-snowreport-api) requires a server-side key.
The inventory lists 307 candidate IDs, including 17 benchmark resorts without a hosted operating source.
Check the account coverage and resort IDs before a rollout. A candidate match does not guarantee a usable report.

1. Set `SKI_MOUNTAIN_NEWS_API_KEY` through the collector's secret configuration. Keep it out of browser variables, files and command arguments.
2. Set `SKI_MOUNTAIN_NEWS_AREAS` to a comma-separated list of catalog IDs. Start with one verified resort such as `vail-mountain` after you confirm the provider ID.
3. Test the hosted configuration in a separate local directory. Keep the same private journal between runs.
   Use `node --import tsx/esm projects/ski-status/scripts/sync-conditions.ts --tick --directory .cache/ski-hosted-pilot`.
   For S3 publication, supply a separate `--state-bucket`. Use one writer per account.
4. Compare timestamps, service and closures with the operator for seven complete days. Expand the list only after these checks.
   The value `all` selects all eligible candidates. It excludes direct operating sources and link-only areas.
   Remove the area list to stop partner requests. Personal collection uses the existing regional pages.

The reader checks the returned resort ID and report time. It rejects conflicting clocks and impossible totals.
An open flag requires both working lifts and open terrain. Weekend schedules and missing reports stay unknown.
The collector staggers three checks per resort per local day. It selects at most 24 partner requests per tick.
The 307 candidates would use 921 scheduled requests per day before retries.
The collector reserves each attempt in the private journal before it sends the request.
If the write fails or leaves one second or less, the collector defers the request.
A saved reservation still counts. The limit stays at 1,200 attempts per rolling 24 hours across restarts.
HTTP 401 or 403 suspends all partner paths. HTTP 429 delays the group. Check the [account limits](https://partner.docs.onthesnow.com/faqs) before activation.

### Regional operating reports

The [state association reader](scripts/association-reports.ts) uses one page each for [Ski Vermont](https://skivermont.com/conditions) and [Ski NH](https://www.skinh.com/conditions?resortType=AL).
Match 14 Vermont areas and 16 New Hampshire areas by their exact resort links. Use local time for each row.
Require positive lift and trail counts. A schedule, a zero count or a link alone cannot confirm skiing or a closure.
The counts describe the ski day. They do not establish live lift service.
These sources cover Middlebury Snowbowl and McIntyre Ski Area and give 28 other areas a second source.
Use the current association report unless a later regional report confirms a closure. Keep both poll results in the private journal.
A verified change to a closed group, override or reopening schedule cancels the previous association opening.
Use the bulletin time for a dated schedule. A planned opening date cannot establish the bulletin time.
For an undated schedule, use the receipt time to block earlier reports. Leave the report time empty.
Keep the status unknown until a source confirms skiing or closure. Keep any valid report time and explicit zero counts.
An older bulletin, invalid date, missing member or failed poll cannot cancel a current report.

The [Mountain West readers](scripts/mountain-associations.ts) cover another 29 areas. One malformed resort cannot invalidate a sibling report.

- [Colorado Ski Country](https://www.coloradoski.com/snow-report/) supplies 18 mapped areas in [one feed](https://snow.coloradoski.com/view/publicreport-feed).
  Match the member ID, name, open group and `resort.is_open`. The site uses these fields even when the legacy `resort_status` string says closed.
  Require a timestamp with an offset and positive lift and downhill trail counts. Omit a total if a trail category is incomplete.
  If a category has no capacity value, accept only a blank open count for that category. Use the other verified categories.
- [Ski Utah](https://www.skiutah.com/snowreport/) supplies 11 mapped areas. Check the dated resort card against the [print table](https://www.skiutah.com/snowreport/print).
  Match the service ID, name, base and 24-hour snowfall. Check the timestamp and snow values for closures and countdowns too.
  A card with an opening date of TBA can omit the base depth if it shows only zero snowfall and all six print values are zero.
  Keep the status unknown in this case.
  Require an open bulletin and positive lift and run counts to confirm skiing.
  Neither the print time nor the snow report time dates individual lifts. Keep Park City's separate Vail inventory.

The [OnTheSnow reader](scripts/regional-reports.ts) checks 38 regional tables in 17 countries.
The [mapping](data/conditions/regional-reports.json) pairs each catalog ID with the provider ID and report path.
The [Japan reader](scripts/japan-reports.ts) checks [43 more areas](data/conditions/japan-reports.json) in one request.
Together OnTheSnow and SNOLIO check 405 areas locally. The hosted job checks the 43 SNOLIO areas. A match can have no current status.

- Match the country, region, resort ID and path. Reject duplicate entries. Never assign a group report to each member mountain.
- For OnTheSnow, require an open report, a positive lift count and open downhill terrain.
  Use the run count first, then the reported distance. Use a positive share up to 100% only if both are missing.
  Keep a reported zero. A distance above the total cannot confirm skiing, even if the total is zero.
  Never convert distance or a share to a run count.
- Accept an explicit closure only when no field reports open lifts or terrain. A closure can precede opening day.
  A weekend schedule, a planned date and zero open lifts alone cannot confirm a closure.
- For [SNOLIO](https://snolio.ski/en/conditions/), require a factual report for the local day with actual rows.
  Match the Tokyo date in both decision fields. [SNOLIO can publish the next day’s decision before midnight](https://snolio.ski/llms.txt).
  If only tomorrow’s decision is available, keep a valid report for today until its original expiry. Never move the check time forward.
  Store the source check in `feedUpdatedAt` so an older check cannot supersede a newer decision with the same expiry.
  Leave the operating and individual lift timestamps empty.
  Reject future check times, conflicting same-day decisions and impossible counts. Exclude estimates, forecasts and inferred status.
  Keep after-hours closures unknown. Omit missing or contradictory lift totals. A reported unit can cover several trails.
  Expire the report at local midnight or 12 hours after the source check, whichever comes first.
- Use a dated operator bulletin first. Keep a same-day withdrawal even when a regional page reports skiing.
  A separate snow reading or terrain inventory has its own source and time.
- Mark a missing, contradictory or expired status as unconfirmed. Keep regional observations out of CSV exports.

Check the individual [Rocky Mountains](https://www.onthesnow.com/rocky-mountains/skireport) or
[Canadian](https://www.onthesnow.com/canada/skireport) rows when you change a mapping.
Update the [regional tests](../../scripts/__tests__/skiRegionalReports.test.ts) or
[Japan tests](../../scripts/__tests__/skiJapanReports.test.ts) if the source format changes.

### Pull current operating reports

Run this command from the repository root.

```bash
npm run ski:status
```

The command refreshes due sources in `.cache/ski-status/` and lists current reports by status, region and name.
It shows the source and local date or time. A cached label means that the latest poll failed.
An earlier report can still apply until its deadline. The unconfirmed total includes areas without a source.
The lift column needs a complete inventory with matching counts and times within the last hour.
Open `/projects/ski-status/map?view=table&status=open` in the development server for the same **Ski today** filter.

To inspect a failure, run `npm run ski:status -- --diagnostics .cache/ski-status/.collector/local/latest-run.json`.
Look up the catalog ID in `run.byArea`. The local command cannot write to a bucket.
Use the regular collector below for release checks.

### Scheduled collection and private trial

Use one collector for a cache. The map reads files only. A browser refresh never starts a resort request.
The [scheduler](scripts/collection-schedule.ts) selects due work on five-minute ticks. It uses the resort clock.
The 06:00 to 18:00 active period is an initial polling policy. It gives no evidence of operating hours.
The [request budget and measurements](../../docs/reviews/2026-12-15-ski-status-refresh-architecture.md) describe the original candidate, before the direct Loveland reader.

| Source | Active checks | Other checks |
| --- | --- | --- |
| Big Sky, Sugarloaf, Sunday River | Every 10 minutes | Every two hours |
| Other Report Pal feeds and Open Data Hub terrain | Every 30 minutes | Every two hours |
| Open Data Hub snow reports | Hourly | Every six hours |
| Lake Louise and Banff Sunshine | 14 local windows | Wait for the next window |
| Fernie | Seven windows for two independent reports | Wait for the next window |
| Mount Washington, Jay Peak and Montana Snowbowl | Six daily windows, including two midday checks | Wait for the next window |
| Other downhill operator pages, Mt. Bachelor and state associations | Four daily windows | Wait for the next window |
| Chamonix and 4 Vallées | 07:45, 09:15, 10:45, 12:45, 14:30 and 16:40 local time | Wait for the next window |
| Great Glen and personal collection at Garnet Hill | Three daily windows | Wait for the next window |
| Mountain News, if enabled | Three staggered local windows | Wait for the next window |
| Vail in personal mode | Three daily windows | Wait for the next window |
| OnTheSnow in personal mode | Three daily windows and at most one morning follow-up per regional page | Wait for the next window |
| SNOLIO | One bulk check ten minutes after each of its nine JST slots | Wait for the next window |
| SNOTEL | One hourly request for seven stations | Same |
| Open-Meteo | Every six hours across multiple ticks | Same |

For operator pages, Mt. Bachelor, Chamonix and OnTheSnow, keep the first confirmed morning source time for each area and day.
Use at least three days from the previous week. Exclude today, failed polls, retained reports and date-only reports.
For an even number of days, average the two middle times. Round the median up to the next five-minute tick.
Allow ten more minutes for publication.
For an eligible operator, move the first check to the estimated time between 05:30 and 07:50. Keep at least 45 minutes before the second check.

Consider a second regional check only after a successful morning poll.
Retry only if the area lacks a current primary report and the regional page still shows yesterday’s decision.
Wait at least one hour after the successful check. Without enough history, use the original 85-minute delay.
With a learned time, wait until that time or 125 minutes after the first slot, whichever comes first. Stop after 150 minutes.
Skip older reports and failed polls. Keep the limit of five regional pages per tick. The extra check does not extend report validity.
If the provider delays the extra check, keep the completed morning slot. Apply the same time limit after the delay.
Open Data Hub has separate schedules for reports and terrain. Retry only the channel that the provider deferred.

Run `npm run ski:tick` for one personal collection window. Run `npm run ski:trial:run` for seven days in the foreground.
Use `Ctrl+C` to stop after the current tick. Keep the computer awake and connected. A missed window remains a gap.
The trial and `npm run ski:status` use the same lock, private state and local map. A second scheduled invocation for the same window exits without polling.
Keep the private directory `.cache/ski-status/.collector/local/` out of public hosting. It contains compressed state, UTC day folders and the daily `trial.json` report.

To test the default hosted sources at the same time, use one paired runner. Stop any previous runner first.

```bash
npm run ski:trial:run -- --with-hosted
npm run ski:trial -- --directory .cache/ski-hosted-trial/.collector/hosted/days --output .cache/ski-hosted-trial/audit.json
```

The first command runs for nine days by default. An optional UTC end time can shorten the trial.
The second command reads completed dates. Run it in a separate terminal.
Both trials share one upstream collection. The hosted publisher uses eligible results from the current tick.
After a missed or failed request, it can also recover a current primary report.
See the [recovery rules](#private-operator-comparison).
At startup it can also read current forecasts from the verified catalog snapshot. It preserves their original times.
Its private journal, activation checks and manifest are separate. The hosted request count measures extra requests only.
The paired trial excludes optional partner credentials and writes no public files. Test cloud scheduling, permissions and publication separately.

The hosted coverage check requires seven complete local days with at least 15 of 30 current benchmark reports at 11:00 each day.
All three catalog windows must have samples. Unpublished drafts and personal results cannot pass the check.

#### Private operator comparison

Use one [paired runner](scripts/run-trial.ts) to compare the [operator candidates](scripts/operator-candidates.ts) with the published selection.
Choose one of the following commands. Stop the existing runner before you start another one.

```bash
npm run ski:trial:run -- --with-hosted --operators all
npm run ski:trial:run -- --with-hosted --operators castle-mountain-resort,kicking-horse
```

The first command tests the original eight candidates. The second command tests only the two original benchmark candidates.
Omit `--operators` to stop candidate collection on the next start. Keep the same private directories.
Add `--until-complete` to either command to stop after seven matching dates.
The runner checks existing journals before the first request. The end time still limits the run.
If a gap remains at that time, continue the same comparison with the same directories and options.
Changing the roster, reader configuration or catalog starts a new comparison.

After the first comparison, add one optional reader with `--operators all,mammoth-mountain` or `--operators all,mt-hood-meadows`.
Use `npm run ski:sources` to check the evidence gaps and the default roster.
Keep the optional readers private. Neither supplies an approved daily report.

The collector keeps separate observations for each source and area.
It moves an old `direct/` record and its dispute only when the publisher matches the reader.
An inactive reader can retain an old key. A replacement reader cannot inherit that record.

| Reader | Evidence and limits |
| --- | --- |
| Castle Mountain | Reuse the snow page. Require today's dated skiing or closure statement. Undated counts can contradict the statement. They cannot confirm it. |
| Kicking Horse | Check the resort name, local offset, headline date, flag and counts. Keep the newer evidence from each file. Automatic starts are schedules. |
| Thyon and Veysonnaz | Reuse the 4 Vallées page. Match the Matze and Cheminée lift and run pairs separately. Require matching panel times. |
| Sun Valley | Check the time on the winter bulletin for Bald Mountain and Dollar Mountain. Exclude uphill restrictions, hours and the snow clock. |
| Snowriver | Match the local date and the named mountain in the daily statement. Exclude opening plans for the other mountain. |
| Mammoth Mountain, optional | MtnPowder delivers the winter bulletin. Require a dated skiing statement and a confirmed ski chair. Reject contradictory updates. Count this source as a platform. |
| Mt. Hood Meadows, optional | Read only the alpine lift sector. A scheduled lift can have `operating: true`. The lift report cannot confirm a daily opening or closure. |

Kicking Horse uses two JSON files. Sun Valley and Snowriver each use one shared page.
Check each named mountain separately. An opening and a closure can appear in the same bulletin.
Check the original four endpoints at 07:40, 09:15, 10:40 and 16:30 local time.
The optional endpoint uses only 07:40 and 10:40. This leaves two attempts available for retries on a normal day.
Before 07:40, wait for the first check. Do not repeat yesterday's last check.
The rolling 24-hour limits are four attempts per new endpoint and 20 attempts for all new endpoints.
The collector saves each reservation before the request. A restart can leave an unused reservation.
Failures and conditional requests count. Retry only the deferred file after the provider delay.
Both journals record private candidate checks. Only the personal collector stores the full candidate observations.
Neither publisher can select a candidate.
The hosted simulation can recover a current primary report from the same catalog, area and publisher.
Recovery preserves the original source time, receipt and dispute. A correction can withdraw skiing at the same source time.
A cached opening cannot reverse that withdrawal. Recovery cannot count as a successful poll or activate a new catalog.
Check `recovered` for the area and recovery time.

Use `npm run ski:trial` with `--output` to inspect each local window.
Use `catalog[].operators` to compare the last complete pair in the 15 minutes up to each cutoff.
The pair contains the selected report and the candidate from one collection.
If the last candidate arrived late, `baseline` can differ from the published count at the cutoff.
Check `gains` for newly confirmed areas and `backups` for independent agreement.
Check `losses` and each row's `lossReason`. Investigate any unexplained loss.
Zero lifts alone cannot confirm a closure.
Review `disagreements` and `outages[].lost` before considering a change.
Compare `remaining` with `withCandidates` for each provider outage.
Check `operatorPolls` for daily and terrain failures by area.
Use `traffic` for all attempts, bytes and failures by request group. These totals use Pacific dates.
Use `unattributedRequests` for earlier requests without group data.

Use `operatorReview` for complete dates and results by supplier.
Each date needs all three catalog windows and a sample for each selected candidate in every window.
A valid report with an unknown decision counts as a sample. A missing report leaves a gap.
Use `daily[].catalog` and `daily[].benchmark` to compare the 11:00 results.
`daysAtTarget` counts verified days with at least five net new confirmations.
`daysAtDirectTarget` counts verified days with at least five additional direct selections.
`withoutMountainNews` removes both OnTheSnow and Mountain News. Count new decisions, restored coverage and withdrawals separately.
Use `firstConfirmations` to find the first visible skiing or closure decision by provider, date and benchmark resort.
Use `byArea` in `operatorReview` to check the first confirmation, polls, disagreements, gains and losses.
In `suppliers`, `failed` counts failed requests. `memberFailures` counts failed area checks, including checks on shared pages.
`reused` counts collection windows with a successful shared result. The hosted simulation makes no extra requests.
The ratios use 11:00 gains and all additional requests on the same complete dates in the supplier's time zone.
`namedLifts` counts areas with recent lift observations. Only a complete timed inventory can establish a resort total.
A null ratio means the journal recorded no extra requests for that supplier. Check the personal journal for shared traffic.
Older journals without source labels count as `unattributed`. Missing samples stay gaps.
See the [expansion review](../../docs/reviews/2026-12-16-ski-status-expansion-review.md) for the evidence and release limits.

Run the following comparison from the repository root. The default window ends on the last complete worldwide date.

```bash
npm run ski:trial -- --compare-hosted .cache/ski-hosted-trial/.collector/hosted/days --output .cache/ski-status/.collector/local/paired-audit.json
```

The audit uses separate in-memory publishers for the selected reports and each proposed change.
It also replays areas with multiple operating sources during supplier outages.
The replay uses saved decisions and source times. It makes no network requests.
Check `method` on each comparison. Older records without source inputs show `estimate`.
A `mismatch` excludes the date. Check the saved publisher, source time, expiry and decision.
An unchanged report can retain an earlier receipt. A newer snow measurement can change the receipt without changing the operating decision.
Use `operatorReview.replayedDays` to exclude estimates. Check `paired.days` for dates with identical candidate evidence and collection times.
The command returns a nonzero exit code until both journals have seven matching dates with verified controls.
The paired runner also writes `operator-comparison.json` beside the personal trial summary.
`paired.complete` confirms that the comparison has sufficient samples. Review the evidence before promoting any field.
The production coverage check uses only the selected hosted reports.

#### Trial audit

Run `npm run ski:trial -- --days 1 --date YYYY-MM-DD --output .cache/ski-status/.collector/local/audit.json` to audit one completed day.
Omit `--days` for seven days. The audit uses the [catalog windows](#daily-coverage).
The collector saves all 30 benchmark areas on every tick. It saves the other areas during the 15 minutes before each local cutoff.
Older journals retain their benchmark results. They show gaps for areas that the old collector did not record.
Use the last sample available at each cutoff. A sample more than 15 minutes old leaves a gap.
An on-time sample can still have an unknown status. Check `state`, `poll` and `failure` for each resort.
The command saves the result before it reports a gap.

| Field | Meaning |
| --- | --- |
| `hostedConfigured` | Number of benchmark resorts with a configured hosted source. Personal runs use the default hosted count. |
| `readiness` | Complete days, days at target and the result of the hosted coverage check. |
| `dependency.outages` | Selected reports, independent backups, exposed reports and remaining confirmations for each provider family. |
| `dependency.disagreements` | Areas with conflicting daily decisions from two current, independent provider families at this cutoff. |
| `conflicts` | Benchmark samples with a status or count correction at an unchanged source time. Repeated samples can include the same correction. |
| `gaps` and `catalogGaps` | Missing benchmark observations and missing catalog observations. The catalog count includes the benchmark. |
| `catalog[].byService` | Counts for downhill, Nordic, facility, departure and access reports. |
| `reportsReadySeconds` | Time from the start of collection until the operating reports are available. |
| `sourceAgeMinutes` | Age of a timed, confirmed report at the local cutoff. |
| `incidents` | First observation of each closure or hold absent from the hourly comparison. Repeated samples count once. |

For the 30 benchmark resorts, the audit compares **every** sample with the last sample available at minute 23 of the hour.
It skips the comparison if the hourly sample is missing or more than 15 minutes old at minute 23.
For a lift on hold, the audit uses the latest hold time (`heldAt`). An older update for another lift cannot hide that hold.
Older journals use the inventory time (`asOf`) when they lack a separate hold time.
An hourly check can detect an interruption later. Neither schedule can detect a change that the source omitted.
Compare slower feeds with earlier hourly records. Check incidents against dated operator bulletins before you change the schedule.

The [request policy](scripts/request-policy.ts) serializes requests within each provider group.
HTML requests start at least five seconds apart. The collector stores rate limits and failures between runs.
HTTP 401, HTTP 403 and recognized access-denial pages suspend the endpoint.
For Open-Meteo and SNOTEL, the suspension also applies to other coordinates and dates on that endpoint.
Check the source and its access rules before you clear a suspension.
HTTP 429 or a `Retry-After` error delays the provider group. The collector keeps deferred requests due until the next permitted check.
Vail Resorts and Fernie each supply two pages. The collector tracks each page separately and retries only the deferred request.
A cached page cannot count as a successful poll. A 304 response preserves the observation time.
The collector stores validated measurements and validators. It does not retain HTML responses.
The [forecast limit](https://open-meteo.com/en/pricing) applies to [individual locations](https://github.com/open-meteo/open-meteo/issues/1295).
Budget 250 locations per rolling minute, 5,000 per hour and 10,000 per day, including failed requests.
A scheduled cold start splits the 610 points across at least three ticks. A manual full refresh can take several minutes.

### Conditions publication

The local preview reads `.cache/ski-status/`. Use `VITE_SKI_CONDITIONS_LOCAL=0` to preview hosted reports.
Use `npm run ski:status` before opening the personal map. The hosted collector excludes Red Lodge, OnTheSnow and Vail page data.
When the hosted reader removes a personal bulletin, it discards the bulletin's status, counts and snow summary.
It keeps independent terrain and SNOTEL readings with their own sources and times. Other eligible providers and forecasts remain available.
The [Loveland report](https://skiloveland.com/snow-report/) needs a dated heading and consistent lift, trail and acreage counts.
The comma before the year is optional. Use the local bulletin time only for the daily report.
If all three open counts fall to zero, withdraw the previous skiing confirmation. Keep the status unknown until the operator confirms a closure.

The collector processes reports before forecasts. It keeps a new hosted catalog in draft until both checks pass.

1. Accept at least one resort summary. Station, terrain and regional results cannot pass this check.
2. Meet both [forecast coverage thresholds](#forecast-coverage-checks) with current data.

The active catalog stays available during this transition. The draft keeps the summary result across forecast batches.
If the forecast write fails, the next tick can retry it. Each request still counts against the budget.
A delayed station reading cannot replace a newer observation. A failed update keeps the last valid reading and its original time.
Use `--forecasts` for an explicit forecast refresh. The local collector stores the six-hour schedule and request budget on disk.

```bash
npm run ski:status
npm run dev
```

Use a temporary directory to check a full local refresh.

```bash
validation_dir=$(mktemp -d)
time node --import tsx/esm projects/ski-status/scripts/sync-conditions.ts --directory "$validation_dir" --forecasts
```

Check the received report and forecast counts.
Check that `manifest.json` references both snapshots.
Compare the elapsed time with the workflow's 10-minute limit.

Run the verifier after a hosted refresh. It checks both snapshots, their checksums, their age and access from each browser origin.
For a release, run the verifier from the published revision with `--catalog-scope`.
It checks the catalog checksum, the configured forecast locations and the exclusion of reports restricted to official links.
The checksum covers areas, locations, resort bases, peaks and forecast points. It differs from the Git commit ID.
The workflow uses this option for dry runs and publication. The independent health check reports the checksum without requiring a match.
Add `--base-url` to test a full mirror. Use a trailing slash.

```bash
node --import tsx/esm projects/ski-status/scripts/verify-conditions.ts --catalog-scope
```

Use the workflow's `dry_run` input to test public providers with local output. A dry run leaves AWS output untouched.
Before public publication, verify provider terms for storage, display, and CSV export. Deploy readers that accept the new fields before publishing the expanded snapshots. [Hosted rollout plan](../../docs/reviews/2026-12-09-ski-status-live-data-improvement-plan.md#activate-and-monitor-the-live-job)

Open Mammoth Mountain in the resort details. Expand **Snow by location** or **Reported lifts and trails** to inspect the stored observations. Use **Official conditions** to confirm current operations.

Run the three-resort comparison separately. The command writes to `.cache/ski-status-rockies/` by default. The pilot readings are excluded from CSV.

```bash
node --import tsx/esm projects/ski-status/scripts/sync-conditions.ts --rockies-pilot
VITE_SKI_CONDITIONS_LOCAL=rockies npm run dev
```

1. Check all three operators at the end of the morning reporting window for seven ski days.
2. Record the verified ski days and report times.
3. Compare the lift and trail counts with the official reports.
4. Use the archive to review gaps and outages.

The proposed release threshold is a verified status for at least 19 of 21 ski area days.
Verify that the app counts zero stale or undated reports as current. [SkiBig3 reporting window](https://www.skibig3.com/api/), [SkiBig3 terms](https://www.skibig3.com/terms-of-use/), [Norquay terms](https://banffnorquay.com/terms-conditions/)

The collector locks the local directory during a write. If a job leaves `conditions.pid.lock`, check that the process stopped. Then remove the lock file.

The fallback workflow publishes from `main` when `AWS_SKI_STATUS_SYNC_ROLE_ARN` is set and `SKI_STATUS_SCHEDULER` differs from `lambda`. It collects reports hourly and refreshes forecasts every six hours. Report-only runs also refresh missing, expired, or more than eight-hour-old forecasts. Use the workflow's `dry_run` option for a candidate check with a temporary cache and a local HTTP verifier. The scoped role reads and writes the conditions files under `ski-status/`. [Sync workflow](../../.github/workflows/sync-ski-status.yml), [OIDC setup](../../docs/github-actions-oidc.md#enable-ski-status-sync)

The job summary and the `ski-conditions-run` artifact show the poll counts for each provider.
Read `run.byArea[areaId]` for the resort, station, terrain, snow, forecast and summit checks that apply to that area.
The `resort` entry identifies the selected daily report. For two sources, check `operator` or `regional` for the other result.
Each check gives the provider, poll result, retention flag, freshness and available source times.
A failed request has a failure category. For a schema error, check the field path when available.
Keep upstream response text and request parameters out of job logs. A cached forecast required no request.
For changed counts at the same source time, check `sameClockConflict` and the prior confirmation in `lastConfirmed`.
Use `--diagnostics path.json` to save the catalog checksum and poll results locally.
If all polls fail, check `run.byArea` for the cause. A failed publication has no `publishedAt` value.
Use `run.checkedAt` for reports and `run.forecastsCheckedAt` for a separate forecast pass.
An unchanged observation keeps its retrieval time. The collector still counts the accepted response.
The snapshot keeps its checksum only when all its records stay unchanged.

The workflow checks resort polls after the collector publishes the snapshots.
The resort summary count excludes state association reports, regional reports, forecasts, snow stations and terrain inventories.
Check the SNOLIO row and, in personal mode, the OnTheSnow row for regional failures. An accepted row can be stale or inconclusive.
Open Data Hub has separate rows for resort summaries and named terrain.
A lift change updates the terrain record. It does not refresh the summary time.
A summary change leaves the time of an unchanged inventory intact.
A saved inventory or station reading alone does not count as a retained resort summary.
An earlier summary can stay current during a failed poll. Check the accepted count and the current count separately.
The check fails if no resort poll succeeds.
The workflow can report both a poll failure and a failure to verify the published files.

#### Forecast coverage checks

The hosted verifier requires fresh forecasts for at least 298 of 594 configured locations.
At least 207 of the 413 base and pilot locations must also have fresh forecasts.
Missing locations count against coverage. Area estimates cannot replace missing base forecasts.
Use `--catalog-scope` to check the candidate catalog revision and both thresholds on a temporary server.
A separate check runs at minute 53 UTC. It warns after 90 minutes without publication.
It fails when the manifest is more than three hours old or base forecast coverage falls below the required level.
Run the same command from a monitor outside GitHub Actions to detect a missed schedule.

```bash
node --import tsx/esm projects/ski-status/scripts/verify-conditions.ts
```

The collector saves immutable snapshots and a copy of the previous manifest before it replaces `manifest.json`.
The collector uses the S3 entity tag (ETag) to check for a concurrent update. If the ETag changes, retry with the current manifest. [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)

Each snapshot file name contains its SHA-256 checksum.
A visible tab checks the manifest each minute and on return to the foreground.
The map downloads a compact lift overview. A mountain preview or the resort details request named trails.
The reader verifies each changed file. It loads the full snapshot if the overview fails.
The app and collector accept up to 64 KiB for a manifest and 8 MiB for a snapshot.
The collector reads one extra byte to detect a larger file. It requests that range from S3. [S3 byte ranges](https://docs.aws.amazon.com/cli/latest/reference/s3api/get-object.html)
An invalid active manifest or snapshot stops a partial refresh. Restore the last verified files before you retry.
The app rejects a manifest older than its last verified publication. A changed snapshot requires a new publication time.
If a file check fails, the app uses its last verified snapshot. It uses bundled data before the first valid download.

The collector keeps the previous data when a provider request fails. A current operations report takes priority over an expired update.
A newer update from the same operator can withdraw a status. It needs a verified time or updated counts for the same verified ski day.
The app marks a report stale after the local ski day. Named terrain can update separately.
For timed terrain from the same source and license, the last retrieval sets the list of lifts and runs.
Each item in that list uses its latest timed observation across the two reports.
`recentReports` counts reports with a known status for the current ski day. `reports` also counts earlier or unverified reports.
`forecasts` counts records that the app can show at the time of collection.

Only older runs can have public entries under `history/YYYY-MM-DD/`.
Use the `ski-conditions-run` artifact for GitHub Actions diagnostics. The scheduled collector keeps its journal private.
Use the active manifest to identify the last successful publication.

#### AWS collector rollout

The [Terraform module](../../infra/ski-collector.tf) defaults to `ski_collector_mode = "off"`.
The current GitHub publisher remains available until the switch. Do not run two hosted writers.

1. Build the Node.js 24 archive with `npm run ski:bundle`. The output is `.cache/ski-collector/collector.zip`.
   Rebuild it after each code or catalog change. Run `terraform -chdir=infra validate` and the mocked Terraform tests.
2. Use `trial` for a private AWS trial if a local trial is impractical. Stop the local trial first.
   The Lambda role can read and write the private bucket only. It has one reserved execution slot.
   Both AWS modes use hosted sources and the same activation checks. The audit records `scope: hosted` in both modes.
   CloudWatch uses the deployment mode, `trial` or `hosted`, to separate the metrics.
   The function writes private snapshots under `trial/` and state under `collector/trial/`.
   Set `ski_collector_paused = true` to pause collection and keep the bucket. Do not destroy a populated bucket to pause a job.
3. Check the [daily coverage](#daily-coverage) results. Keep the hosted switch on hold while fewer than 15 priority resorts have a source.
   Confirm at least 15 current hosted statuses at 11 a.m. on seven complete days.
   Investigate missed closures and holds, denied requests and stale observations.
4. Before cutover, set the GitHub variable `SKI_STATUS_SCHEDULER` to `lambda` and let any active hourly publication finish.
   Configure `SKI_STATUS_STATE_BUCKET` and `AWS_SKI_COVERAGE_ROLE_ARN` with the Terraform outputs `ski_private_bucket` and `ski_coverage_role_arn`.
   The coverage role can read dated diagnostic files only. The separate public verifier continues to run.
5. Review the Terraform plan for `hosted` before applying it. This mode uses `collector/hosted/` for private state.
   The public bucket receives only verified snapshots, overview indexes and manifests. Inspect the first publication and run the catalog verifier.
   Check the heartbeat, failure and current-report alarms. Each private day folder expires after 30 days.
6. To return to the hourly publisher, pause the Lambda schedule. Wait for the last invocation to finish.
   Clear `SKI_STATUS_SCHEDULER`. Verify the next hourly publication and the forecast age.

The legacy hourly job uses an ephemeral runner. Its local journal expires with the job.
Persistent provider cooldowns require the shared scheduled collector or a retained local cache.
Keep one writer for each request budget. Two independent machines cannot share a local rate limit.

#### Restore a previous manifest

1. Read the active `manifest.json` from S3.
2. Record its ETag.
3. Get the file that `previousManifest` names.
4. Compare its SHA-256 checksum with its file name.
5. Check the restored sources against the hosted policy, including nested terrain and snow. Set the recovered manifest's `updatedAt` to a UTC time after the active value.
6. Set a cache lifetime of 60 seconds in the upload request.
7. Upload it to `ski-status/manifest.json` with the recorded ETag in `--if-match`.
8. Check the restored snapshot links on the data site.
9. Check the report dates in the app.

If the upload conflicts, start again with the current manifest.
After a restore or writer change, the collector compares the active manifest checksum with the private journal.
If they differ, it rebuilds observations and forecast schedules from the verified snapshots and clears old HTTP validators.
It keeps request limits, cooldowns and access suspensions.

## Release checks

Use the [task list](TODO.md) to track remaining work. Verify the changes before each release.

| Work | Acceptance check |
| --- | --- |
| Ski assets | Build from the HTTPS mirror. Run the release validator on the hosted preview. Check the revision and `previewJobId` in the report. Confirm that `skiTerrainRanges` is greater than zero. The validator checks the checksum, byte range responses, visibility, pointer access and Escape dismissal for both Heavenly terrain previews. [Release validator](../../docs/release-validation.md), [PMTiles delivery](https://docs.protomaps.com/pmtiles/cloud-storage) |
| Pass products | Test shared days, reservations, access requirements, excluded products, blackout dates, and discounts. Match each included partner. Record exceptions. |
| Resort controls | Delay the camera download on a phone. When **Cameras** appears, tap the original position of **Getting there**. Check that the road details open. |
| Discovery | Open a resort's report from **Results** on a phone. Pan the map. Check the results before and after **Search this area**. Test Back and Forward. Open a shared view at a different width. Check keyboard focus. Check the map position after a retry. |
| Snow history | Check October through May in the north and April through November in the south. Check today's marker inside and outside each range. Test the month selection with a mouse, keyboard and touch. Check both measurements and the typical season. Verify the source links. Check the details at 320 pixels wide. |
| Rockies publication | Before you enable the Rockies feed, compare its snapshots with the operator pages for seven ski days. Check the local ski-day cutoff, missing reports, closures, and partial openings. [Pilot](#conditions-publication) |
| First release | Verify the source and eligibility of each area. Check links. Verify the source and time of each report. Publish counts of recent reports and coverage by field. |

Check the hosted preview and sync results before release. [Hosted checks](../../docs/reviews/2026-11-21-ski-status-engineering-review.md#hosted-checks)

## Driving access

### Access routes and webcams

Camera pins use the [seasonal access records](research/resort-access-2026-27.json) and the [local lift and lodge geometry](../../src/features/ski-status/resortCameraMap.ts).
For each reviewed camera, record a `position` with `site`, `source`, `checkedOn` and a single `anchor`.
Use a named lift and its `upper` or `lower` terminal, the resort lodge, or verified longitude and latitude. A named anchor gives an approximate location.
Only add a clockwise bearing in degrees from true north when a source identifies a direction or a target. Document how it was derived in `note`.
The viewing arrow indicates direction only. Its width does not describe the camera’s optics.

Where a record lacks a reviewed anchor, the app can match a named terminal or lodge from its location or title.
For a camera with a lift name and height, the lift must be unique and exactly one terminal must be within 10 m of the published height.
A scene description or height alone cannot place a camera. Check the operator’s location, the actual view and nearby mapped features.
Use published station coordinates when a named snow camera matches a documented station. When only a sector can be established, mark the position `areaOnly: true` and record the reference in `note`.
The map shows a dashed icon for these areas and omits the leader and direction. Every in-app feed must resolve to its own map entry. [Camera map tests](../../src/test/skiCameraMap.test.ts)

The December 23 local review found 1,544 mapped viewpoints across 285 ski areas. Of those, 532 have directions and 23 open an external viewer.
All 1,521 in-app views at 284 ski areas have map entries. Of these, 525 have directions and 380 show only an approximate area.
The local total includes 563 embedded video players, ten direct HLS streams, four continuous Motion JPEG streams, 612 snapshot-only views, 293 interactive panoramas and 39 fixed photo viewers.
Snapshots are available for 264 embedded video players, three HLS streams, 286 panoramas and 35 photo viewers.
Of the 1,521 in-app listings, 1,200 have still previews, 11 can start muted video or Motion JPEG on hover and 310 open a player on selection without a hover image.
Counts refer to listings. The six Saint-Martin-de-Belleville listings share feeds with Les Menuires. For example, Manning Park’s alpine and Nordic listings share the Pinewoods camera.
For these paired views, hover or focus shows the still. Selecting the camera opens the player with a **Show snapshot** option.
When cameras cluster around a base, the map searches for space above, below and beside the group. If nearby placements fail, the map looks for the nearest clear space for a smaller photo before showing text alone.
Those counts describe supported formats. Playback and capture times can change.

At [Mammoth](https://www.mammothmountain.com/on-the-mountain/mammoth-webcam), nine YouTube previews use the matching broadcast ID. For The Village, use the [operator’s stage image](https://media.mammothresorts.com/mmsa/mammoth/cams/Default.html) because the YouTube poster shows a summer scene. [Main Lodge](https://www.mammothmountain.com/on-the-mountain/mammoth-webcam/main-lodge) showed a maintenance notice on December 23. Recheck the player and preview together when service resumes. A pin without a preview shows the operator availability note when one exists.

[Stranda](https://www.strandafjellet.no/no/webkamera) has three Motion JPEG feeds and two CamStreamer players. Recheck the paired YouTube preview IDs after a broadcast restarts. [Portes du Soleil](https://www.portesdusoleil.com/live/) combines 15 Skaping, 18 Webcam HD and five Roundshot views. Touring cameras and panoramas have no fixed direction. The four Feratel FlyingCam tours are recordings.

On localhost and 127.0.0.1, the seven [Yongpyong](https://www.yongpyong.co.kr/kor/guide/realTimeNews/ypResortWebcam.do) pins start muted video after a short hover or focus. [Snowriver](https://www.snowriver.com/mountain-info/our-webcams) shows a still for each of its three cameras until selection. If the stream fails, the still remains available. Use **Reconnect** to try again. Switching cameras, hiding the tab or closing the viewer releases the stream. The player loads HLS.js on demand. Only the reviewed playlists are eligible. Other hosts link to the operator.

[Homewood](https://skihomewood.com/webcams/) pairs its Big Blue viewer with its own preview. [Rusutsu](https://rusutsu.com/en/live-mountain-cams/) publishes the Mt. Isola snow stake. [Kaunertal](https://www.kaunertaler-gletscher.at/en/kaunertal-glacier/webcam-gletscher.html) has players at Karlesjoch and the Glacier Centre. In the [4 Vallées](https://verbier4vallees.ch/en/useful-information/webcams), Verbier and Nendaz have 11 interactive panoramas plus a village broadcast. The fixed bearings at [Takasu](https://www.takasu.gr.jp/condition/), [Camp Fortune](https://campfortune.com/fr/webcam/), Yongpyong and Black River Basin are estimates from mapped slopes and landmarks.

At [3 Zinnen](https://www.dreizinnen.com/en/webcams), [Alta Badia](https://www.altabadia.org/it/webcam-alta-badia-live), [Cervino](https://www.cervinia.it/webcam) and [Kappl and See](https://www.kappl-see.com/en/live-info/webcams), 27 Feratel players have still previews. The player can show a recorded sweep or a nighttime panorama. Check the time printed on the image. The two Foto-Webcam views near Sexten and the Gurschen north camera at Andermatt have fixed headings.
At [Hotham](https://www.mthotham.com.au/mountain/conditions/snow-cams), select the summit for the interactive panorama. Whiskey Flat shows a daylight frame. The Heights link opens the operator’s page while its image is stale.

The [Campiglio ski area](https://www.ski.it/it/live/webcam-livecam-campiglio-pinzolo-folgarida) has 28 in-app views across Folgarida-Marilleva, Madonna di Campiglio and Pinzolo. At Monte Vigo, choose the panorama to look around or the Val Panciana still for a fixed view. Fortini Lab opens on the operator site because the viewer rejected local embedding.
At [Val di Fassa](https://www.fassa.com/it/meteo-e-webcam/webcam), eight headings point toward named landmarks. These are estimates. At [Milez](https://live.andermatt-sedrun-disentis.ch/webcams/oberalppass-dieni), the operator specifies west. Panoramas have no fixed direction.
The [Chamonix gallery](https://www.chamonix.com/webcams) supplies dated previews for Plateau de Lognan, Argentière, Prarion and Les Houches. The [Swiss galleries](https://www.andermatt-sedrun-disentis.ch/en/stories/webcams) include six Roundshot panoramas in Andermatt–Sedrun and Disentis. [Corvatsch and Diavolezza](https://www.corvatsch-diavolezza.ch/en/news-1/live-webcams) add four Feratel players and two restaurant cameras.

[Perisher](https://www.perisher.com.au/reports-cams/cams) has twelve snapshots and a Blue Cow stream. [Mt Buller](https://www.mtbuller.com.au/winter/weather/web-cams) includes west-facing views of Bourke Street and Skyline.
[Mt Hood Skibowl](https://skibowl.com/winter-condition-and-lift-status/) opens the Upper Bowl stream on selection. The east base still opens on the operator site.
At [Tsugaike](https://www.tsugaike.gr.jp/livecamera), select one of the four SKIDAY cameras for a time-stamped photo. These viewers have no separate hover image.
[Megève](https://www.megeve-tourisme.fr/informations-pratiques/infos-live/webcams/) includes two different Rochebrune panoramas. [Les 7 Laux](https://www.les7laux.com/hiver/ski-alpin-nordique-autres-glisses/ski/webcams/) covers Prapoutel, Pipay and Le Pleynet.

[Val Gardena](https://www.valgardena.it/it/webcam/) pairs nine Panomax and five PanoCloud players with stills. The two fixed PanoCloud views use the player compass for orientation.
[Lech Zürs](https://www.lechzuers.com/de/live-infos/webcams) and [St. Anton](https://www.stantonamarlberg.com/en/webcams) include fixed Foto-Webcam views with published bearings. Panoramas that can rotate have no single heading.
At [Grandvalira](https://www.grandvalira.com/es/estacion/webcams), Pas de la Casa looks uphill from the base. Feratel stills can show the last daylight image. Check the image time before judging current conditions.
[Silver Mountain](https://silvermt.com/webcams/) opens the KREM Kellogg Peak video on selection. Its player has no reliable hover image.

The [viewer](../../src/features/ski-status/resortCameras.ts) recognizes [YouTube](https://support.google.com/youtube/answer/171780?hl=en),
[Brownrice](https://support.brownrice.com/content/6/225/en/what-is-the-embed-code-for-my-webcam.html), CamStreamer, Ozolio, IPCamLive, Angelcam and RTSP.ME players at [Burke](https://www.skiburke.com/webcams) and [Massif du Sud](https://massifdusud.net/fr/webcams).
[Banff Sunshine](https://www.skibanff.com/webcams) supplies stills for Goat’s Eye Base and Standish and Strawberry. [Mont Orford](https://montorford.com/fr-ca/hiver/services/cameras/) and [Sovereign Lake](https://sovereignlake.com/conditions/webcam/) pair each IPCamLive preview with its player by alias. Orford’s base preview depends on broadcast hours.
[Kimberley Nordic](https://www.kimberleynordic.org/webcams) opens two Nest players on selection. [Caledonia Nordic](https://caledonianordic.com/webcam-gallery/) labels the lodge view west and the technical building view east.
[Red Lodge](https://www.redlodgemountain.com/webcam/) looks down Turnpike from Midway. The northeast heading follows the mapped run. [Waterville Valley](https://www.waterville.com/cams) shows the western slopes from its base lodge and [Snowbird](https://www.snowbird.com/the-mountain/webcams/little-cloud/) shows Little Cloud.
[Spirit Mountain](https://spiritmt.com/live-cam/) uses the ResortCams poster on hover and its player on selection. [Crystal Ridge](https://crystalridge.com/mountain-info/snow-report#webcams) uses four camera thumbnails.
Ozolio previews use the poster for the validated player ID. Burke’s temporary poster addresses stay inside its players.
[Baldy Mountain](https://baldyresort.com/baldy-weather-cams/) pairs IPCamLive players and stills. [Lost Trail](https://losttrail.com/snow-report/) and [Showdown](https://www.showdownmontana.com/mountain-cams) open Nest videos on selection. [Eaglecrest](https://skieaglecrest.com/conditions/) shows five Ptarmigan images. Only the two identifiable lift line views have headings.
[Willamette Pass](https://www.willamettepass.ski/weather-conditions-webcams/webcams/) and [Levi](https://www.levi.fi/en/ski/cameras/) use the current broadcast ID for each live player and its preview. [Sundance](https://www.sundanceresort.com/webcams/) has a Mandan Summit snapshot and a local HDRelay player.
[Grouse Mountain](https://www.grousemountain.com/web-cams?mobile=0) has a peak panorama, a chalet camera and two Skaping live views. [Ruka](https://www.ruka.fi/en/webcams) and [Pyhä](https://www.pyha.fi/en/webcameras) use the [reviewed PanoCloud pairs](../../shared/skiCameraPairs.ts). Their fixed views use the published compass offset. Panoramas have no single bearing.
[Stöten](https://www.stoten.se/webbkameror/) offers two videos and three stills. [Norefjell](https://www.norefjell.com/en/skislopes) labels the station and view number for each of its 18 images. [Oberstdorf Kleinwalsertal](https://www.ok-bergbahnen.com/en/info-service/webcams-wetter/) includes eight Panomax panoramas and two Foto-Webcam stills with published bearings.
Panomax, Roundshot and Skaping panoramas use individually reviewed viewer addresses. [Zermatt](https://www.matterhornparadise.ch/en/information/webcams) uses a small Roundshot thumbnail on hover. **Show snapshot** requests the larger image for that camera.
[Saalbach](https://www.saalbach.com/en/live-info/livecams?affiliate=1) and [SkiWelt](https://www.skiwelt.at/en/webcams-in-winter.html) pair each Panomax player with the reduced still from its camera ID. [Schmittenhöhe](https://www.schmitten.at/de/Service/Webcams) pairs each Live Panorama video with the image listed beside it.
Feratel stills at Schmittenhöhe, SkiWelt and [Kitzbühel](https://starjack.kitzski.at/de/aktuelle-info/webcams.html) can retain the last daylight image. [Kvitfjell](https://www.alpinco.com/no/kvitfjell/snorapport) and [Hafjell](https://www.alpinco.com/no/hafjell/webkamera) label numbered views at the same station separately. Hafjell’s live broadcast switches scenes. A YouTube live preview must match the camera’s broadcast ID.
The [Skaping catalog](../../shared/skiSkapingCameras.ts) lists the reviewed cameras at Bromont, Mont Édouard, Mont Rigaud, Mont Blanc, [Cypress Mountain](https://www.cypressmountain.com/mountain-report), [Ski Saint-Bruno](https://skisaintbruno.ca/conditions-de-glisse/#webcams), [Mt. Norquay](https://banffnorquay.com/webcam/) and [Val-d’Irène](https://www.skaping.com/tourisme-gaspesie/parc-regional-val-irene).
The collector checks the gallery and image path before it saves a dated frame identifier.
The viewer uses the 360-pixel-high version on hover and the large version for **Show snapshot**. Select the camera to open the panorama or photo viewer.
If the index is missing or at least 30 minutes old, the camera still opens on selection.
[Sugar Bowl](https://www.sugarbowl.com/webcams) changes the filename of the Mt. Disney East Face image with each capture.
The [collector](../../shared/skiSugarBowlCamera.ts) saves the capture identifier from the reviewed image folder. The viewer uses the same 30-minute index limit.
[Sun Peaks](https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/rustys-snow-cam) publishes a new pair of dated images for each Rusty the Fox capture.
The [collector](scripts/driving-parsers.ts) checks both paths and the capture time. The viewer uses the 960-pixel version on hover and 1,920 pixels on selection. The collector skips captures at least 30 minutes old. The viewer applies the same limit to the index.
[Cherry Peak](https://www.skiutah.com/members/cherry) labels the summit view west and the snow stake south. The map uses Ski Utah’s `_ts` refresh parameter. [Arctic Valley](https://arcticvalley.org/conditions/) describes the lodge view as east.
[Blue Knob](https://blueknob.com/trail-map-conditions/) opens its IPCamLive player on selection. [Sierra-at-Tahoe](https://sierraattahoe.com/live-cams/) shows the summit image and matches three live thumbnails to their YouTube players.
[Alyeska](https://www.alyeskaresort.com/webcams/) has a Glacier Bowl panorama and 13 other views that can retain the last daylight image overnight.
[Brian Head](https://www.brianhead.com/weather-conditions-webcams/webcams/) lists elevations for all four HDRelay snapshots.
On `localhost` and `127.0.0.1`, six [Grand Targhee](https://www.grandtarghee.com/mountain/reports-hours/webcams) views use SeeJH players
and two [Bretton Woods](https://www.brettonwoods.com/live-cam-forecast/) views use EarthCam. Other hosts link to those galleries.
[Big Powderhorn](https://bigpowderhorn.net/webcams/) pairs each base, Double Barrel and summit preview with its own Twitch channel. The local player uses the actual loopback hostname. Other hosts show the snapshot.
[Sunlight](https://sunlightmtn.com/explore/mountain-status/) and [Pajarito](https://www.pajarito.ski/weather-conditions-webcams/webcams/) pair snapshots with video.
[Gunstock](https://www.gunstock.com/discover/webcams/) uses fixed-size WetMet players that scale to the dialog. [Cooper](https://www.skicooper.com/weather-webcams/) and [Skibowl West](https://skibowl.com/winter-condition-and-lift-status/) open their players on selection.
[Jay Peak](https://jaypeakresort.com/todayatjay) and [Granite Peak](https://www.skigranitepeak.com/mountain-info/live-web-cams) show HDRelay snapshots. [Shames](https://mymountaincoop.ca/shames-mountain/our-mountain/snow-report/) supplies two timestamped images.
[Powder Mountain](https://powdermountain.com/conditions#webcams) includes its stake and SR-158 at mile 11.62. Check Village Base on the resort page until the image advances.
The [Eldora gallery](https://www.eldora.com/the-mountain/current-conditions/webcams/) supplies three public HDRelay posters. Local selection uses the matching camera and profile to open the player. Other hosts show the poster.
The [Santiam Pass Ski Patrol gallery](https://santiampsp.org/wx/weather4.htm) supplies camera elevations and directions at Hoodoo. Some views pause after dark. Check the frame timestamp.
[Monterosa 2000](https://www.monterosa2000.it/webcam.php) publishes 21 Alagna views. [Pejo](https://www.skipejo.it/en/webcam/) publishes three panoramas and eight fixed crops of two of them. The crops share the coordinates of the panorama. Nine Alagna and Pejo directions are estimated from the named targets and lift lines. A panorama with a movable view has no single heading.
The [4 Vallées gallery](https://verbier4vallees.ch/en/useful-information/webcams) also covers La Tzoumaz, Savoleyres and the three Thyon views. Select a panorama to look around or use **Show snapshot** for a still.
At [Alpe Lusia](https://www.alpelusia.it/en/winter/webcams) and [San Martino](https://www.sanmartino.com/it/piste-impianti-live-info/webcams), 46 VRealCam close-ups open on the scene in the preview. Each bearing combines the [station heading](https://vrealcam.com/c/index.json) and the [crop pan](https://vrealcam.com/c/alpe-lusia/meta.json). The player opens with the published tilt and horizontal field of view. Three Bellamonte photos use the operator’s Panomax presets. Whole panoramas have no fixed arrow. A station can contribute several views.
[Glenshee](https://www.ski-glenshee.co.uk/Webcam) has an interactive panorama. [Glencoe](https://www.glencoemountain.co.uk/webcams/) has 12 daylight images from [Winterhighland](https://www.winterhighland.info/cams/glencoe/). The summit and Coire Pollach views link to the operator pending fresh pictures. The [Les Menuires](https://lesmenuires.com/fr/webcams) gallery combines Roundshot and Skaping. For the single-size Skaping previews, the collector checks the exact gallery, camera and folder before publishing the frame time. The Galtür and Steinplatte FlyingCam players show recorded tours.

[Alpe Cimbra](https://www.alpecimbra.it/en/homepage/webcam/9-0.html) has two panoramas and seven SkylineWebcams previews. The play symbol is part of each preview image. In the viewer, select the image to open the matching broadcast in a new tab. The Fondo Grande arrow points up Salizzona.
The local [Rusutsu](https://rusutsu.com/en/live-mountain-cams/) viewer matches the three winter captions to their Powdercam lens IDs. The collector saves the current frame suffix, which the browser uses only when previewing or opening a camera. The summer captions reuse two of those lenses for different scenes. They link to the resort. Night images can be dark.
For [Big White](https://www.bigwhite.com/mountain-conditions/webcams), the driving collector reads the gallery on each run and saves only the current frame numbers for matching camera panels.
The viewer looks up those numbers on demand even when Driving is off. Missing frames and indexes aged 30 minutes or more fall back to the operator page.
The local viewer supports six [Copper Mountain](https://www.coppercolorado.com/the-mountain/webcams/) snapshots, four Seven Springs snapshots and the [Winter Park town camera](https://www.wplodging.com/roof-cam).
Other hosts link to the resort gallery. Check the [operator terms](https://www.powdr.com/terms/) before public reuse.
[Keystone](https://www.keystoneresort.com/the-mountain/mountain-conditions/mountain-cams.aspx) and [Breckenridge](https://www.breckenridge.com/the-mountain/mountain-conditions/mountain-cams.aspx) show their snow stakes and eight Brownrice preview images on loopback. The players remain available on other hosts.
[Whitecap](https://whitecapresort.com/) supplies a continuous JPEG stream.
On a local host, hover over the marker or focus it to see the preview.
Only a visible preview with room for the image starts the stream. Selecting the camera opens the full viewer.
Closing the view or hiding the tab stops the stream. Other hosts link to the resort.
Keep signed video links out of the catalog.
Use the operator’s stable embed URL when a live video ID can change. The provider serves the player or image directly to the browser.
Follow the [camera policy procedure](../../docs/release-validation.md#camera-policy) for public sources.
Check each new image path in a browser. Check redirects and cache behavior.
Mark a known stale or removed feed `externalOnly` with a dated `availability` note so the viewer offers the resort page instead.
Keep evidence about embedding and independent redistribution in the research record. No webcam media is archived.

Collect winter road approaches during each resort review. Put the roads and named mountain passes in travel order.
Record the winter entrance, parking rules, and official road status links. [Road approach procedure](.agents/skills/ski-status-data-quality/SKILL.md#road-approaches)

Run `npx --no-install vitest run src/test/skiStatusRoadApproaches.test.ts` after a road data change. The test checks catalog IDs, route records, sources, and pass references. [Road data checks](../../src/test/skiStatusRoadApproaches.test.ts)
The research file has 716 approaches for 349 areas and 55 named passes. [Road approach records](research/road-approaches.json)

Use the rollout plan for the next corridor checks. [Driving access rollout](driving-map-plan.md)

### Driving data and coverage

The app combines the research records with reviewed corridors. The map shows each named pass once.
The catalog has 14 mapped entrances at seven resorts in Washington, British Columbia, Utah, Oregon, and California.
Each entrance has an operator source and a check date. Its connector joins the signed junction to the entrance.
Each connector lists its OpenStreetMap way IDs. [Entrance catalog](data/driving-corridors.json), [OpenStreetMap credit and license](https://www.openstreetmap.org/copyright)

Use the operator's parking link for fees, reservations, accessible parking, drop-offs, and shuttles.
Enter origin coordinates under **Straight-line distance**. The app measures the distance to the selected entrance on the device.

Hover a square road camera for a snapshot. Select it to keep the image open. Where cameras share a location, use the selector to change views.
Keyboard users can choose a camera from **Layers → Driving features in view**. In the route list, use **Road cameras → Show image**.
The trip comparison offers **Show image** for the nearest eligible view on the selected approach. At equal distances, it prefers a current preview with a known heading.
The route list shows up to eight cameras within 35 km of the destination on the named approach roads. A camera can be available even when the approach has no live reports.
If none match, **Nearby cameras on other roads** lists alternatives within the same radius. Areas without a recorded approach use **Nearby road cameras**.
**Compare** loads the road and camera feeds for the selected resorts. The **Driving** map layer requests all providers.
The browser requests an image only for a preview or an open camera.
The hosted map requires a reviewed image address and a capture time within the past hour.
If the image is unavailable, open the agency link.

On `localhost` and `127.0.0.1`, some agencies supply images without a capture time.
Check the timestamp on the image. The inventory check time applies only to the camera list.
The app requests a new image each minute for cameras that keep the same address.
The app does not archive camera images.

| Feed | Coverage |
| --- | --- |
| Land Tirol | The [state map](https://verkehrsinformation.tirol.gv.at/web/html/wc.html) lists regional and ASFINAG cameras. Use the [directory](https://verkehrsinformation.tirol.gv.at/verkehrsinformation/src/webcam.php) coordinates and the destination for each lens. Keep named destinations separate from compass bearings. Local previews use reviewed image paths. The hosted map and unavailable images link to the agency. |
| Traffic Scotland | [Camera map](https://www.traffic.gov.scot/traffic-cameras) and [station coordinates](https://www.traffic.gov.scot/tsis/cameras) cover A82, A9, A90 and other trunk roads. Match the published lens caption to both station and image IDs. On loopback, the dev server extracts only the selected JPEG from a [station page](https://www.traffic.gov.scot/tsis/camerahtml?sid=100) when a preview opens. [Updates](https://www.traffic.gov.scot/traffic-cameras-faq) can take 20 minutes. Missing frames and outage notices retain the agency link. |
| Snowgate Cameras | [The camera operator](https://www.snowgatecameras.co.uk/) names the sightlines. The [agency gate map](https://www.traffic.gov.scot/tsis/snowgates) supplies the locations for the A93 gates at Braemar and Spittal of Glenshee and the A939 gate at Cock Bridge. A failed image gets one retry if the preview stays open. Check the operator for road closures. |
| ND Roads | [North Dakota](https://travel.dot.nd.gov/) publishes [camera positions and views](https://travelfiles.dot.nd.gov/geojson/cameras/cameras.json) along I-29, I-94, US 2 and other routes. Pavement close-ups and conflicting labels have no compass arrow. |
| GoKY | [Kentucky’s traffic map](https://goky.ky.gov/) combines TRIMARC highway cameras and Lexington intersection images. Only single compass directions from the highway inventory get arrows. The four views in a Lexington image share one pin. |
| INDOT TrafficWise | [Indiana cameras](https://511in.org/list/cameras) include I-64 near Birdseye, I-65, I-69, I-70 and the I-80/94 corridor. Each reviewed compass label is tied to the station and the camera number printed in the image URL. |
| KanDrive | [Kansas and Kansas City cameras](https://www.kandrive.gov/list/cameras) include I-70 through Topeka and the Kansas City approaches. Use a heading only when the title and image filename agree. |
| Alaska 511 | [Intersection cameras](https://511.alaska.gov/list/cameras) supplement the weather stations around Anchorage and Fairbanks. The menu distinguishes pavement and approach views. Weather stations and electronic signs are excluded from this second inventory. |
| PEI 511 | [Prince Edward Island cameras](https://511.gov.pe.ca/list/cameras) cover Routes 1, 2, 3 and 4, Hillsborough Bridge and Caledonia. Six have published orientation labels. |
| 511 Yukon | [Yukon highway cameras](https://511yukon.ca/list/cameras) include the Alaska Highway near Whitehorse, the Klondike routes and the Dempster Highway. |
| Mass511 | [Massachusetts cameras](https://mass511.com/list/cameras) include I-90 in the Berkshires. Use the lens heading even when the lane label differs. |
| Iowa 511 | [Iowa cameras](https://www.511ia.org/list/cameras) include US 20 near Manchester. The station menu distinguishes wide and zoomed views in the same direction. |
| Nebraska 511 | [Nebraska cameras](https://www.511.nebraska.gov/list/cameras) include both directions on I-80 at West Kimball. Pavement and intersection images have no compass arrow. |
| Virginia 511 | [Virginia cameras](https://511.vdot.virginia.gov/) include I-64 near the Blue Ridge. The route label describes the carriageway. A thumbnail alone does not establish a viewing direction. |
| CTroads | [Connecticut traffic cameras](https://ctroads.org/cctv) cover I-84, I-91, I-95, US 7 and the Route 9 approach to Powder Ridge. Show the public still even when video requires sign-in. Traffic labels describe the lanes. |
| New Brunswick 511 | [Provincial cameras](https://511.gnb.ca/list/cameras) cover Routes 1, 2, 7, 8, 11 and 16. At Grand Bay-Westfield switch between the north and south views. |
| 511 Nova Scotia | [Provincial cameras](https://511.novascotia.ca/list/cameras) cover Halifax, Highway 104 toward Wentworth and Cape Breton, and the Cabot Trail. |
| 511 Newfoundland and Labrador | [Highway cameras](https://511nl.ca/list/cameras) follow Route 1 to Marble Mountain and Routes 500 and 510 through Labrador. Exclude the two electronic wind signs. |
| Saskatchewan Highway Hotline | [Highway cameras](https://hotline.gov.sk.ca/list/cameras) cover the Trans-Canada and Yellowhead highways, Highway 10 toward Manitoba and Highway 11 between Regina and Saskatoon. |
| Mobilitat Andorra | The [camera directory](https://www.mobilitat.ad/totes-les-cameres) covers the roads to Grandvalira, Pal Arinsal and Ordino Arcalís. The [agency feed](https://app.mobilitat.ad/api/v1/cameras) supplies coordinates and most elevations. All images share a cache token, so previews are local only. Tunnel entrances labeled Nord or Sud do not establish a viewing direction. |
| Fintraffic | [Digitraffic weather cameras](https://www.digitraffic.fi/en/road-traffic/) on routes to Levi, Ruka, Pyhä and other northern destinations. The [collector](scripts/finland-cameras.ts) matches station and preset IDs, translates the view labels and preserves the capture time. Pavement close-ups and views toward a named town stay separate. Only explicit compass labels produce arrows. [Fintraffic / Digitraffic, CC BY 4.0](https://www.digitraffic.fi/en/terms-of-service/) |
| SD511 | [South Dakota cameras](https://www.sd511.org/) on I-29, I-90 from Sioux Falls to the Black Hills, US 85, US 16, US 16A, US 16B, US 18 and SD 79. Only the lens label supplies a viewing direction. Zoom and pavement views are labeled separately. |
| DriveNC | [Western North Carolina cameras](https://www.drivenc.gov/list/cameras) along NC 105, US 321, US 421, US 74, I-26 and I-40, with I-77, I-85 and I-485 connections around Charlotte, US 52 in the Triad and I-40 toward the Triangle. The viewer uses the public still image. Video requires sign-in. Traffic direction does not establish where the lens points. |
| NMRoads | [NMDOT cameras](https://nmroads.com/) cover the approaches to Angel Fire, Bobcat Pass, Santa Fe, Sandia Peak and Apache Summit, plus I-25 to Raton Pass. The [collector](scripts/new-mexico-cameras.ts) checks the capture time for each camera. Traffic lane labels do not establish the direction a lens faces. |
| WSDOT | Public alerts and pass observations for Snoqualmie and Stevens. Additional cameras cover SR 18 over Tiger Mountain, US 2, US 12, US 97, SR 20, SR 410, I-90 across the Columbia Basin, I-405, I-5 and approaches to Mount Baker and Crystal Mountain. Match the [camera directory](https://wsdot.com/Travel/Real-time/Service/api/Camera) by ID and image address. A named view takes priority. Omit a fixed heading for a camera looking both ways. Camera routes also include I-5 between Vancouver and Seattle, the Sea-Tac connections to I-90, SR 525, SR 104 and SR 305 near the ferries, US 101 on the Olympic Peninsula and SR 14 and I-205 near the Columbia River. SR 202 serves the Snoqualmie Valley, SR 28 serves Wenatchee and I-82 connects the Yakima Valley to the White Pass approach. US 195 and SR 26 cover the Pullman approaches. US 12 continues toward Bluewood. The map includes east and west views at the Clinton ferry terminal, SR 203 in the Snoqualmie Valley and US 395 near the Canadian border. [Highway cameras](https://www.wsdot.wa.gov/traffic/api/HighwayCameras/kml.aspx), [Camera use](https://wsdot.wa.gov/about/policies/use-travel-information) |
| DriveBC | Highway 99 events. Cameras cover the Victoria ferry route, the Lower Mainland, the Fraser Valley, the Interior, the Kootenays, the Cariboo and northern approaches along Highways 2, 5, 16, 19, 20, 23, 29, 37, 97 and 113. Additional cameras cover Highways 4, 14, 18 and 28 on Vancouver Island, 101 on the Sunshine Coast and 26, 35, 37A, 52 and 118 in the Interior and north. Elevations use agency metres converted to feet. Images must be at most one hour old. Remote cameras carry a transmission notice. Flagged delays, stale pictures and third-party credits retain the agency link. [Open511 data and license](https://api.open511.gov.bc.ca/help), [Highway camera catalog](https://catalogue.data.gov.bc.ca/dataset/bc-highway-cams) |
| UDOT | [Public cameras](https://www.udottraffic.utah.gov/list/cameras) cover both Cottonwood Canyons, Park City, Ogden, Logan Canyon, the Wasatch Front along I-15, I-215, I-84 and US 89, and the approaches to Brian Head and Eagle Point without a key. The map also covers I-80 across the state, I-15 near St. George, I-70, US 6, US 40 and US 191. A [developer key](https://www.udottraffic.utah.gov/help/endpoint/event) enables [Cottonwood Canyons](https://cottonwoodcanyons.udot.utah.gov/road-information/) events. |
| WYDOT | [Station galleries](https://www.wyoroad.info/Highway/webcameras/all?route=NonInterstateCameras) cover Teton Pass, Jackson, the Bighorns, the Snowy Range and other mountain roads. [I-80 stations](https://www.wyoroad.info/Highway/webcameras/all?route=I80Cameras) cover Evanston to US 189 and Arlington through Laramie to Warren. [Station positions](scripts/wyoming-cameras.ts) approximate the published mileposts on [WYDOT highway lines](https://services3.arcgis.com/HVjI8GKrRtjcQ4Ry/ArcGIS/rest/services/WyDOT_Highways_OpenData/FeatureServer/0). Compass arrows use lens labels. |
| MDOT Mi Drive | [Northern Michigan highway cameras](https://mdotjboss.state.mi.us/MiDrive/map) cover both peninsulas, including I-75, US 131, US 31, US 2 and M-28. The [collector](scripts/michigan-cameras.ts) matches station details to the map by ID, name and coordinates. Where the agency describes the nearest lane, the app labels traffic flow separately and omits the camera arrow. |
| Manitoba 511 | [Public cameras](https://www.manitoba511.ca/list/cameras) cover Highways 1, 2, 5, 10 and 16 in the west, Winnipeg’s Perimeter Highway, Highway 1 toward Kenora and Highway 75 from the US border. Russell West is near the Asessippi approach. Other views cover Highways 6, 10 and 68 north of Winnipeg and around the lakes. The station’s traffic direction does not establish the camera heading. |
| Idaho 511 | [Idaho cameras](https://511.idaho.gov/list/cameras) include I-90 at Lookout Pass, SH-55, the Wood River Valley, Boise, I-84 at Sweetzer Summit, the Pomerelle and Lost Trail approaches, Bear Lake and the Palouse. Additional routes include US 20 and SH 16 near Boise, US 93 and SH 50 around Twin Falls and SH 53 near the Washington border. Pavement images have no compass arrow. Match the station and image IDs to [reviewed camera labels](scripts/idaho-camera-views.ts) for elevations and headings. |
| Montana DOT | Match the [station map](https://www.mdt.mt.gov/travinfo/weather/rwis.xml) to the [camera gallery](https://app.mdt.mt.gov/atms/public/cameras) for western Montana. Show recent images up to an hour old and use each lens label for direction. |
| Nevada 511 | [Lake Tahoe and Mount Rose cameras](https://www.nvroads.com/list/cameras) include Reno and Carson City on I-80, I-580, US 395, SR 431, SR 28, SR 207 and US 50. Other sites cover I-80 through Winnemucca and Elko to Utah, US 50 from Fallon, the Las Vegas approaches to Lee Canyon and I-15 toward Brian Head. The collector reads the bounded directory to catch variants such as I80 and I-80. |
| 511 Alberta | [Highway cameras](https://511.alberta.ca/list/cameras) on approaches to Banff, Lake Louise, Castle and Jasper include Highways 1, 2, 3, 4, 40 and 43 and the Calgary and Edmonton ring roads. The inventory includes the Calgary airport approaches to WinSport, Highways 9 and 2 and the approaches to Fort McMurray on Highways 63 and 881. Additional pairs cover Highways 13, 14, 28 and 36 east of Edmonton and Highways 35, 58 and 88 in the north. Use the agency’s individual view labels. |
| Ontario 511 | [Ontario highway cameras](https://511on.ca/list/cameras) cover the QEW and Toronto approaches to Collingwood, Hockley Valley, Barrie and the Kawarthas, plus the Niagara crossings, Highways 401 and 418 near Durham, the Ottawa Valley and Highways 69 and 144 toward Sudbury. Additional routes include the Windsor and Sarnia approaches via Highways 401 and 402, the Gardiner Expressway, Highway 407, Muskoka, Haliburton and Highways 416 and 417 around Ottawa. Cameras also cover Highway 17 toward Thunder Bay, Highways 540 and 542 on Manitoulin Island, and Highways 406 and 420 near Niagara. Only a single explicit lens heading sets the compass direction. |
| Alaska DOT&PF | [Road Weather Information System](https://roadweather.alaska.gov/) views include Turnagain Pass, Cleary Summit and North Douglas Highway. Match each image to the station, lens and UTC capture minute. Images expire after an hour. |
| 511 Wisconsin | [Wisconsin cameras](https://511wi.gov/list/cameras) near Wausau, Madison, the Baraboo Hills, the Fox Valley, the St. Croix Valley and southeast Wisconsin include the Milwaukee airport and lakeshore approaches to Alpine Valley, I-43 near Green Bay, US 10 and I-94 near Eau Claire. |
| 511PA | [Pennsylvania cameras](https://www.511pa.com/list/cameras) on approaches to the Poconos, Lehigh Valley, Laurel Highlands and Erie. The map includes Philadelphia connections to I-476 via I-76, I-95 and I-276, plus US 202, US 222, US 422 and PA 309. The app can show the agency’s public still when video requires sign-in. It accepts only the exact image URL from the directory. Check current conditions with the agency. The Laurel Ridge camera clock was inaccurate during review. |
| 511NY | [NYSDOT map](https://511ny.org/) stills and video previews cover I-87, I-84, I-684, the Adirondacks, Catskills, Southern Tier, the Thruway connections between Buffalo and Albany, the lower Hudson Valley, the Niagara crossings, Long Island, including NY 25, 25A and 27, and the Queens and Bronx crossings. I-278 and NY 440 extend coverage to Staten Island. |
| Minnesota 511 | [Minnesota map](https://511mn.org/) views along the North Shore, in the Iron Range, on I-35 between Duluth and the Twin Cities, on the Twin Cities ring roads and on routes from Fargo, St. Cloud, Rochester and Mankato. The collector preserves per-image capture times where available. Images over an hour old and 24 unavailable previews link to the agency. Camera labels can refer to a traffic lane. Use only explicit viewing directions. |
| AZ 511 | [Arizona cameras](https://www.az511.gov/list/cameras) on I-17 and I-40 around Flagstaff and on the Prescott and Phoenix approaches via I-10, Loops 101, 202 and 303, US 60 and SR 51, 69, 87 and 89. The network extends to Tucson on I-10, along the lower Colorado River on SR 95 and across northern Arizona on US 89 and US 160. |
| New England 511 | [Vermont, New Hampshire and Maine cameras](https://newengland511.org/list/cameras) include US 4 near Killington, VT 108 near Stowe, VT 22A, VT 5A and VT 102, I-93 and US 3 and 4 in New Hampshire, NH 101 and NH 124 in the south, and I-95, I-295, I-395, US 1 and Routes 6, 9 and 11 in Maine. |
| ODOT TripCheck | [Camera inventory](https://www.tripcheck.com/DynamicReports/Report/Cameras) for Oregon mountain approaches, including both Century Drive views at Mt. Bachelor, Portland and the Coast Range to Mt. Hood, I-5 through the Willamette Valley, I-84 in the Columbia Gorge and near the Idaho border, and the approaches to Santiam and Willamette passes. Coastal connections, roads into Bend from the east and the Blue Mountains are also covered. Match the published image ID and show [ODOT credit](https://tripcheck.com/Pages/Frequently-Asked-Questions). Live road reports still require a separate feed. |
| CDOT COtrip | [Colorado highway cameras](https://www.cotrip.org/) along I-70, I-25, I-76, I-225, CO 7, CO 74, CO 91, C-470, US 24, US 34, US 36, US 50, US 285, US 287 and other mountain corridors. Coverage extends along I-25 to the Wyoming and New Mexico borders and east of Denver on I-70 and I-76. The app uses public CDOT stills and video posters up to an hour old. Only the individual view can establish a compass direction. The agency map provides road reports. |
| Caltrans | District 3 chain controls and closures for I-80 and CA 89. Cameras in all 12 districts cover North Coast connections via Redding and Clear Lake, the Central Coast to the Sierra, San Diego to Big Bear, Mount Shasta, the Bay Area approach to Tahoe, CA 99 and CA 168 toward China Peak, CA 41 and CA 120 toward Yosemite, the I-210, CA 57 and CA 91 approaches to the San Gabriel and San Bernardino Mountains, and Mammoth. Use explicit viewing directions in the image description or camera name. The location direction describes traffic flow. [CCTV fields](https://cwwp2.dot.ca.gov/documentation/cctv/cctv-field-description.htm), [Closure fields](https://cwwp2.dot.ca.gov/documentation/lcs/lcs-field-description.html), [QuickMap](https://quickmap.dot.ca.gov/) |

The December 23 local inventory had 25,596 views at 19,897 sites across 45 providers. Of those, 6,718 had a compass bearing and 24,970 qualified for a local preview at the time of collection.
For New Brunswick, Nova Scotia and Saskatchewan, 120 headings come from compass labels on the agency images. Match both the station and the lens before using one. For these and the other new 511 feeds, previews without a verified capture time are local only. Five blank or unavailable views link to their agency instead.
Yukon, Massachusetts, Iowa, Nebraska and Virginia account for 4,136 views. The local map can preview 3,779 of them. The rest link to the agency after checks found missing images, blank frames or outage notices. A new image path can qualify on the next refresh. Check the timestamp on each image.
Indiana, KanDrive, Alaska 511 and PEI 511 have 1,471 views at 1,199 sites, including 672 directions and 1,450 eligible local previews. The remaining 21 link to the agency.
North Dakota and Kentucky have 1,168 views at 544 sites with 802 compass directions and 1,110 eligible local previews. The other 58 showed a missing file or an outage message. Eight previews returned to service in Indiana, KanDrive and Alaska.
Eligibility changes as agencies update images. Check the agency map for closures and restrictions. WSDOT alerts appear as advisories.

The app matches reports by road, direction, and affected section.
**No matching reports** applies to the reviewed section and direction.
Open **Nearby reports** to read other bulletins.
Use the official road link to check the full route when the link is available.
If the driving panel fails to load, the app still shows known agency and route links.
Route links require a loaded road catalog. The agency link can appear without that catalog.

The panel shows **Checking road reports…** when you reopen **Driving access** or change providers.
The app keeps the last verified snapshot during the check.
If the feed fails, the panel shows that live reports are unavailable.
If the snapshot is at least 15 minutes old, the panel shows that live reports are out of date.
The app labels retained bulletins **Last reported** if the check fails or the snapshot is out of date.
Pass and chain-control observations expire after six hours.
**Last successful check** shows when the collector obtained the snapshot.
Open the admin panel from **About**. Use **Driving coverage** to check provider status, report age, and mapped sections.

### Publish driving feeds

The development server collects feeds when you open driving information. It stores snapshots in `.cache/ski-driving`.
Set `VITE_SKI_DRIVING_LOCAL=0` to use the hosted feed. Run the local collector with this command.

```sh
node --import tsx/esm projects/ski-status/scripts/sync-driving.ts
```

#### Deployment order

The browser checks the manifest against a strict schema. Older versions can reject new provider names and gallery fields.
Deploy the updated reader before you publish new fields. Save the previous manifest and its referenced files.
Verify the public manifest and provider checksums with the new reader.
For a rollback, restore a compatible manifest before you restore the previous reader.
Use a later publication time for every change, including a rollback. An unchanged time requires identical content.

The manifest gives each report and camera snapshot a SHA-256 checksum and a provider status.
The collector rejects a WSDOT report if a record has an invalid ID, name, or point.
If a collection fails, the manifest keeps the previous snapshot link when available. The app marks that snapshot **Last reported**.
Each run checks reports. The collector reuses valid camera inventories for these intervals.

| Interval | Providers |
| --- | --- |
| 15 minutes | COtrip, Alaska, NMRoads, Montana DOT, Fintraffic, Minnesota 511 |
| 30 minutes | DriveBC |
| 6 hours | All other providers |

The Scotland, Tirol, North Dakota and Kentucky collectors reject a directory if no valid station remains.

Pass `--refresh-cameras` to refresh camera inventories early, for example after changing the covered roads.
The District 3 inventory is the baseline for Caltrans. If another district fails, its cameras return on a later successful refresh.
Set `UDOT_API_KEY` in the collector environment to use the Utah developer API for cameras and events. Without a key the collector reads the public camera directory. The browser loads snapshots from the data origin.

Follow the OIDC setup to deploy the role and run **Sync Ski Driving** on `main`. The workflow requests a run every five minutes. GitHub can delay a scheduled run. [OIDC setup](../../docs/github-actions-oidc.md#enable-ski-driving-sync), [GitHub schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

The collector writes the manifest after it writes the snapshots. If all report checks fail, the run publishes their status and exits with an error.
S3 expires report and camera snapshots after 30 days. The manifest has a 60-second cache lifetime.

Run the driving tests after a route or provider change.

```sh
npx --no-install vitest run src/test/skiStatusDriving.test.ts src/test/useSkiDriving.test.ts \
  scripts/ski-driving.test.ts scripts/ski-driving-feed.test.ts
```

## Planned features


### Season conditions calendar

Show a season calendar by local ski date. Compare the chance of an area being open with the share of trails, lifts, or acres usually open.
Use the calendar to compare early, midseason, and spring trips. Show base depth, new snow, and temperature beside terrain coverage.

| Measure | Input and display |
| --- | --- |
| Opening and closing | Use actual season boundaries. Show isolated opening days and later periods of daily or weekend operation when the operator supplies them. |
| Operating status | Use one verified ski-day observation at a consistent local time. Show the number of seasons and ski days with observations. |
| Terrain available | Show median shares and ranges for lifts, trails, and acres. Use matching numerator and denominator scopes. Track changes to the terrain inventory. |
| Snow and temperature | Keep base depth and snowfall with their measurement location and period. Keep temperature with its station and time. Label weather estimates with their model and elevation. |
| Named lifts and trails | Keep stable provider identifiers. Compare availability only where the source reports enough ski days for that feature. |

Keep the original report time, local ski date, time zone, provider, and retrieval time. Use the history entries to find the archived snapshots.
Remove repeat observations before aggregation. Keep an unknown day empty. Count closed days only when a report confirms closure.
Start with resorts that have at least three seasons of comparable records for each period shown. Show the sample size for each result.
Test warm early seasons with limited terrain, full winter operations, and spring schedules with gaps.

### Resort conditions and 5-day forecast

The conditions panel shows up to five dates for each available base or summit forecast. It includes low and high temperatures, snowfall, precipitation chance, maximum wind and gusts, and highest freezing level. Both 24-hour snowfall totals are visible when both elevations are covered. Base and summit forecasts refresh and expire independently. Expand measured weather, summit coverage, and operator snowfall as sources are verified. [Powderhorn Mountain Report](https://www.powderhorn.com/conditions/)

| Section | Fields to show |
| --- | --- |
| Current conditions | Update time, temperature, weather label and icon, wind speed and direction, and gusts. Show forecast snowfall for the next 24 hours and the base and peak totals for that period. Show freezing level and precipitation chance. Label current readings and forecasts. |
| 5-day forecast | One row per local date, starting with today. Show the weather label and icon, high and low temperatures, forecast snowfall, and precipitation chance. Show the freezing level, wind speed and direction, and gusts where available. |
| Snowfall | Reported new snow for the past 24 hours, 48 hours, and 7 days. Show base depth and season-to-date snowfall where the operator reports them. Keep the measurement location and any reported range. |

- Keep the report time, forecast issue time, and period each value covers. Show dates and times in the ski area's time zone. If a daily forecast value comes from hourly data, give the hour or the method used to combine the values.
- Keep separate forecast locations and elevations for the base and peak. Show both snowfall values when available. Show freezing level as elevation above sea level at 0°C. [Forecast API field definitions](https://open-meteo.com/en/docs)
- Use the app's unit setting for temperature, snow depth, elevation, and wind speed. Keep precipitation chance as a percentage. Give the source name and a link to each report or forecast.
- Show forecasts and measured snowfall with separate labels. Apply the [report and forecast rules](#report-and-forecast-rules) for stale and missing values. Show **Unknown** for missing data and **N/A** for fields that do not apply. Keep reported zeros.
- Test complete, partial, and stale reports. Check that the forecast starts on the resort's local date and that changing units preserves unknown values and zeros. Check that the panel can open for an area with no reports.

### Visited areas

Add a **Visited** toggle and an optional ski date. Store visits on the device with stable area IDs. Add a visited filter. Support backup import and export. Keep visits attached when an area name or source ID changes. Add account synchronization if users need visits on more than one device.
