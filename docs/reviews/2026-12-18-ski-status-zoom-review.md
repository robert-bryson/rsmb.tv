# Ski-status zoom, resort previews and motion

December 18, 2026

The review covered the uncommitted changes on `feature/ski-status` at `9b2b195`.
It included the new mountain preview hook and its tests.
The [map guide](../../projects/ski-status/readme.md#mountain-view) describes the revised controls.
The two sections use different criteria. Some findings overlap.

## Standards

### Documented behavior

1. **The 2D control and the camera could disagree.**
   Shift+Up tilted a 2D preview by 10°. A link at zoom 10.25 with a 20° pitch lost its 3D setting.
   Back and Forward could restore a camera without changing the selected control.
   The [map](../../src/features/ski-status/SkiStatusMap.tsx) now applies the pitch limit to the preview.
   It restores the perspective from a saved camera. Regular zoom changes preserve the user's choice.
   See [camera history](../../projects/ski-status/readme.md#mountain-view).
2. **The map treated an unknown age as an expired report.**
   An undated Sky Express record and a separate, undated Maggie's report could both supply motion examples.
   The [age check](../../src/features/ski-status/conditions.ts) now distinguishes expired records from unknown and future times.
   Every record must have expired before a list can supply examples.
   See [operating status and terrain](../../projects/ski-status/readme.md#operating-status-and-terrain).
3. **An unrelated tile request could delay a resort change.**
   The map waited for all sources to finish. A slow snow tile could leave the previous resort's key on the screen.
   The map now checks the visible ski lines after movement stops and when the ski tiles arrive.
   A [browser test](../../tests/e2e/ski-status.spec.ts) holds the snow tile until the previous preview disappears.
4. **A failed mountain download could disable the preview indefinitely.**
   The [loader](../../src/features/ski-status/useMountainView.ts) retained a failed result across visits.
   It now keeps a successful download and discards a failed result when the user leaves.
   **Retry mountain** repeats the request at the same camera position.
5. **The preview omitted landmark names.**
   Compact map labels omitted names. The [layer panel](../../src/features/ski-status/SkiLayerPanel.tsx) listed them only in the fitted view.
   The preview now lists landmarks in **Layers** and keeps the marker controls and local difficulty key.
6. **The guide offered a control after it disappeared.**
   Zooming out of the fitted view removes **Previous view**.
   The [instructions](../../projects/ski-status/readme.md#mountain-view) now explain the two exits and give separate steps for the animation switch.
   See the [writing rules](../README.md#writing-rules).

### Engineering judgments and test coverage

7. **An operator's black diamond could lose its outline.**
   The preview compared the run color with one palette. A dark `#101926` line could have a `#18181b` outline.
   The [style](../../src/features/ski-status/resortTerrain.ts) now recognizes both advanced colors.
   The [test](../../src/test/skiMountainReports.test.ts) evaluates the MapLibre expression for operator and mapped grades.
8. **Status and motion repeated the same report checks.**
   Separate functions checked the area, report date and inventory. Expired lists also repeated the name match.
   The [matcher](../../src/features/ski-status/mountainStatus.ts) now classifies each inventory once.
   Examples stay separate from operator observations.
9. **The map repeated the terrain settings during recovery.**
   Initial setup and retry now use the same view, report and focus settings.
   The [source test](../../src/test/skiResortTerrainMap.test.ts) checks that changing views keeps the terrain archive.
10. **The coverage command omitted the preview hook test.**
    A preference test changed a boolean without delaying the report.
    The [local checks](../../projects/ski-status/readme.md#local-checks) now include the hook and data plugin.
    A browser test holds the full report and checks that missing trails cannot start illustrative motion.

## Spec

### Incorrect behavior

1. **P1 — A known closed lift could move after a pan.**
   Six resort pins share terrain group 418. The preview used only the nearest pin's report.
   A Verbier closure for Attelas disappeared when the camera moved to Bruson.
   The map now matches observations across identical terrain groups and retains the operator and local time.
   A current closure wins a conflict. A partial overlap cannot transfer a status by name alone.
   The [regression test](../../src/test/skiMountainReports.test.ts) uses the published Verbier and Bruson networks.
2. **P2 — The 3D surface could arrive after the zoom.**
   Pitch changed during the gesture. The surface waited for the camera to stop.
   The map now switches the surface as the camera crosses the transition threshold.
   A browser test checks the surface during an uninterrupted zoom from level 9 to 12.5.
3. **P2 — Saved partial tilts and overhead controls could disagree.**
   A camera partway through the zoom transition now restores the 3D surface.
   Browser tests cover the keyboard, wheel input, Back, Forward and a shared link at zoom 10.25.
4. **P2 — A newer zero count could leave an older opening in motion.**
   A report at 18:00 with zero open lifts and runs could retain openings from 17:30.
   The [status tests](../../src/test/skiMountainView.test.ts) check both map modes.
   A newer zero cancels earlier openings. A later observation can confirm a reopening.

### Partial coverage

5. **P2 — A failed preview had no retry.**
   The map now offers a retry after a failed download. The browser test returns HTTP 503 before a successful response.
   It checks the camera, landmarks and marker controls after recovery.
6. **P3 — The key could describe motion on an empty canvas.**
   At zoom 11, Whaleback's longest projected route was about 35 pixels. The desktop minimum was 46 pixels.
   The [animation](../../src/features/ski-status/SkiMountainMotion.tsx) now reports which routes fit the screen.
   The key asks for a closer zoom when all visible routes are too short.
   Offscreen examples cannot change the key for visible, reported openings.
7. **P3 — A gold station could cover a gray lift.**
   The station tiles lack a reliable link to individual lifts.
   The map hides these points in a preview group with a lift closure. Other groups keep their station colors.
8. **P3 — A compact report could suppress every example during an outage.**
   The compact report includes every reporting area but omits trail records.
   A resort absent from this report can still show examples in **All resorts**.
   A listed resort waits for the full report before it can use examples.

## Verification

Three new Chromium cases failed before the fixes. They covered the keyboard tilt, the partial 3D link and the missing retry.
All three passed after the fixes.

| Check | Result |
| --- | --- |
| TypeScript, ESLint and Vite production build | Passed |
| Repository tests | 4,577 Vitest tests and 48 Python tests passed |
| Ski-status tests with V8 coverage | 948 passed |
| Chromium with the full terrain archive | 128 passed |
| WebKit with the full terrain archive | 45 focused and smoke tests passed |

Before the review, 4,567 Vitest tests passed. The review added ten unit tests and five browser tests.
The [coverage command](../../projects/ski-status/readme.md#local-checks) measured 7,562 of 9,040 lines (83.65%) and 8,969 of 11,362 branches (78.93%).
The mountain status matcher, preview hook and resort terrain module each reached 100% line coverage.
These figures exclude browser tests. Playwright exercises the map component directly.
The browser checks use fixed reports and synthetic elevation tiles, including a ridge that hides a lift top.

### Local data check

The catalog contained 598 areas and 574 mapped networks.
At 09:32 UTC, a local check used the cached report file with the prefix `reports-cc315ccfb4d8`.
It checked 28,882 candidate paths across both motion modes before screen clipping.
No moving path had a matched closure, hold or scheduled opening. Every path in the reported mode had a current open match.
Networks with identical sets of terrain groups had identical lift and run data.

The local map used cached reports and the full terrain archive.
Palisades Tahoe showed illustrative motion in 2D and 3D.
Heavenly had undated records from a different source than its daily bulletin. The map kept those routes still.
These observations describe the local snapshot during the review.

**Summary** — Standards had 10 findings. The worst treated unknown report ages as expired. Spec had 8 findings. The worst animated a closed lift.
