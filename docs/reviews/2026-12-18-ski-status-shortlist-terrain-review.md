# Ski-status shortlist, map and terrain review

December 18, 2026 · `feature/ski-status` · Base commit `08a82f3`

This review covers the pending shortlist, mountain camera and terrain changes.
The checks used a separate copy of those files to exclude later work on regions and extra trails.
The [guide](../../projects/ski-status/readme.md#compare-resorts-for-a-trip) describes the controls.
The [map plan](2026-12-18-ski-status-map-views.md) defines the intended behavior.

## Standards

The review found nine issues. The highest risk was a lift count that appeared current without enough evidence.

1. **Lift reports.** The shortlist omitted the observation time and service warning.
   It now uses the [same service summary](../../src/features/ski-status/SkiStatusLabel.tsx) as resort details.
2. **Road reports.** A feed outage hid a saved bulletin for the selected route.
   The shortlist keeps the bulletin, its time and the **Last reported** label.
3. **Selection.** A location filter could clear a pinned selection after a skier left the mountain view.
   The map now retains the pinned resort and identifies it outside the filtered results.
4. **Keyboard navigation.** A skip link targeted a hidden panel. Focus could also stay in the hidden table.
   Both paths now lead to the visible comparison.
5. **Map sources.** The daily snow preview hid the operator link when the operating status was unknown.
   The preview keeps the link beside the forecast.
6. **Sort fields.** The results could hide the operating status used for sorting.
   They now show that value. Dated forecast headings identify the day. Report headings identify the latest report.
7. **Downloads.** Opening the shortlist requested the full trail inventory.
   The compact report already contains the lift observations. The shortlist now uses that report.
8. **Parking.** The first lot in a resort record could belong to another entrance.
   The shortlist now requires a match between the arrival and the parking record.
9. **Pass terms.** Two descriptions of the same pass could disagree.
   [One formatter](../../src/features/ski-status/passRules.ts) supplies the limits, shared days and reservation rules for both views.

## Spec

The review found eight issues. The highest risk was a parking rule for the wrong entrance.

1. **Stagecoach Lodge.** The shortlist could apply the California Lodge parking rules to Stagecoach.
   It now lists all resort lots separately when the selected approach has no verified lot.
2. **Trip date.** The shortlist used the selected day. The results and full table used a rolling 24-hour forecast.
   [Forecast selection](../../src/features/ski-status/browse.ts) now keeps the local day, hours, location and source together through sorting and CSV export.
3. **Season closures.** Hiding today's status for a future trip also hid closures for the entire season.
   Season notices now remain visible on the shortlist, map preview and results.
4. **Zoom out.** A pinned resort outside the location filter disappeared from the map selection.
   Zooming out retains the resort and the shortlist.
5. **Shared approach.** The route in a shared link could disappear when the skier closed the details.
   The shortlist now follows the approach in the URL during navigation.
6. **Official conditions.** The forecast preview could leave a skier without a link to check conditions.
   The map keeps the official link when the report is missing.
7. **Last pin.** After removal of the last resort, **Compare** could do nothing.
   It now opens the full table.
8. **Report size.** A three-resort comparison could download all named trails.
   The page now waits until a view needs those records.

## Additional checks

- A scaled map used different points for wheel and pinch gestures.
  The [camera](../../src/features/ski-status/mountainZoom.ts) now converts both gestures to map pixels. It skips the adjustment for a hidden canvas.
- The [terrain importer](../../projects/ski-status/scripts/build-resort-terrain.py) now rejects duplicate keys, invalid map links, malformed identifiers and invalid coordinates.
  It checks the UTC source time and hashes the bytes it read.
- A trip notice appeared in site search as a live update.
  The revised notice tells skiers to check the time on each road report and camera image.

## Terrain verification

The [source review](../../projects/ski-status/research/terrain-sources-2026-12-18.md) records the ten additions.
The new archive covers 584 of 598 areas. All 574 previous mountain views stayed the same.
The Heavenly and Lake Louise groups still match the browser fixture.

The rebuild used the December 13 OpenSkiData snapshot, 80 reviewed OpenStreetMap ways and the existing verified entrances.
The PMTiles archive, terrain index, mountain views, base records and locations matched byte for byte.
The archive SHA-256 is `fbf90a85a1716b851731745ed268cb9d9261e98d001898daaabcdaa640b54d03`.

## Test coverage

The same ski-status coverage selection ran before and after the review.
The selection covers the ski page, feature code, ski scripts and shared ski modules.
The suite grew from 1,000 to 1,016 tests.

| Measure | Before | After |
| --- | ---: | ---: |
| Statements | 81.64% | 82.35% |
| Branches | 78.64% | 79.57% |
| Functions | 85.36% | 86.06% |
| Lines | 83.34% | 83.99% |

The [zoom tests](../../src/test/skiMountainZoom.test.ts) exercised all 41 camera branches.
The [trip tests](../../src/test/skiStatusTrip.test.tsx) cover zero snowfall, missing days, export permission, closures, pass limits, road reports and parking.
The [page tests](../../src/test/skiStatusPage.test.tsx) cover keyboard focus, selection and compact report requests.

The full repository suite passed 4,652 Vitest tests and 55 Python tests.
TypeScript, ESLint and the production Vite build passed.
The ski page measured 803.58 kB, the catalog 1,240.32 kB and the shortlist 11.42 kB before compression.
Each file stayed below the existing 1,400 kB limit.

The [browser suite](../../tests/e2e/ski-status.spec.ts) passed 139 of 140 Chromium scenarios on the first run with three workers.
One scenario reached the five-second map loading timeout before it could check the camera.
It passed three consecutive runs with one worker and the same timeout.
All 34 selected WebKit scenarios passed, including the phone shortlist and daily snow preview.
