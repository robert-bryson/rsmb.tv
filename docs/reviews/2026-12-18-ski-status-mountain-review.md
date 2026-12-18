# Ski-status mountain view, lift reports and terrain import

December 18, 2026

The review covered the uncommitted changes on `feature/ski-status` at `aa515ee`.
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

### Engineering judgments

6. **An unnamed lift could acquire a number absent from its tile.**
   The overview now uses the lift name available in the detailed map.
   A reference number alone cannot establish a lift match.
7. **Three implementations chose difficulty colors.**
   The map, moving symbols and key now use the [same palette rules](../../src/features/ski-status/resortTerrainData.ts).
8. **The camera, labels and animation each defined a small screen.**
   All three now use the same [size check](../../src/features/ski-status/mountainView.ts).
9. **Three browser tests generated the same elevation tile.**
   One [fixture](../../tests/e2e/ski-status.spec.ts) now produces a flat surface or a test ridge.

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

### Additional checks

- A failed shading request hid the status key. The map now shows both the key and the warning.
  The [overlay code](../../src/features/ski-status/skiMapOverlays.ts) removes the 3D surface independently of shading.
  The overhead view blocks pitch changes from a shared link or keyboard input.
- Remote Nordic trails reduced the width of seven lifts at Camp Fortune to about 11 pixels on a phone.
  The camera now fits the main slopes at lift-served areas. Nordic centers retain the full trail outline.
- The access field missed a private lift at Whitefish. Tubing lifts also qualified at Camelback, Berkshire East and Nordic Mountain.
  The importer now checks access, lift type and explicit names.
  Two inferred bases changed at Bear Creek and Brandywine. Verified entrances and lodge coordinates stayed in place.
- The source listed two seats for Powder Puff Quad and East Peak Triple Chair.
  The importer omits conflicting counts. A hollow chair indicates unknown capacity.
- An undated trail could inherit a date from a separate retrieval at the same URL.
  The [age check](../../src/features/ski-status/conditions.ts) now compares the source and retrieval time.
  The popup shows the source and local observation time. A daily bulletin can supply only a date.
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

The two Vitest runs used the same final source, V8 provider and ten files.
The first run used the original ski test cases with the updated types.
The second added the review tests and the production plugin test.
Browser tests exercise the main map component separately. Their execution does not count toward these figures.

| Vitest measurement | Original cases | Expanded cases |
| --- | ---: | ---: |
| Passing tests | 391 | 423 |
| Lines | 289 / 1,260 (22.93%) | 619 / 1,260 (49.12%) |
| Branches | 369 / 1,465 (25.18%) | 566 / 1,465 (38.63%) |

Run these commands from the repository root to repeat the checks.

```bash
npm run typecheck
npm run lint
npm test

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
