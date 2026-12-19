# Ski-status map popups on hover, click and tap

December 18, 2026 · [Project guide](../../projects/ski-status/readme.md#map-display) · [Map views](2026-12-18-ski-status-map-views.md) · [Evidence](#what-the-evidence-supports) · [Interaction rules](#proposed-interaction-rules) · [Build plan](#build-plan) · [Baseline](#verification)

**[Implementation, screenshots and test results](#implementation-and-checks)** cover the changes made after this review. The original findings follow.

**Fix lift selection first.** At Heavenly, Sky Deck’s dining button can intercept a click on the Sky Express lift line. With places turned off, the lift report opens under other labels and disappears when the pointer moves away. Pressing Escape can exit the mountain. Let skiers choose between overlapping features, then keep the selected report in the existing resort panel.

**Hover should explain the map. A click, tap or keyboard selection should keep the answer available.** Give the skier three predictable ways to work.

| Skier's question | Interaction | Where the answer belongs |
| --- | --- | --- |
| Which mark is this, and why is it this color? | Hover with a mouse, or focus the corresponding control or row | Highlight immediately. After a short pause, show the name, active value and any qualification needed to trust it. |
| Is this lift running, and when was that verified? | Click, tap or select by name | Keep the line highlighted. Show the status, source, time and actions in the existing side or bottom panel. |
| Which mountain should we choose? | Add to Compare | Put values for the same date side by side. Keep map previews temporary and the shortlist independent. |

This is a review of the local working tree on `feature/ski-status` at `44e9995`, including uncommitted map, camera and place work. The right-hand images below are browser mockups. The ski conditions and times are test data. No application behavior changed in this review.

## Two changes a skier would see

### Keep a selected lift readable

| Current phone tap | Proposed phone tap |
| --- | --- |
| ![The Go to menu and Sky Express label cover the tapped lift's report](2026-12-18-ski-status-map-popups/sky-phone.png) | ![The selected lift has a gold outline and a readable report above the resort summary](2026-12-18-ski-status-map-popups/phone-proposed.png) |

Both views have a **390 × 341 px map**. The proposal uses the first part of the open dock for the lift. It distinguishes **Sky Express · Open** from **Resort today · Limited**. Close returns to the resort at the previous scroll position. Only **Show full lift** reframes the map. These captures isolate the lift with **Resort places** off. [What happens when places are on](#when-a-place-and-a-lift-share-a-target)

### Explain the selected map layer

| Current hover on Skiable area | Proposed hover on Skiable area |
| --- | --- |
| ![Whaleback preview repeats that operating status is unknown](2026-12-18-ski-status-map-popups/resort-current.png) | ![Whaleback preview leads with 86 acres and keeps one line for missing operating status](2026-12-18-ski-status-map-popups/resort-proposed.png) |

In [the full view](2026-12-18-ski-status-map-popups/whaleback-results.png), Results had the answer, **86 ac**, while the popup repeated the unknown status in two ways. Switching to **Pass access** changed the row to **Indy** but left the popup identical. This matters most on a phone where the list is hidden.

The proposed read-only preview removes three small actions from the path of a moving pointer. It costs one extra click for people who go straight to the operator from hover. Preserve **Official conditions** and geographic zoom at the top of the [selected resort](2026-12-18-ski-status-map-popups/whaleback-details.png), and keep a direct link in Results for unknown reports. Test that route before retiring the current shortcut.

## What happens in the current build

### The lift report can be present and unreadable

I used the [Sky Express test report](../../tests/e2e/ski-status.spec.ts#L2794-L2818) and a fixed Heavenly overview without place pins. The popup text was present and inside the map. Its rectangle still intersected other content. These checks cover one deliberately crowded scene, so the results describe that scene only.

| Viewport in CSS px | Map with resort dock open | What happened at the same lift |
| --- | --- | --- |
| [1440 × 900](2026-12-18-ski-status-map-popups/sky-desktop.png) | 1022 × 790 | Monument Peak and Sky Express overlapped the first line. Their rectangles occupied about 29% of the 240 × 62 popup. |
| 1280 × 800 and 1024 × 768 | 909 × 690 and 720 × 658 | The same two labels intersected the text at both sizes. |
| [390 × 844](2026-12-18-ski-status-map-popups/sky-phone.png) | 390 × 341 | Go to and the lift-top label covered the tapped report. The top of the popup also sat under the toolbar. |
| [844 × 390](2026-12-18-ski-status-map-popups/sky-landscape.png) | 844 × 148 | Camera pins obscured the source and time. |
| [320 × 568](2026-12-18-ski-status-map-popups/sky-narrow.png) | 320 × 196 | The north control blocked the test point. I stopped before tapping, so the popup itself remains untested at this size. |

[SkiMountainLabels](../../src/features/ski-status/SkiMountainLabels.tsx) reserves rectangles for controls, notices, places and camera pins when positioning labels. The separately positioned [MapLibre popup](../../src/features/ski-status/SkiStatusMap.tsx#L662-L687) has no knowledge of those rectangles. Raising its stacking order alone would put the controls or labels underneath it. A selected report needs its own space.

### When a place and a lift share a target

The [Heavenly place file](../../projects/ski-status/data/resort-places/heavenly.json) appeared during the review. I repeated the check with **Resort places** on and off. With places on, the [Sky Deck dining button](2026-12-18-ski-status-map-popups/sky-deck.png) caught the lift hit on both phone and desktop. With places off, I could reproduce the hidden lift report again.

At 390 × 844 the tap at (222, 325) was inside the button's 44 × 44 box starting at (208, 321). It fell outside the visible 25 px symbol. The browser delivered it to the button before the canvas could inspect the line. A better MapLibre query alone cannot resolve a hit that never reaches MapLibre. Keep the [generous hit area](../../src/features/ski-status/skiPlaces.css) and give the skier access to both objects.

### Preview and selection have different lifetimes

| Surface | Observation and source | Consequence |
| --- | --- | --- |
| Resort marker and Results | [Area preview](../../src/features/ski-status/SkiAreaPopup.tsx) contains zoom buttons and an operator link. An immediate move onto the link worked. Pausing 320 ms, 23 px above the marker, lost it. [Dismissal](../../src/features/ski-status/SkiStatusMap.tsx#L298-L308) starts a 220 ms timer. | A slow, accurate approach can still fail. A longer timer alone cannot guarantee a path. |
| Resort selection | [Selection and focus](../../src/pages/SkiStatus.tsx#L430-L474) opened one panel on a single tap. Whaleback's phone map went from 644 to 341 px high. Close restored map focus. [CSS](../../src/features/ski-status/skiStatus.css#L338-L345) allocates 47% of the workspace to the dock. | Keep the one-tap path and visible selection. Use the available map height when deciding whether a preview fits. |
| Runs, lifts, stations and peaks | [Mousemove and click](../../src/features/ski-status/SkiStatusMap.tsx#L791-L877) write to the same pointer-following popup. Sky Express and Sargents Peak disappeared on pointer travel after click. A lift didn't get the pointer cursor that a peak did. | The user cannot tell whether a selection stuck. In browse mode a non-peak click can also clear the resort before the code checks for a run. |
| Keyboard inspection | [Go to](../../src/features/ski-status/SkiMountainTools.tsx) → Sky Express framed and outlined the lift and showed a clear-highlight button. It did not expose the clicked report there. [Peak queries](../../src/features/ski-status/skiPeakLayers.ts) can include nearby basemap peaks outside the [mountain menu](../../src/features/ski-status/mountainView.ts#L79-L88). | Selecting by name should reveal the same facts. Check coverage for features with no menu entry. |
| Escape | With Search focused, Escape left the Whaleback preview visible. With the canvas focused, it closed, then reopened on a 1 px movement over the same mark. At Heavenly one Escape after a lift click removed `mountain=2d` and returned to the previous view. [Map key handler](../../src/features/ski-status/SkiStatusMap.tsx#L1131-L1155) | Dismiss just the topmost item. Remember the dismissed feature until the pointer leaves it. |
| Road cameras and reports | The [I-90 camera preview](../../src/features/ski-status/SkiDrivingMapCard.tsx) was 288 × 285 after a 400 ms dwell. Entering the image lost it. The selected card survived a background click, focused Close and restored the canvas on Escape. Other road symbols show a pointer without a camera preview. | Keep direction, agency, time guidance and the same-pole selector. Give the image a safe path and define the background-click rule. |
| Mountain webcams | [Camera pins](../../src/features/ski-status/SkiCameraPins.tsx) use 44 px controls, mouse or visible focus, 400 ms to open and 170 ms to leave. Fernie's White Pass Chair opened a 356 × 268 card with one player iframe on hover. Escape kept the mountain. | Good dismissal precedent. A player can consume bandwidth and introduce controls before the skier chooses to watch. [Viewer and snapshot logic](../../src/features/ski-status/SkiCameraViewer.tsx) already separates some stills from players. |
| Groups, places and landmarks | [Group buttons](../../src/features/ski-status/SkiAreaGroups.tsx) explain counts in accessible names and zoom. [Place pins](../../src/features/ski-status/SkiResortPlaces.tsx) use native titles and open a sourced card. Mountain labels are an SVG overview. | Preserve the distinct zoom action and the place directory. Give visible names or a short focus preview where an icon alone is ambiguous. |

Two smaller problems compound the above.

- **The smallest type carries the evidence.** At default zoom the [Heavenly observation time](2026-12-18-ski-status-map-popups/heavenly-time.png) computed to 9.75 px because [the timestamp](../../src/features/ski-status/skiStatus.css#L400-L401) inherits 0.8125 em from a 12 px preview. Whaleback's NH button measured 17 × 24 and the report link about 132 × 17. Those dimensions flag usability risks. WCAG exceptions require separate assessment.
- **A passing pointer can do lasting work.** In a fresh alphabetical list, a 75 ms pause over Snowmass grew the rendered result buttons from 40 to 480. They remained after the preview closed. [List pagination and reveal](../../src/features/ski-status/SkiAreaList.tsx#L49-L65) run immediately on marker highlight. This is a measured change in rendered rows. Its effect on frame time still needs profiling.

## What the evidence supports

**Lookups and comparisons are different tasks.** In a [2021 cartogram experiment, sections 3.3 and 5.2](https://michael-gastner.com/publications/full_text_pub/Duncan_etal2021.pdf#page=13),
Duncan and colleagues recruited 55 university students and staff. Participants rated hover information positively.
The researchers found no statistically significant change in response time for hover tips alone versus a static map. Recordings suggested that people compared exact values by
moving between two popups. The experiment used regions on desktop maps. It did not test resort pins or a comparison list.
Test whether skiers can compare two mountains without having to remember the first number.

**A camera image needs a viewpoint.** In a [University of Washington test for WSDOT, task A.2](https://www.wsdot.wa.gov/research/reports/fullreports/552.1.pdf#page=49),
14 of 16 participants located a highway camera. Three of the 12 western participants were unsure which way it pointed.
This small 2002 study suggests a question worth testing today. Can a skier identify the correct approach from the caption?
Keep location and known viewing direction visible with the snapshot. Distinguish capture time from refresh time.

**Recognizing a feature differs from finding one by name.** In [two mobile map usability studies, sections 4–5.1](https://icaci.org/files/documents/ICC_proceedings/ICC2003/Papers/162.pdf#page=4), 15 and 11 participants tried stylus prototypes for a trade fair. Hidden labels helped people explore an overview but made searching for known places awkward. The devices and setting differ from today’s phones. Keep **Go to**, Results and the [driving list](../../src/features/ski-status/SkiLayerPanel.tsx#L192-L217) alongside direct map interaction.

## Map and design system precedents

These sources describe product behavior or practitioner guidance. They provide options to test.

| Source | Implication for ski-status |
| --- | --- |
| [Axis Maps](https://www.axismaps.com/guide/map-interaction) recommends a short hover summary and a fixed panel for longer content. [Mapbox](https://docs.mapbox.com/mapbox-gl-js/example/simple-interactions/) demonstrates a simpler hover highlight and a selected card. | Show a highlight alone where a label already answers the question. Add a preview when it supplies a missing value. Keep selection steady as the pointer crosses other features. |
| [Esri’s cartography guidance](https://www.esri.com/arcgis-blog/products/arcgis-online/mapping/pop-ups-for-storytelling) prioritizes relevant fields, plain language and a clear reading order. [OpenSnow](https://support.opensnow.com/feature-guides/powder-finder-maps) ties snowfall to a period and offers a [map list](https://chairlift.opensnow.com/news/post/new-powder-finder-map). | Put the feature name and active measure first, followed by the date or evidence needed to interpret it. Preserve unknowns, estimates and lower bounds. Keep today’s operations distinct from a future forecast. |
| [Google Maps](https://developers.google.com/maps/documentation/javascript/infowindows) recommends one info window and documents focus restoration. [NSW’s design system](https://designsystem.nsw.gov.au/methods/maps.html) moves the selected listing to the top and offers a dismissible snapshot. | Allow one transient card at a time. Mark the same selection on the map and in Results. Keep the skier’s chosen sort order so nearby rows stay put during comparison. |
| [ArcGIS Online](https://doc.esri.com/en/arcgis-online/latest/get-started/view-pop-ups-mv.html) lets people inspect several features at one point. Its [popup component](https://developers.arcgis.com/javascript/latest/references/map-components/components/arcgis-popup/) supports responsive docking. | On a narrow map, dock details and keep the selected marker visible. If multiple views share a pole, offer their directions in one chooser. |
| [Slopes for Android, v2024.5](https://getslopes.com/whatsnew_android) documents both tapping a lift or run for details and finding features by name. | Give the clicked line and **Go to** one shared report. Let people find a known chair without probing every line. |

## Accessibility checks

The linked WCAG 2.2 criteria are conformance requirements at their respective levels. The implementation suggestions below are judgments for this map.

- **Hover or focus, AA.** [1.4.13](https://www.w3.org/TR/WCAG22/#content-on-hover-or-focus) covers custom content shown and hidden by hover or focus.
  A pointer must be able to enter a hover preview, even a read-only one. Keep it visible while the trigger or preview remains active, until dismissed or invalid.
  A preview covering meaningful map content needs dismissal without moving focus or the pointer. [W3C gives Escape as an example](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html).
  Test with focus in Results and the pointer over the map. The first Escape should dismiss the preview and leave the selection intact.
- **Keyboard and focus.** [2.1.1, A](https://www.w3.org/TR/WCAG22/#keyboard) requires keyboard operation for these choices.
  A [discoverable equivalent route](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html) can avoid hundreds of tab stops.
  Check each feature class, including roads and terrain. Keep [focus visible](https://www.w3.org/TR/WCAG22/#focus-visible) and
  [avoid fully hiding focused controls](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum) at AA. Restore focus on close to the opener or a logical fallback.
- **Pointer input.** Activate on click after release and cancel when panning. This is one way to meet [2.5.2, A](https://www.w3.org/TR/WCAG22/#pointer-cancellation).
  A draggable sheet needs a [single-pointer alternative, AA](https://www.w3.org/TR/WCAG22/#dragging-movements), such as expand and collapse buttons.
  [2.5.8, AA](https://www.w3.org/TR/WCAG22/#target-size-minimum) sets 24 × 24 CSS pixels with exceptions including spacing and equivalent controls.
  [W3C specifically discusses dense pins](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) whose geographic position is essential.
  Aim for [44 × 44, enhanced AAA](https://www.w3.org/TR/WCAG22/#target-size-enhanced) on close, expand and camera controls.
- **Readability.** Use words or symbols alongside [color](https://www.w3.org/TR/WCAG22/#use-of-color).
  Check [ordinary text at 4.5:1](https://www.w3.org/TR/WCAG22/#contrast-minimum) and [essential control and state cues at 3:1](https://www.w3.org/TR/WCAG22/#non-text-contrast).
  Check [200% text resizing](https://www.w3.org/TR/WCAG22/#resize-text) and [reflow at 320 CSS pixels](https://www.w3.org/TR/WCAG22/#reflow).
  The map may need two-dimensional scrolling. Its card text should wrap.

**How the current map fares.** Moving onto the peak text or the road image made the preview disappear. Both behaviors conflict with [W3C’s hoverability guidance](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html#hoverable). The resort preview accepted a direct crossing, but failed the slower approach. Treat Escape outside the canvas as a dismissal risk where the preview covers meaningful content. Browser-controlled `title` hints have a specific exception. They still make a poor sole source of essential information. These checks cover only part of a conformance audit.

## Proposed interaction rules

Keep the resort, the selected feature within it and the temporary preview separate. This follows the approach already used for [hovered and chosen months](../../src/features/ski-status/SkiSeasonChart.tsx#L83-L107). Store the selected feature's identity. Derive the current report from that identity on each update.

| Event | Expected behavior |
| --- | --- |
| Pointer enters a new target | Highlight immediately. Show one brief preview only if it adds a fact. Anchor it to the marker or a stable point on the line. Keep the camera, URL, search, sort, selection, focus and comparison unchanged. |
| Pointer moves from target to card | Freeze the anchor. Keep the preview open across the gap and over its content. Do not let an underlying mark replace it in transit. Leaving both clears it, unless its trigger still has keyboard focus. |
| Focus enters a row, pin or menu | Expose the same facts in the focused item or a linked description. Show the matching highlight. Do not move focus into additional content, auto-pan, or announce pointer movement. |
| Click, tap, Enter or Space on a button | Clear the preview and show the selected item immediately. Use native key behavior for links and selects. Show a solid selection outline and a named panel with Close. Repeating the action returns to the existing details. |
| A is selected and B is hovered | Keep A's panel and outline. Preview B only if there is room. Leaving B restores A alone. Selecting B replaces the feature in the same panel. Never stack two feature panels. |
| Pan, pinch, tilt, resize or change imagery | Cancel previews and pending activations. Keep selected details through a pan. If the feature is outside the view, offer **Show on map**. Hide its anchor behind terrain or the globe. Never attach it to a nearby feature. |
| Click empty map | Clear the active feature first, leaving the mountain and resort intact. In browse mode, a second empty click can clear the resort. Ignore drag endings and clicks on popup text, controls or the dock. |
| Escape | The active modal or menu handles it first. Otherwise dismiss the visible preview, then the selected feature, then the existing mountain or resort view, **one level per press**. Suppress reopening for the same trigger until exit or blur. Allow explicit selection immediately. |
| Refresh, expiration or filter change | Update time and status in place. If the report expires, retain a dated **Last reported** or **Status unknown**. If the feature itself becomes invalid or its layer is turned off, dismiss it and restore focus. Keep the parent's filters and trip date. |

### Content by feature

Use the same formatted values in Results, hover and the first lines after selection. Give the name and active value priority. A time, unit, denominator or qualification belongs with the value it explains.

| Map feature or mode | Preview or equivalent label | After selection |
| --- | --- | --- |
| Group count | Spell out the denominator. For example, “3 reporting skiing · 5 current reports · 8 areas.” Show a zoom cue. | Zoom to split the group. Keep tilt and bearing. No resort selection or regional total inferred from proximity. |
| Resort icons or operating status | Name, place, status in words and resort-local observation time. For an absent report, one line such as “No verified status today.” | Today's source, official conditions, cameras, access, terrain and Compare. Retain the [suspension and feed-time distinctions](../../src/features/ski-status/SkiStatusLabel.tsx). |
| Skiable area, vertical, summit or highest terminal | Exact [selected measure](../../src/features/ski-status/mapAppearance.ts) in the chosen units. Keep “at least” on lower bounds. Unknown stays unknown. | Repeat that fact at the top, then show related mountain facts. Distinguish a summit from a lift terminal. |
| Pass or region comparison | Family membership or discount when browsing. For a chosen product and date, show the product, date and evaluated access, including exclusions or uncertainty. | Give rule details, official link, reservations and shared allowances. A family badge does not promise entry on a specific day. |
| Daily snow or trip date | Forecast amount, local day, elevation level or area estimate, partial hours if applicable. Distinguish zero, no forecast and missing snow data. | Forecast and source for that day, with current operations in a separate **Today** section. Keep the date when switching resorts. |
| Lift, station or run | Name, type or local grade, verified state and observation time if available. “Scheduled”, “On hold”, “Last reported closed” and “Status unknown” have different meanings. | Outline the matching geometry. Show the source, local time or bulletin date, **Show full lift/run** and official report. For partial matches identify the actual section. |
| Peak | Name, source qualifier and available elevation. Do not claim an operating status. | Retain a small dismissible readout. No need to open the whole resort. Offer **Peaks in view** if the point has no other keyboard route. |
| Road, pass, parking or camera | Route, direction, applicable restriction or named viewpoint. Use a still only where supported. Label an estimate and approximate location explicitly. | Keep road and mountain cameras distinct. Show provider, capture time or uncertainty, alternatives on the pole and the official link. A refresh or weather query time is never a camera capture time. |
| Café, lodge, lot or service | Name and category. Include the host building if multiple services share it. | Preserve the [place card](../../src/features/ski-status/SkiResortPlaces.tsx), lot outline, location precision, check date, related services and sources. |

For example, **Sky Express · 4-seat chair** can show **Open** with **Test operator · Dec 17, 10:00 AM PT**. As evidence ages, change the wording instead of leaving a green present-tense claim. Follow [mountain status matching](../../src/features/ski-status/mountainStatus.ts) for names, report scope and ambiguous segments. A missing match must never inherit a resort-wide opening. Keep the [forecast and measurement formatters](../../src/features/ski-status/conditionEvidence.ts) as the source of truth.

### Visual design and placement

Treat the sizes and delays below as starting values to test with skiers.

- **Layout.** Try 240–280 CSS px for a short preview, capped by the space left on the map. Use 12 px padding, 4–8 px between groups and the existing 8 px radius. Give the name a 16 px semibold line, the main value 16–18 px, context 14 px and evidence 13–14 px. Let long names wrap. If a qualification cannot fit, use the dock.
- **Contrast.** Use the [ski panel, text and muted colors](../../src/features/ski-status/skiStatus.css#L9-L25) on an opaque surface with a defined edge across aerial images, snow and dark maps. Use cyan for preview and the existing gold resort ring for selection, with different stroke shapes and visible text. Preserve closure dashes and grade colors inside a selection outline. Check actual composited colors, forced colors and text zoom.
- **Position.** Measure the rendered box after wrapping. Reserve toolbar, zoom, attribution, focused controls, notices, active panels, pins, landmark labels and the selected geometry. Try above, below and both sides with an 8–12 px edge inset. Prefer the previous viable side so small movements do not flip the card. No collision-free fit means highlight only with the fact in Results or the dock. Never pan on hover.
- **Small screens.** Keep one bottom dock with a compact header, an explicit expand or collapse control and a reachable Close. Where the dock is already open, replace its top section and retain scroll state. In a short landscape view allow collapsing to name and state. A visible **Go to** or equivalent list must survive when the [compact layout](../../src/features/ski-status/skiStatus.css) hides mountain tools.
- **Timing.** Trial 180 ms of stable intent before a text preview or linked row reveal. Trial 400 ms before an optional still. Keep a continuous hit path and a short leave grace period for jitter. Never expire a valid preview on a reading timer. Skip dwell for deliberate activation. Compare with the current immediate reveal before fixing the values.

### Implementation choices worth testing

- **Keep controls in details.** The [ARIA tooltip pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) is a draft.
  It keeps focus on a real trigger and associates descriptive text using `aria-describedby`.
  Move [location buttons and report links](../../src/features/ski-status/SkiAreaPopup.tsx) to the selected panel if adopting that pattern.
  Use a labeled section while the map remains operable. Reserve [modal behavior](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) for a viewer that blocks the background.
- **Allow slow pointer travel.** [Pointer entry can result from touch contact](https://www.w3.org/TR/pointerevents2/#the-pointerenter-event), and [CSS hover queries](https://www.w3.org/TR/mediaqueries-4/#hover) describe device capabilities.
  Test a mouse and a finger on the same device. For hover, keep a continuous path into the preview.
  [Floating UI’s safe polygon](https://floating-ui.com/docs/usehover#safepolygon) illustrates one approach. Test slow diagonal travel past a nearby target.
- **Check the final bounds.** [MapLibre popup options](https://maplibre.org/maplibre-gl-js/docs/API/type-aliases/PopupOptions/) support automatic anchoring, edge padding and disabling focus transfer.
  Reserve space for controls and panels, then check again after text wraps or media loads. Fall back to a highlight when there is no room.
- **Resolve ambiguous taps.** [MapLibre feature queries](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/#queryrenderedfeatures) return topmost features first and can include transparent features and tile duplicates.
  Filter ineligible hits and deduplicate by feature type and stable ID before offering a choice. [The driving card](../../src/features/ski-status/SkiDrivingMapCard.tsx) already groups views at the same coordinates for one provider.

## Build plan

**Start with Sky Express, Sky Deck and the existing resort dock.** This small slice exercises target choice, overlapping layers, source and time, keyboard access, touch and closing. Leave camera playback, other feature types and timing changes for subsequent changes.

| Order | Work and likely files | Ready when |
| --- | --- | --- |
| **1 · P0** Resolve overlapping hits | In [SkiStatusMap](../../src/features/ski-status/SkiStatusMap.tsx#L791-L877) share the candidate lookup with [place pins](../../src/features/ski-status/SkiResortPlaces.tsx) and [camera pins](../../src/features/ski-status/SkiCameraPins.tsx). Start with the Heavenly collision. | A visible line can be selected through the transparent edge of a place button. Its visible center still opens the place. A genuine tie offers both choices by name. Tab and activation on the named control always open that control. |
| **2 · P0** Make terrain selection durable | Return structured hit data from [terrain](../../src/features/ski-status/resortTerrain.ts#L271-L310) and [peaks](../../src/features/ski-status/skiPeakLayers.ts#L101-L116). Use the existing [line highlight](../../src/features/ski-status/SkiMountainTools.tsx) and a selected-feature section in [the dock](../../src/pages/SkiStatus.tsx#L909-L933). Route **Go to** through the same selection. | Click, touch and keyboard show the same report. It remains readable after pointer movement, a pan and a refresh. Close or the first Escape restores the parent with the same camera. The original resort report remains reachable. |
| **3 · P0** Fix hover access and dismissal | Give one owner responsibility for preview, pending timer and dismissed trigger. Replace the [pointer-transparent terrain](../../src/features/ski-status/skiAreaPopup.css) and [road image](../../src/features/ski-status/skiStatus.css#L1583-L1604) behavior. Share obstacle rectangles with labels. | Slow diagonal travel works. The preview clears with Escape from Search or map without reopening on jitter. No text intersects controls, pins, landmark labels or the focused item in the test scenes. |
| **4 · P1** Explain each layer | Share a small formatter between [Results](../../src/features/ski-status/SkiAreaList.tsx), [preview](../../src/features/ski-status/SkiAreaPopup.tsx) and [details](../../src/features/ski-status/SkiAreaDetails.tsx). Test the read-only design against the existing direct link. | All eight marker modes and region coverage agree across surfaces. Units, date changes, blackouts, discounts, stale reports, unknowns and partial days remain explicit. A direct operator route is still easy to find. |
| **5 · P1** Limit incidental work | Separate immediate highlight from delayed row reveal. Reuse a preview by feature ID. Prefer a permitted still or text on hover. Defer players to [the viewer](../../src/features/ski-status/SkiCameraViewer.tsx). | A brief pass over Snowmass leaves 40 rows in the initial test. A deliberate hover still reveals the row without stealing focus. A pass over camera pins creates zero player frames. Selection opens one and closing releases it. |
| **6 · P2** Validate and tune | Test the time values, short landscape dock, group count explanations and source shortcuts with skiers. Recheck in 3D and over photography. Update [the guide](../../projects/ski-status/readme.md) and [release checks](../../scripts/release-ski-terrain.ts) with any intentional contract changes. | The comparison below shows better task success without reducing access to official sources. Hold changes that fail the task checks. |

### Engineering decisions

1. **Treat visible geometry and touch padding separately.** Today [roads](../../src/features/ski-status/drivingMapLayers.ts#L114-L120) are checked first with 6 px click padding, [resorts](../../src/features/ski-status/SkiStatusMap.tsx#L199-L221) have 10 px extra for recognized touch, peaks use a point and lines use a 3 px search box. A padded hit can beat the actual mark. Check UI controls first, then visible symbols and strokes, then nearby candidates. Prefer screen distance using [nearestOnSegment](../../src/maps/screenGeometry.ts) for lines. Group duplicate tile pieces before ranking. If two credible targets remain, open a short chooser such as **Sky Express · Lift** and **Sky Deck · Dining**. Avoid firing the original button as well. Preserve the nearest-resort tie breaker when there is a clear winner.
2. **Separate identities from labels.** Use resort ID, feature kind and stable source ID where available. Retain terrain group, segment and hit coordinates when IDs are absent. A display name alone cannot reliably identify a run. Reuse [status matching](../../src/features/ski-status/mountainStatus.ts) and [terrain scope](../../src/features/ski-status/resortTerrain.ts). Keep the selected resort and camera in existing history. Keep hover and initially the child selection local. Update by identity without rewriting the URL on movement or refresh.
3. **Keep ordinary navigation intact.** Activate after release, cancel on drag or pinch, and suppress compatibility mouse hover after touch. In fresh touch traces Chromium reported a touch click while WebKit reported a mouse click. Both sent mousemove first. Track the initiating pointer across the gesture. Keep the current 300 ms guard limited to mouse clicks that would move the dock and retain the double-click shortcut. **Show runs and lifts** remains the discoverable route.
4. **Coordinate focus and dismissal.** Put named controls in the keyboard order. Focus the selected heading or Close on explicit opening. Provide a visible way back to the map. Restore the invoking row, menu or pin where possible, falling back to the canvas or Layers. Let native dialogs and open menus consume Escape first. Scope the preview handler to the active ski map, including when focus is in Search. Avoid a second handler undoing the parent action. Announce selection and meaningful status changes once. Avoid reading every pointer pass aloud.
5. **Do less on movement.** At most one candidate query pass per animation frame. Ignore movement during camera transitions. Update React state only when the candidate or intent changes. Recalculate placement when dimensions, labels, data or the camera settle. On exit, abort outstanding media work and ignore late responses for a different ID. Preserve [camera estimate caching and freshness](../../src/features/ski-status/SkiCameraConditions.tsx).

### Regression checks to add

- **Interaction tests.** Extend [the browser suite](../../tests/e2e/ski-status.spec.ts) with Sky Deck on and off, a genuine line crossing, duplicate tile fragments, and a named selection using the keyboard. Use real pointer delivery. A forced canvas click would hide the reported problem. Keep separate checks for visible text, geometric overlap, persistence, focus and Escape.
- **Placement tests.** Cover center, four corners, portrait, short landscape, 200% text, long international names, 3D occlusion and late image loading. Intersect text rectangles with reserved boxes and inspect screenshots. A DOM visibility assertion alone passed in the original obstructed scene.
- **Input and recovery.** Walk from a pin onto the entire preview, pause in transit, cross another pin and try Escape with focus elsewhere. Pan with an open card. Toggle its layer, age a report through local midnight, deny a camera request and reload a shared URL. Preserve current behavior for search area, date, units, filters, shortlist, zoom and Back.
- **Release coverage.** The [hosted terrain validator](../../scripts/release-ski-terrain.ts#L30-L61) currently seeks exact hover text at Heavenly Gondola and Cloud 9. Preserve those checks or target the same facts in the new layout. The [camera and resort tests](../../tests/e2e/ski-status.spec.ts) deliberately expect some hover players, zoom controls and the report link. Change those tests alongside any approved behavior change and prove that the destination still works.

### How to decide whether it improved

Run the following tasks with the current build and a prototype using identical saved reports. Alternate which version people try first. Include a regular skier, a first-time visitor, a pass shopper and people who use keyboard navigation or magnification. Use real phones in portrait and landscape. Verify separately with VoiceOver and a desktop screen reader.

| Task | Record |
| --- | --- |
| Check Sky Express, read who reported it and when, then inspect Sky Deck and return to the same view. | Correct first target, retries, correct status and time, lost selections, unintended exits. |
| Compare Whaleback with another area by acreage, switch to a pass and verify a date exception. | Correct value and units, correct access interpretation, time to answer, repeated hovers, unwanted list movement. |
| Find official conditions for an unknown resort. Repeat by keyboard and on a phone. | Success without help, activations and time from the same starting view. Compare direct hover link against dock plus Results. |
| Pick the correct I-90 camera and explain the image's direction and age. | Correct view, distinction between an unknown capture time and a refresh, unwanted loads and recovery after an unavailable image. |

Require zero hidden selected reports, accidental mountain exits or lost keyboard focus in the scripted cases. For user sessions, compare task completion first, then incorrect choices, median time and comments. Treat any reading of unknown as closed or stale as current as a reason to revise the wording. Keep the direct operator shortcut if removing it makes the task materially harder. A small round can expose problems but cannot establish a population-wide success rate.

## Verification

I inspected the React components, CSS, MapLibre GL JS 6.20.0 integration, project guide and Playwright coverage. I ran the app with the [project's test server](../../scripts/playwright-vite.config.ts), local icons and terrain, the test suite's plain dark basemap, reduced motion and controlled data. External services were blocked or simulated. The Heavenly fixture used Dec 17, 2026 at 18:00 UTC. The relief warning in the screenshots comes from that setup. [Terrain sources and credits](../../projects/ski-status/readme.md#map-display) include [OpenSkiData](https://www.openskidata.org/#license) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

**13 focused Chromium tests.** In the first run the Fernie test timed out during loading and passed alone. After the Heavenly place update, a serial repeat passed 12 of 13. The [lift test](../../tests/e2e/ski-status.spec.ts#L2794-L2818) timed out because the Sky Deck button intercepted the click. It failed again in isolation. The Playwright trace named Sky Deck as the blocker. Separate browser probes confirmed the conflict with places enabled and the placement problem with them disabled. I also emulated touch in fresh sessions in Chromium 159 and WebKit 27.2. Physical devices, live providers, screen readers and outdoor readability remain untested.

To reproduce on the local test server, start at `/projects/ski-status/map` with the matching query string. Allow the map to settle after changes.

| Case | Query and action |
| --- | --- |
| Lift | `?status=all&area=heavenly&mountain=2d&camera=-119.909693,38.937452,10.75,148.15,0` with the suite's `heavenlyReport` fixture. Turn **Layers → Resort places** on. Try (538, 459) at 1440 × 900 and (222, 325) at 390 × 844. Check which item opened. Close Sky Deck, turn **Resort places** off and repeat at the same point. Check the lift report against nearby labels. On desktop move away after clicking. Click again and press Escape. |
| Resort | `?status=all&color=acres&camera=-72.180235,43.601666,9,0,0`. Hover the center, compare Results, then change to `color=pass`. Repeat at default color with Search focused and try the path to the operator link. |
| Peak and list | `?status=all&camera=-116.128373,45.021299,12,0,0` for Sargents. Move onto its text. Use `?status=all&camera=-106.948736,39.208294,9,0,0` for Snowmass with a fresh name sort. Count `.ski-result-select` before and after a quick pass over the center. |
| Cameras | Use the suite's **previews a road camera on hover** and **previews mapped cameras on hover** fixtures. Move into the I-90 image. Count player frames before hover, after dwell and on close at Fernie. |

## Implementation and checks

The [follow-up code review](2026-12-18-ski-status-code-review.md) records later fixes and test results.
The measurements below refer to the first implementation.

The working tree now includes the six implementation steps. The findings and mockups above describe the original build. These are screenshots of the running application with a controlled operator report and a plain test basemap.

| Selected lift on a phone | Selected lift on desktop |
| --- | --- |
| ![Sky Express status and source in the bottom panel below the map](2026-12-18-ski-status-map-popups/implemented-phone.png) | ![The selected lift has its own status and controls above the resort summary](2026-12-18-ski-status-map-popups/implemented-desktop.png) |

[Short landscape view](2026-12-18-ski-status-map-popups/implemented-landscape.png) · [Whaleback acreage on the map and in Results](2026-12-18-ski-status-map-popups/implemented-acres.png)

| Step | What changed | What was checked |
| --- | --- | --- |
| 1. Select the intended feature | Rank rendered lines by screen distance, combine tile copies and distinguish a pin’s painted center from its padded target. A tie opens a named choice. | Real pointer events reached Sky Express with places on and off. A touch on the center opened Sky Deck. The crossing test offered both a run and a lift. |
| 2. Keep a selection | A selected line or point stays highlighted. The report opens above resort details, or on the map when the panel is closed. **Go to** and **Layers** offer named choices. | The selected lift survived panning and changed from **Open** to **Last reported open** after 61 simulated minutes. Its camera remained unchanged. Closing returned focus to the map or invoking control. |
| 3. Keep a preview readable | One preview handles pointer travel, focus, dismissal and placement. It tries a smaller layout when space is tight, then leaves only a highlight when necessary. | Slow movement onto a preview, Escape with Search focused, jitter, corners and blocked layouts. At 200% root text size in Chromium, Whaleback and a long substitute name fit without crossing the measured controls. |
| 4. Explain the layer | Results, previews and resort details share marker facts. Read-only previews leave actions in the resort panel and Results. | Whaleback showed **86 ac** across all three surfaces. Tests cover units, missing values, a partial snow day, date changes, blackouts, regional discounts and operating status with a future trip date. |
| 5. Reduce work during a scan | Highlight immediately, wait 180 ms before revealing text and a distant result, and wait 400 ms for camera previews. Show an available still or a description. | A quick pass over Snowmass kept the first 40 rows. At Fernie the player count was zero during preview, one on selection and zero on close. |
| 6. Check small layouts and release behavior | Short landscape screens put actions beside the evidence. The [guide](../../projects/ski-status/readme.md#map-display) and [terrain release check](../../scripts/release-ski-terrain.ts) describe and verify the new interactions. | Touch emulation at 320 × 568, 390 × 844 and 844 × 390, desktop checks including 3D and simulated aerial imagery, and local Heavenly terrain tiles. |

### Verification after implementation

- All **576 ski-status unit and component tests** in 34 files passed. TypeScript and targeted ESLint passed.
- The broad [Playwright runs](../../tests/e2e/ski-status.spec.ts) passed 50 of 51 cases in Chromium and 17 of 17 in WebKit. The Mt. Rose camera preview disappeared once in Chromium while its pin remained under the pointer. Preview invalidation now preserves a stationary pin through a map refresh or unchanged resize.
- After the fix, **16 of 16 focused cases passed in each engine**, including Mt. Rose, an explicit unchanged resize, the group count explanation, real lift clicks, touch, expiry and Escape. Across both rounds, 51 distinct Chromium cases and 22 distinct WebKit cases passed.
- The local setup used controlled reports and media responses. The terrain relief warning in these images is a fixture limitation. Phone input and viewports were emulated. The [skier comparison](#how-to-decide-whether-it-improved), physical device and screen reader sessions, and live provider checks remain open. In particular, validate how quickly people find **Official conditions** and whether the hover delays work well on a real mountain.
