# Flights 3D map

This project shows flight history on a 3D globe.
It uses [react-globe.gl](https://github.com/vasturiano/react-globe.gl), Three.js, and WebGL.
Build scripts convert the source CSV data to GeoJSON for the website.

## Folder structure

```text
projects/flights/
├── data/
│   ├── airports.csv        # List of airport codes with location and metadata
│   ├── flights.csv         # Flight records referencing origin/destination by airport code
│   └── mappings/           # Pre-generated ISO name lookup JSONs
├── scripts/
│   ├── convertFlights.js   # Build script that generates GeoJSON from the CSV files
│   ├── generateAllAirports.js  # Generates full airport dataset GeoJSON
│   ├── generateUSStates.js     # Generates the US states layer
│   └── generateNameMappings.js # Generates country/region/continent name mappings
└── readme.md               # This file
```

## Build the flight data

Run this command from the repository root:

```bash
npm run build-flights
```

The command reads the CSV files and writes these files:

```text
public/data/flights/flights.geojson
public/data/flights/visitedAirports.geojson
public/data/flights/allAirports.geojson
public/data/flights/usStates.geojson
```

The flights feature loads these files when it needs them.
The map page fetches flight records and visited airports while the globe JavaScript downloads.
Both requests use the shared JSON cache. The map hooks reuse their pending requests and results.
The state generator downloads public boundaries from GitHub. This step requires network access.

## Map code

The map separates page controls from renderer behavior:

| File in `src/features/flights/` | Responsibility |
| --- | --- |
| `components/FlightsMap.tsx` | URL filters, selection, statistics, and page controls |
| `components/FlightsGlobe.tsx` | Globe layers, styling, labels, and hit handling |
| `hooks/useFlightMapLayers.ts` | Optional geography loading, airport labels, and filtered state layers |
| `hooks/useGlobeCamera.ts` | Renderer readiness, camera restoration, rotation, and listener cleanup |
| `hooks/useGlobeTextures.ts` | Texture progress, failure state, and fresh loading attempts |
| `hooks/useZoomNavigation.ts` | Camera targets, route bounds, and transition requests |
| `utils/globeView.ts` | Camera comparisons at the URL's stored precision |

Camera listeners remain active after filter and camera URL changes.
The camera hook applies renderer readiness after its component commits.
The globe appears at full size. Its decorative startup scale and rotation animation is disabled.
The statistics panel shows a loading state until its data is ready. This prevents empty statistics from shifting later sections.
The skip link focuses the statistics toggle. The page uses a main landmark and sequential heading levels.
Hashed 1536-pixel globe textures use a one-year immutable cache. Other basemap textures retain their seven-day cache.
Discarded renders cannot update camera state.
A linked camera takes precedence over a year fit, including during browser history navigation.
Selecting a year in the map controls fits its airports after data loads.
An empty year does not prevent the next selection from fitting its airports.
Navigation, reset, direct camera gestures, and unmount cancel pending year fits.
Unmount and superseding navigation also cancel pending camera synchronization.
Late renderer callbacks cannot schedule or publish camera updates after unmount.
Linked views retain explicit rotation. Direct interaction pauses it.
The camera ignores URL updates from its own transitions and gestures, so synchronization cannot interrupt them.
An overdue renderer callback cannot replace a newer pending navigation target.
A direct gesture clears that target and cancels earlier camera synchronization.
URL setters use the latest committed query and preserve newer pending writes through intermediate navigation commits.
Browser history navigation clears pending writes.
Writing an unchanged setting does not add a history entry.
Camera fitting uses the smallest longitude interval that contains the selected airports.
Pacific routes can cross the date line without moving the camera to Greenwich.

The loading overlay covers the globe until the renderer restores the camera.
The overlay shows percent complete during texture preload.
After preload, the renderer has 30 seconds to start.
If the renderer fails or exceeds this limit, **Try Again** creates a fresh renderer.
If texture preload fails or exceeds 30 seconds, **Try Again** also starts a fresh texture batch.
Both retry paths retain the URL filters and camera.
Changing basemaps clears errors from the previous texture batch.
Returning to an earlier basemap starts a new batch, even if another batch is still loading.

The share control reports success only after a clipboard operation succeeds.
If both clipboard methods fail, it opens a prompt for manual copying.

`src/test/FlightsMap.test.tsx` exercises these modules together.
It keeps filtering, navigation, layer derivation, and page controls real.
It replaces WebGL and asset loading with fixed adapters.
The browser checks use the actual globe renderer:

```bash
npx vitest run src/test/FlightsMap.test.tsx src/test/useGlobeCameraLifecycle.test.tsx \
  src/test/useGlobeTextures.test.ts src/test/useZoomNavigation.test.ts \
  src/test/FlightsPage.test.tsx src/test/SkipLink.test.tsx \
  src/test/AirlinesSection.test.tsx src/test/StatsPanel.test.tsx
PLAYWRIGHT_WEBKIT=1 npm run test:e2e -- \
  tests/e2e/flights-controls.spec.ts tests/e2e/flight-duration.spec.ts \
  tests/e2e/carto-basemaps.spec.ts tests/e2e/flights-accessibility.spec.ts tests/e2e/flights-startup.spec.ts
```

The startup checks hold the renderer module to verify concurrent data loading and shared requests.
Accessibility checks cover keyboard focus, heading order, landmarks, button names, and selected-airline contrast.
The layout-shift check requires Chromium's Layout Instability API. It verifies API support before it measures shifts.
WebKit skips this measurement and runs the other checks.

The camera recovery cases use fixed flight and airport data.
They cover normal startup, delayed flights, and delayed textures.
Each case waits for the canvas, filtered data, and texture loading before checking the camera target.
The URL stores that target before the camera animation ends.
The checks wait for visible airport labels and use real animation time.
Texture preload completion alone does not establish renderer readiness.
Do not skip the browser clock in these cases. Image decoding and GPU work run independently of that clock.
A clock jump can finish a tween before the renderer projects its labels.
The checks allow the camera and globe animations to finish, then compare the rendered label positions.
Reset must move those labels. Returning from an empty year must restore their fitted positions.
Request gates control delayed assets. A bounded 2.1-second wait covers the renderer animation durations.
These multi-step cases have a 60-second test deadline for software rendering. Individual assertions retain their normal deadlines.
The separate throttled-phone performance check retains its 8.5-second startup budget.

### Animation performance

Pause and play reuse existing arc objects.
The renderer changes their animation timing without resetting their dash positions.
Thin route meshes use 24 curve segments and four tube sides.
Rendering callbacks retain their identity until their data or selection changes.
Animation toggles preserve airport label elements and point materials.
Below 768 CSS pixels, canvas and post-processing pixel ratios are capped at 1.5.
Larger viewports retain the library's cap of 2. HTML labels retain native display resolution.

The optional performance check uses Pixel 7 emulation, 4× CPU slowdown, and a throttled network.
It measures six trusted pause/play taps with the committed flight data.
Each measurement ends after two animation frames following the click.
The maximum must be 600 ms or less.
This laboratory check is separate from field INP measurements.

Prepare the flight data first with `npm run build-flights` if it is missing or outdated.
Build and start a production preview in one terminal:

```bash
VITE_CARTO_API_KEY=browser-test-key CARTO_API_KEY='' npx vite build
npx vite preview --host 127.0.0.1 --port 4176 --strictPort
```

Use an unused port. If you change the port, also change `PLAYWRIGHT_BASE_URL` below.

Run the check in another terminal:

```bash
FLIGHTS_PERFORMANCE=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:4176 PLAYWRIGHT_SKIP_WEB_SERVER=1 \
  npx playwright test tests/e2e/flights-performance.spec.ts --project=chromium --workers=1
```

Use one worker without concurrent browser or build work.
The check attaches its samples as JSON.
Set `FLIGHTS_PERFORMANCE_REPORT` to save another copy of the report.
Ordinary browser runs skip this production-only check.
Use the [responsiveness report](../../docs/reviews/2026-11-05-responsiveness-improvements.md) for current measured results and test limits.

## Airport validation

Both airport generators use the same coordinate checks.
Each coordinate field must contain a complete, finite number.
Latitude must be from -90 through 90 degrees.
Longitude must be from -180 through 180 degrees.
Zero is valid. Empty fields, numeric suffixes, and infinity are invalid.
The generators report rejected airports.
The flight converter omits flights that reference missing or rejected airports.
It excludes these flights from route geometry and visit totals.

The writer retains existing output when only the candidate generation timestamp changes.
Changed geometry or metadata receives a new timestamp.
The generator tests use temporary directories and fixed source data.
They check subprocess errors before they check the exit status.

## Features

- 3D globe visualization with react-globe.gl (Three.js/WebGL)
- Animated flight arcs with staggered dot animations
- Filter by year, airport, airline, route, country, or region
- Color modes: default gradient, by year, by frequency, by airline
- Interactive airport selection with connection visualization
- Flight statistics panel with collapsible sections and airport-code tooltips
- Metric and imperial units with a saved preference
- All airports layer with continent/country/elevation symbolization
- US states choropleth layer with visit/flight count modes
- Deep-linking via URL parameters for shareable views
- Keyboard shortcuts and accessibility features
- Mobile-optimized with swipe gestures for year navigation
- Explicit globe rotation toggle that stays paused until requested
- Customizable flight data via simple CSV files
- Automated data sync from Google Sheets with QA/QC validation

## Units and statistics

### Flight dates

Statistics, route histories, map tooltips, and phone details display flight years.
Full departure dates remain in the data for chronological sorting and first and last visits.
An invalid calendar date displays **Unknown year**.
Use `formatFlightYear` and `formatFlightYears` from `src/features/flights/utils/index.ts` for these displays.
Year summaries show distinct years, newest first.
Phone summaries show up to three years. Desktop hover summaries show up to five years.
An ellipsis indicates additional years.
Year precision applies to the interface. The public flight data retains full dates.

Run the date and presentation checks after a change:

```bash
npx vitest run src/test/parseDateString.test.ts src/test/StatsPanel.test.tsx \
  src/test/flightTimePresentation.test.tsx src/test/flightDuration.test.ts src/test/tooltipHtml.test.ts
```

Use the [map browser checks](#map-code) to verify rendered date displays.

### Flight duration

Add these optional columns to the source Google Sheet or CSV:

```csv
durationMinutes,durationKind,durationSource,durationNote
165,actual-block,manual,optional source reference
```

Store elapsed whole minutes. `165` means 2 hours 45 minutes.
Do not enter `2.45`, `02:45`, or spreadsheet clock values in `durationMinutes`.
Keep all three duration fields blank when the duration is unknown.
A supplied duration requires both a timing basis and a source.

| Kind | Meaning |
| --- | --- |
| `actual-block` | Actual gate departure to gate arrival |
| `scheduled-block` | Scheduled gate departure to gate arrival |
| `estimated-block` | An explicitly supplied gate-to-gate estimate |
| `unclassified` | Reported duration with an unknown timing basis |

Use a short source label, such as `manual`, `itinerary`, or `bts`.
`durationNote` remains in the source; it is omitted from public GeoJSON.
The committed CSV and public Sheet remain public sources. Do not enter booking references or passenger details there.
Flight numbers and normalized duration fields reach route details.
Unclassified values appear as reported durations and do not replace the block-time estimate.

Missing values use great-circle distance divided by 800 km/h, plus 60 minutes per leg.
The resolver rounds each estimated leg to whole minutes before aggregation.
The compact total shows minutes below one hour.
At one hour or more, it rounds to the nearest hour and shows days and remaining hours.
A day means 24 elapsed hours. For example, 1,410 minutes displays as `1d 0h`.
This rounding changes the display only. Calculations retain whole minutes.
Hover over the total to see decimal hours, such as `2.8 h` for 165 minutes.
Each flight, average, and time record shows hours and minutes.
Screen readers receive full unit names, such as "2 hours 45 minutes."
Distance-unit changes do not change flight-time units.

Each statistics view has a **Flight Time** section.
Use its button to show or hide the total, average, longest time, and shortest time.
**Collapse All** and **Expand All** also control this section.
Section buttons expose their expanded state to assistive technology.

Totals and averages use the same labels for actual, scheduled, and estimated time.
The interface omits **Est.**, **Estimated**, timing-basis counts, and method notes.
Estimated flight details also omit source rows.
Actual and scheduled flight details retain their timing basis and source.
The resolver retains all duration kinds, sources, and counts for calculations.
The compact total supplies precise time as text for assistive technology.
Hover text shows decimal hours.
Partial totals identify the usable subset, such as **Time available for 1 of 2 flights**.
This note appears in compact hover text, screen reader text, and route, airport, and state tooltips.
The statistics section also shows the usable flight count below its total.
When all durations are missing, the interface shows **Flight time unavailable**.
The average and time records exclude flights without usable duration data.
Actual and scheduled time records retain their own timing-basis labels.
For equal times, prefer actual data, then scheduled data, then estimated data.
This rule gives the same result when the input order changes.
Filters apply consistently to totals and selected airport, route, country, and region details.
Country and region airport lists use only matching flights.
Their visit counts include each matching arrival or departure within the selected area.
An internal flight contributes two airport visits and one duration to the area's total.
Route counts and time totals use the same legs for the selected year and airline.
Open phone and hover details use current route data after a filter change.
A flight within one state contributes its duration once to that state's total.
Dates retain their departure-calendar meaning; no local-clock subtraction is needed.

Validation rejects malformed duration input before updating CSV or generated files.
Older CSV files without duration columns remain supported.
No historical durations are invented or automatically assigned as actual.
See the [duration research](../../docs/reviews/2026-11-02-flight-duration-research.md) for evidence sources and historical matching constraints.
Its original label proposal is historical. Use the display rules in this guide for current work.

Run the duration and ingestion checks:

```bash
npx vitest run src/test/flightDuration.test.ts src/test/flightSummaries.test.tsx \
  src/test/DurationSummary.test.tsx src/test/flightStatsAccessibility.test.tsx \
  src/test/flightTimeRegressions.test.tsx \
  src/test/flightTimePresentation.test.tsx src/test/tooltipHtml.test.ts \
  src/test/flightSelectionAirports.test.ts src/test/FlightsMap.test.tsx \
  src/test/flightFilterTransitions.test.tsx src/test/flightFilterCommitOrder.test.ts \
  scripts/__tests__/syncFlights.test.ts scripts/__tests__/flightDataIntegrity.test.ts \
  scripts/__tests__/flightBuildScripts.test.ts
```

Use the [map browser checks](#map-code) to verify rendered durations.

The duration browser checks use [fixed flight and airport data](../../tests/e2e/fixtures/flight-duration.ts).
Keep the flight endpoints and airport geometry consistent.
Include flights that each filter must exclude.
The fixture separates route, airport, region, country, domestic, and overall summaries.
It also includes another airline and another year.
Each case checks flight counts, airport counts, the selected view, and time values.

The startup check waits up to 15 seconds for the expected filtered counts.
This check confirms that the flight and visited-airport data have reached the summary.
It does not confirm that the globe has finished rendering.
Duration assertions retain their normal five-second timeout.
Two regression cases delay required flight or visited-airport data for six seconds.
Each case confirms interception and checks the completed country summary.
Cleanup releases blocked requests and clears the timer, including after failures.

### Distance

The application stores and calculates distances in kilometers.
It formats distances when it renders the page.
Select the distance total at the bottom left to change the units.
Metric units are `km` and `m`. Imperial units are `mi` and `ft`.
The application stores the selected units locally.

The stats panel stays open when you clear an airport, route, country, or region.
Airport-code links show the full airport name in a native tooltip.

Use the pull tab on the left side of the map to open or close the stats panel.
The closed panel does not show a scrollbar.
The open panel uses the application scrollbar colors in supported browsers.
In forced-colors mode, the browser controls the scrollbar colors.

## Keyboard shortcuts

Open the **Keyboard shortcuts** control (`?`) to view help.
Turn off **Enable character shortcuts** to disable letter, number, and Shift shortcuts.
This preference persists across visits. Escape remains available for dismissal.
The visible help control also lets you re-enable shortcuts.
Map shortcuts do not run while help is open.
Escape closes help without changing the map selection.
Press Escape again after help closes to clear the selection.

| Key       | Action                                                                  |
| --------- | ----------------------------------------------------------------------- |
| `H`       | Toggle keyboard shortcut help modal                                     |
| `S`       | Toggle stats panel                                                      |
| `F`       | Toggle filter panel                                                     |
| `R`       | Reset globe camera to the default position                              |
| `Escape`  | Clear current airport/route/country/region selection and close panels   |
| `Shift+A` | Toggle "all airports" layer                                             |
| `Shift+U` | Toggle US states choropleth layer                                       |
| `1`       | Color mode: default gradient                                            |
| `2`       | Color mode: by year                                                     |
| `3`       | Color mode: by flight frequency                                         |
| `4`       | Color mode: by airline                                                  |

Shortcuts do not run when focus is in an `<input>` or `<textarea>`.

## Mobile gestures

On a touch device, swipe left or right on the globe to move between years:

| Gesture     | Action                                                                 |
| ----------- | ---------------------------------------------------------------------- |
| Swipe left  | Advance to next year (or jump to most recent year if no year selected) |
| Swipe right | Go back to previous year (or clear year filter if at the first year)   |

## Globe layers

### Flight Arcs

Animated arcs between origin and destination airports. Arc height is proportional to great-circle distance. Dot animations travel along each arc with a stagger offset per route.

### Visited Airports

Points at airports where I've departed or arrived. Size scales with visit count. Selecting an airport highlights all connected routes.

### All airports layer (`Shift+A`)

Overlays the full global airport dataset. Symbolization modes:

- **Visited** — visited airports highlighted, unvisited dimmed
- **Continent** — colored by continent
- **Country** — unique color per country (consistent across sessions)
- **Elevation** — blue (sea level) → red (high altitude)

### US states choropleth (`Shift+U`)

Polygon layer over US states with two display modes:

- **Visited airports** — shaded by number of airports visited in each state
- **Flight count** — shaded by total flights through each state

## URL parameters

The application stores active filters and display settings in the URL. You can copy the URL to share the same view.

Only one airport, route, country, or region can control the map focus.
A new selection clears the other focus selections.
Compatible year and airline filters remain active.

| Parameter | Example          | Description                                                        |
| --------- | ---------------- | ------------------------------------------------------------------ |
| `year`    | `?year=2023`     | Filter to a specific year                                          |
| `airport` | `?airport=LAX`   | Filter to flights through an airport                               |
| `airline` | `?airline=AA`    | Filter to a specific airline                                       |
| `route`   | `?route=JFK-LAX` | Highlight a specific route (route keys are sorted airport codes)   |
| `country` | `?country=US`    | Focus flights and airports involving a country                     |
| `region`  | `?region=US-CA`  | Focus flights and airports involving an ISO region code            |

The map also stores camera, layer, display, and panel settings in the URL. See the **Flights Map URL State** section in the root README for the complete parameter list.

## Sync flight data

You can sync flight data from a Google Sheet. Run this command from the repository root:

```bash
npm run sync-flights
```

The command validates the Sheet and updates `projects/flights/data/flights.csv`.
It reports invalid dates, airport-code syntax, duration fields, and possible duplicates.
It accepts `M/D/YYYY` and `YYYY-MM-DD` dates and writes `M/D/YYYY` dates.
Known airline aliases use their configured names.
Other names remain text, including names that match JavaScript object properties.
Run `npm run build-flights` afterward to regenerate GeoJSON and resolve airport references.

Set `GOOGLE_SHEET_ID` to the document ID. Set `GOOGLE_SHEET_NAME` to select a tab; the default is `Flights`.
Give the Sheet public read access before you run the sync command.
The Sheet must contain `date`, `airline`, `origin`, and `destination` columns.
The `flightNumber` column is optional.
Dates must be from 1990 through one year after the current UTC date.
Airport codes must contain three or four letters. The sync command converts them to uppercase.
Origin and destination must differ.
Invalid dates, airport codes, or duration fields stop the sync before it writes CSV data.
Warnings identify empty airline names, corrected names, possible duplicates, and durations longer than 24 hours.
Review each warning against its source record.

## Basemaps

CARTO globe choices load authenticated tiles directly.
See the shared [basemap configuration guide](../../docs/carto-basemaps.md).
