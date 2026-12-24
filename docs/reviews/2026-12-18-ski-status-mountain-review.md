# Ski-status mountain view, lift reports and terrain import

December 18, 2026

The review covered the uncommitted changes on `feature/ski-status` at `aa515ee`.
Commit `92b11f9` contains the implementation and corrections.
The [map guide](../../projects/ski-status/readme.md#mountain-view) describes the controls.
The [design study](2026-12-17-ski-status-terrain.md) records earlier measurements and proposals.
The two sections below use different criteria. Some findings overlap.

## Standards

### Documented requirements and behavior

1. **A stalled request could block all recovery.**
   The old reader trusted the response type and kept a second request cache.
   Missing coordinates could reach the camera and drawing code.
   The [reader](../../src/features/ski-status/mountainNetwork.ts) now follows the [shared validation rules](../shared-modules.md#validation).
   It checks the area ID, coordinates, ranges, paths and seat counts.
   The request stops after 12 seconds. **Refit mountain** can then retry the request.
2. **The overview misidentified lifts and trails.**
   At Big SNOW, four lift lines appeared as Nordic trails when no lift qualified for an uphill arrow.
   The [importer](../../projects/ski-status/scripts/build-resort-terrain.py) now separates lifts from trails.
   It preserves the activity, grade and grading system for the trail overview.
3. **The map ignored selections on visible overview lines.**
   The [selection code](../../src/features/ski-status/resortTerrain.ts) searched only the detailed tile layers.
   Whistler can open below zoom 11 on a phone.
   The [browser test](../../tests/e2e/ski-status.spec.ts) now selects Sky Express at zoom 10.75.
   It checks the capacity, status, source and local time.
4. **The labels used a second set of rules for screen geometry.**
   The [label code](../../src/features/ski-status/SkiMountainLabels.tsx) now uses the [shared helpers](../../src/maps/screenGeometry.ts).
   It measures the space for controls, warnings and the status key again when their size changes.
5. **Several instructions in the design study combined actions.**
   The [writing rules](../README.md#writing-rules) specify one action per instruction.
   The revised study separates the steps and identifies the original map. Its measurements remain reproducible.
6. **The importer accepted private lifts and tubing facilities as arrival points.**
   The access field missed a private lift at Whitefish. Tubing lifts also qualified at Camelback, Berkshire East and Nordic Mountain.
   The [base selection rules](../../projects/ski-status/readme.md#area-and-base-selection) now check access, lift type and explicit names.
   The same checks apply to uphill paths.
   Two inferred bases changed at Bear Creek and Brandywine. Verified entrances and lodge coordinates stayed in place.
7. **An undated trail could inherit the date of a separate retrieval at the same URL.**
   The [age check](../../src/features/ski-status/conditions.ts) now compares the source and retrieval time.
   The popup shows the source and local observation time. A daily bulletin can supply only a date.
8. **The recovery instructions could identify the wrong elevation source.**
   A single failure flag covered both surface height and shading.
   The [map](../../src/features/ski-status/SkiStatusMap.tsx) now identifies the failed source and gives the retry steps for that source.

### Engineering judgments

9. **An unnamed lift could acquire a number absent from its tile.**
   The overview now uses the lift name available in the detailed map.
   A reference number alone cannot establish a lift match.
10. **Three implementations chose difficulty colors.**
   The map, moving symbols and key now use the [same palette rules](../../src/features/ski-status/resortTerrainData.ts).
11. **The camera, labels and animation each defined a small screen.**
   All three now use the same [size check](../../src/features/ski-status/mountainView.ts).
12. **Three browser tests generated the same elevation tile.**
   One [fixture](../../tests/e2e/ski-status.spec.ts) now produces a flat surface or a test ridge.
13. **Some lift names disagreed with the seat count.**
    The source listed two seats for Powder Puff Quad and East Peak Triple Chair.
    The importer omits conflicting counts. A hollow chair indicates unknown capacity.

## Spec

1. **One closure could affect two different trails.**
   Summit East has a downhill run and a Nordic trail called Hidden Valley.
   The importer keeps both on the map. It excludes the shared name from individual status matches.
   Sections of a single run can still share a report.
2. **Some closed lifts stayed gold.**
   At Cypress, the report omitted “Quad” from Eagle Express and Lions Express.
   The [matcher](../../src/features/ski-status/mountainStatus.ts) accepts a unique suffix match.
   At Big Sky, the mapped seats must confirm the number in a name such as “Lone Moose 3”.
3. **Unnamed station points hid closed lift lines and intercepted taps.**
   This affected both terminals of Dakota 3 at Big Sky.
   Mountain view hides station dots without a reliable lift association. The upper lift marker and arrows now follow the closure color.
4. **The skier color could contradict the operator's grade.**
   Brighton reported Backdoor and Evergreen as blue. Their mapped grades gave green and black.
   A current, unambiguous operator color now applies to the downhill line, skier and popup. A closure takes priority.
5. **Moving symbols could appear on the wrong side of a ridge.**
   The [projection code](../../src/features/ski-status/mountainView.ts) checks where a screen point meets the visible surface.
   The [animation](../../src/features/ski-status/mountainMotion.ts) skips covered sections.
   A test ridge hides the upper lift station in 3D. The station returns in 2D.
6. **Previous view could lose the browsing angle or position.**
   The map now saves the camera before it sets the overhead pitch to zero.
   It keeps that camera through Back and Forward within the same mountain.
   A test starts at zoom 7.75, bearing 15° and pitch 20°. It checks the return camera after a change to 3D.
7. **A wide resort could open with visible lifts that did not respond.**
   The [map guide](../../projects/ski-status/readme.md#mountain-view) lets visitors select a lift to see its status.
   The map now checks overview lines below zoom 11. At zoom 11 and above, it checks the detailed tiles.
8. **An elevation error hid the status key.**
   The map now shows both the key and the warning.
   The [overlay code](../../src/features/ski-status/skiMapOverlays.ts) removes the 3D surface independently of shading.
   A test reloads the surface with shading off.
9. **The 2D view could tilt.**
   A shared link or a keyboard command could change the pitch while the map still displayed **2D**.
   The overhead view now limits pitch to zero. The map restores its usual pitch limit on exit.

### Additional checks

- Remote Nordic trails reduced the width of seven lifts at Camp Fortune to about 11 pixels on a phone.
  The camera now fits the main slopes at lift-served areas. Nordic centers retain the full trail outline.
- Back could restore the selected area's URL while its details stayed closed.
  The [search hook](../../src/hooks/useSearchQuery.ts) now restores the selection when Back cancels an unfinished navigation.
  The [regression test](../../src/test/searchTransition.test.tsx) suspends the new route to reproduce the timing.
- The phone chart test now measures both bars in one layout. The local time check accepts the punctuation each browser uses.

## Verification

The local import used the December 13 OpenSkiData snapshot.
The rebuilt locations, bases, mountain data and terrain index matched the files in this change.
The terrain archive retained its checksum.
The production build contained 574 area files. Each matched its [source record](../../projects/ski-status/data/resort-mountains.json).
The full download matched the source file byte for byte. The other 24 areas use an arrival view.

| Production file | Size before compression |
| --- | ---: |
| Heavenly | 46,306 bytes |
| Whistler Blackcomb, the largest area file | 169,738 bytes |
| Full mountain download in map credits | 10,689,895 bytes |

The map requests a single area file when a visitor opens a mountain.
The browser test checks this request at Heavenly.
The Vite build still warns about the 2,140 kB ski page bundle and the deprecated `css.devSourcemap` setting.
The installed Tailwind plugin reads that setting. The mountain data files ship separately from the page bundle.

TypeScript, ESLint and the Vite production build passed.
All 4,558 Vitest tests and 48 Python tests passed. The run used five Vitest workers.
All 120 ski-status tests passed in Chromium with retries off. All 18 focused WebKit tests passed.
The local browser tests used the full ski archive with live reload off.

### Unit test coverage

The two coverage runs used the same final source, V8 provider and ten files.
The first run used the original ski test cases with the updated types.
The second added the review tests and the production plugin test.
These figures exclude the browser tests.

| Vitest measurement | Original cases | Expanded cases |
| --- | ---: | ---: |
| Passing tests | 391 | 423 |
| Lines | 289 / 1,260 (22.93%) | 619 / 1,260 (49.12%) |
| Branches | 369 / 1,465 (25.18%) | 566 / 1,465 (38.63%) |

The [map component](../../src/features/ski-status/SkiStatusMap.tsx) has no direct Vitest coverage.
The Playwright tests exercise the component in a browser.
Direct line coverage reached 100% for the network reader, status matcher and motion calculations.

A separate measurement compared the working files before and after the review.
It included the layer panel, report logic and tests under `scripts/ski`.
The file count changed from 11 to 12 when the network reader became a separate module.
Line coverage rose from 35.13% to 56.23%. Branch coverage rose from 36.88% to 46.37%.
The table uses a fixed set of files to isolate the effect of the tests.

Run these commands from the repository root to repeat the checks.

```bash
npm run typecheck
npm run lint
VITEST_MAX_WORKERS=5 npm test

measure_mountain_coverage() {
    node_modules/.bin/vitest run src/test/ski* "$@" --coverage.enabled --coverage.provider=v8 \
        --coverage.include='src/features/ski-status/*[mM]ountain*' \
        --coverage.include='src/features/ski-status/resortTerrain.ts' \
        --coverage.include='src/features/ski-status/skiMapOverlays.ts' \
        --coverage.include='src/features/ski-status/SkiStatusMap.tsx' \
        --coverage.include='scripts/ski-mountain-data-plugin.ts'
}

measure_mountain_coverage \
    --exclude='src/test/skiMountainNetwork*' --exclude='src/test/skiMountainReports*' \
    --exclude='src/test/skiMountainOverlay*' \
    -t '^(?!.*(?:hides segments behind a ridge|keeps a separately fetched trail list|updates the elevation range without|can switch off hillshade)).*'
measure_mountain_coverage scripts/ski-mountain-data-plugin.test.ts
```

See the [browser test instructions](../../projects/ski-status/readme.md#terrain-fixture) for local assets.
The ridge test uses synthetic elevation. The report tests use fixed operator data and times.
These checks cannot establish current lift operations or verify every real slope.
