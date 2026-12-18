# Ski-status season chart and map review

December 18, 2026 · `feature/ski-status`

The review began with the working tree at `5fe6c8b`. Other sessions changed the same files during the review.
The final checks cover the combined implementation through `d7c6190`.
The [guide](../../projects/ski-status/readme.md) describes the controls. The [map proposal](2026-12-18-ski-status-map-views.md) describes possible future work.

## Standards

The [writing rules](../README.md#writing-rules) apply to new and revised prose.
The other findings concern engineering judgment, accessibility and test coverage.

1. **High · Work per animation frame.** A pitched view could allocate millions of chair positions for one lift.
   A 390 × 341 pixel view at Whistler exposed about 252 pixels of Crystal Ridge Express.
   At zoom 15 and 40° pitch, the full projected cable measured more than 505 million pixels.
   The previous calculation allocated about 8.4 million positions. The revised calculation returned four in the same check.
   [The animation](../../src/features/ski-status/mountainMotion.ts) clips visible segments before it generates positions.
   It retains the distance along the original route. The [regression test](../../src/test/skiMountainOverlay.test.tsx) counts position calculations on a long cable.
2. **Repeated setup.** Two [Heavenly browser tests](../../tests/e2e/ski-status.spec.ts) repeated the report and camera setup.
   Both now use `previewHeavenly`. Each test still specifies the report that it checks.
3. **Repeated coordinates.** [The renderer](../../src/features/ski-status/SkiMountainMotion.tsx) split a skier's position into coordinates and immediately rebuilt the point.
   It now passes the position directly.
4. **Duplicate announcements.** The Layers panel and map could announce the same image failure.
   They now share [one notice](../../src/features/ski-status/SkiLayerPanel.tsx). Opening Layers keeps only one active announcement.
5. **Recovery control.** The map could report a relief error while the image layer hid the control for a retry.
   The [layer panel](../../src/features/ski-status/SkiLayerPanel.tsx) keeps **Terrain relief** available under imagery.
6. **Weak provider tests.** The image fixture returned a successful tile for an incorrect request.
   The [browser tests](../../tests/e2e/ski-status.spec.ts) now check the path, collection, capture, band order, scaling and color correction.
   The [catalog tests](../../src/test/resortImagery.test.ts) reject invalid identifiers, coordinates and cloud percentages.
7. **Documentation.** The [imagery study](2026-12-18-ski-status-resort-imagery.md) combined instructions and used “orthophoto” before its definition.
   The revised study separates the steps and keeps the measurements. The guide now includes the imagery tests in its coverage command.

## Spec

The chart request called for Southern Hemisphere months, a subtle line for today and initial selection of the current month.
The chart meets those requirements. The remaining checks use the published [mountain rules](../../projects/ski-status/readme.md#mountain-data-and-status-matching) and sharing behavior.

1. **High · Shared closures.** “A current resort closure stops all motion.”
   Attelas could stop at Verbier and move again after a pan to Bruson.
   The [matcher](../../src/features/ski-status/mountainStatus.ts) applies withdrawals across identical networks in both directions.
   A later timed observation can supersede a timed zero count. A date alone cannot establish that order.
   A partial overlap cannot cancel a verified opening at the other area.
2. **High · Conflicting lift names.** “A lift abbreviation must identify one lift in both lists.”
   A full-name opening could override a closure under **Gondola** at Heavenly.
   The matcher rejects competing records before it accepts the opening.
   The [network tests](../../src/test/skiMountainReports.test.ts) also preserve exact matches for distinct numbered lifts.
3. **Medium · Bulletin dates.** “The map ignores future observations and future retrievals.”
   A future daily bulletin could supply a trail example. An expired bulletin could lose its known date.
   [Observation checks](../../src/features/ski-status/conditions.ts) now compare local dates and preserve the original trail bulletin time.
   The data must come from the same source and retrieval. A lift still needs its own observation time.
   The [mixed-age tests](../../src/test/skiMountainView.test.ts) keep expired openings still when other trails have current reports.
4. **Medium · Lost capture selection.** The guide says a shared link saves the view and layers.
   The map previously stored an older image selection only while the component was active.
   [The URL](../../src/pages/SkiStatus.tsx) now retains the selected capture. A change of area or layer clears it.
   The map offers another date if the saved capture has left the catalog.
5. **Medium · Misleading capture date.** “Keep the date attached to the area it describes.”
   The map could show a capture date outside the image or before any tile arrived.
   MapLibre can finish a series of HTTP 404 responses without a final error or idle event.
   [The layer check](../../src/features/ski-status/skiMapOverlays.ts) looks for drawable tiles and stops polling after 15 seconds.
   It keeps usable tiles during a partial failure. A retry retains the selected date.

### Season chart checks

- The [chart](../../src/features/ski-status/SkiSeasonChart.tsx) shows October through May in the north and April through November in the south.
  Only Coronet Peak and Valle Nevado currently have enough southern data for a chart. Both show the typical season without monthly measurements.
- The marker uses the ski area's local calendar. It sits at the center of the day within an equal-width month column.
  Valle Nevado now uses `America/Santiago`. The previous time zone could advance the date one hour early in July.
- The [component tests](../../src/test/skiStatusComponents.test.tsx) cover February 29, zero readings, missing readings and a manual selection during a refresh.
  At 320 pixels, the browser tests verify July 16 at Coronet Peak and the December 1 cutoff while UTC is still in November.

### Verification

The [local coverage command](../../projects/ski-status/readme.md#local-checks) uses the same source paths for both measurements.
The initial run included 956 tests in 55 files. The final run included 985 tests in 56 files, including the new imagery suite.

| V8 measure | Initial working tree | Reviewed implementation |
| --- | ---: | ---: |
| Lines | 7,598 / 9,075 (83.72%) | 7,736 / 9,214 (83.95%) |
| Branches | 9,031 / 11,424 (79.05%) | 9,220 / 11,630 (79.27%) |
| Functions | 2,163 / 2,541 (85.12%) | 2,190 / 2,565 (85.38%) |
| Statements | 9,307 / 11,354 (81.97%) | 9,479 / 11,531 (82.20%) |

- `npm test` passed 4,617 Vitest tests and 48 Python tests.
- The full ski-status Chromium suite passed 133 tests. The WebKit selection passed 31 tests.
  Both updated imagery cases also passed a separate Chromium run.
- The coverage totals include [SkiStatusMap](../../src/features/ski-status/SkiStatusMap.tsx). Only the browser tests exercise that component.
  V8 unit coverage excludes execution in Playwright.
- TypeScript, ESLint and the Vite production build passed. Vite warned about the deprecated `css.devSourcemap` option.
  The ski page bundle measured 2,141.57 kB after minification. The build warning threshold is 1,400 kB.
  With gzip, the first build measured 450.98 kB. The verification build measured 450.97 kB.
- Provider tests used intercepted responses and a test key. The checks did not verify production credentials or hosted service availability.
  The [imagery study](2026-12-18-ski-status-resort-imagery.md#implementation-and-limits) records separate provider observations.

**Standards** had seven findings, led by excessive animation work. **Spec** had five, led by inconsistent closures and conflicting lift reports.
