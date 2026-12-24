# Ski-status code review

18 December 2026 · Branch `feature/ski-status` · Base `44e99954`

The review covers the changes after the base commit. It includes the new files.
The [popup plan](2026-12-18-ski-status-map-popups.md#build-plan) has six steps.
The [project guide](../../projects/ski-status/readme.md) also specifies behavior for road reports, cameras and visitor sites.

A tile is one part of the map. A single lift or run can cross several tiles.
A preview appears on hover or keyboard focus. A selection stays open until the user closes or replaces it.

## Standards

### 1. A hosted page could request personal camera images

**High.** The Copper Mountain record says to confirm public reuse. The image list allowed all six snapshots on every host.
The hosted frame policy also allowed players that only work on a local host.

[Camera policy](../../src/features/ski-status/cameraPolicy.ts) checks the exact host name.
[Camera selection](../../src/features/ski-status/resortCameras.ts) routes personal feeds to the operator gallery on other hosts.
The [hosting policy](../../customHttp.yml) omits the local players.
[Camera tests](../../src/test/skiCameraMap.test.ts) cover the six snapshots. The [header checks](../../scripts/__tests__/amplifyConfig.test.ts) compare the full frame list.

### 2. The feed reader accepted conflicting gallery records

**High.** Two manifests with the same publication time could contain different camera frames.
The reader compared only the provider records.
[The reader](../../src/features/ski-status/driving-feed.ts) now compares the complete validated manifest.
[Regression tests](../../scripts/ski-driving-feed.test.ts) change a frame while keeping the publication time and providers constant.

**Deployment decision.** Older readers can reject the new provider names or the gallery fields.
The [deployment instructions](../../projects/ski-status/readme.md#deployment-order) put the reader first.
The [release task](../../projects/ski-status/TODO.md#separate-rollouts) covers hosted verification.

### 3. The camera weather cache used a separate eviction rule

**Medium.** The [shared module guide](../shared-modules.md#browser-data-requests) specifies common caching behavior.
The preview retained up to 128 estimates in insertion order. An idle page retained expired values.

[The expiry cache](../../src/data/expiryCache.ts) removes expired values and retains up to 32 recently used entries.
[JSON requests](../../src/data/fetchCache.ts) and [camera estimates](../../src/features/ski-status/SkiCameraConditions.tsx) use separate instances.
The preview keeps its own cancellation signal, size limit, model time check and rate limit.
[Tests](../../src/test/skiCameraFeed.test.tsx) cover late responses, reuse, expiry and a rate limit across cameras.

### 4. Camera records lacked placement evidence

**Medium.** The [guide](../../projects/ski-status/readme.md#access-routes-and-webcams) requires a note for a bearing or an approximate area.
The Butternut Carpet location and three Wolf Creek bearings lacked this evidence.
The [seasonal records](../../projects/ski-status/research/resort-access-2026-27.json) now explain each choice.
The [source test](../../projects/ski-status/tests/test_terrain_snapshot.py) reads the records before the browser removes research notes.

### 5. Three collectors repeated the same camera checks

**Medium.** The New York, Minnesota and Colorado parsers repeated site parsing, owner checks, regional checks and image selection.
[The shared parser](../../projects/ski-status/scripts/driving-parsers.ts) keeps the agency rules separate.
Colorado still requires a capture time and a credit. [Parser tests](../../scripts/ski-driving.test.ts) check the permitted image paths.

### 6. The aerial report could show the wrong scale

**Medium.** The input check measured only the diagonal. A rectangular crop can have the same diagonal as a square.
[The importer](../../projects/ski-status/scripts/visitor_facilities.py) now checks both sides of the 450 m square and the capture date.
[The report](../../projects/ski-status/scripts/visitor_aerial_report.py) validates area identifiers and links before it creates the local HTML file.
[Tests](../../projects/ski-status/tests/test_visitor_facilities.py) include a distorted crop, malformed dates, unsafe links and escaped labels.

## Spec

### 1. A drag could open a pin

**High.** Step 1 requires “cancel on drag or pinch.”
A browser can send a click when a drag ends on the original button.
[Pointer handling](../../src/features/ski-status/mapPreview.ts) tracks the entire movement and pointer cancellation.
[The map](../../src/features/ski-status/SkiStatusMap.tsx) suppresses the resulting pointer click. Keyboard activation stays available.
[Interaction tests](../../src/test/skiMapInteractions.test.tsx) include a return to the starting point and a second finger.

### 2. A run could lose its selected sections

**High.** Step 1 requires “Group duplicate tile pieces before ranking.”
The picker kept only one section. The animation path can also represent a different section of the same run.
[Terrain selection](../../src/features/ski-status/resortTerrain.ts) retains distinct paths and uses the shortest screen distance.
Only an explicit selection queries the other loaded tiles. A unique lift can use its complete route.
[The importer](../../projects/ski-status/scripts/build-resort-terrain.py) writes a source identifier for future archives.

**Original limit.** The archive at review time lacked those identifiers. The fallback uses the terrain group, feature type, name, activity, grade and lift type.
Two lines with identical attributes can still share an outline. Unloaded tiles do not contribute to the outline.
[Geometry tests](../../src/test/skiMapPreview.test.ts) cover separate IDs, grades, activities, fragments and stations.

**December 18 follow-up.** The [rebuilt archive and browser fixture](../../projects/ski-status/readme.md#runs-and-lifts-at-resort-zoom) carry IDs on all four layers.
The [selection tests](../../tests/e2e/ski-status.spec.ts) check that the outline excludes a second run with the same name, activity and grade.
The outline still uses only the tiles loaded at selection time.

### 3. A selection could lose the correct lift report

**High.** Step 2 requires “Click, touch and keyboard show the same report.”
The local network can arrive after selection. A neighboring mountain can also own the current map center.
[The report](../../src/features/ski-status/SkiFeatureDetails.tsx) uses the selected feature's mountain and retains the matching network during a pan.
A station does not inherit the status of a lift with the same name.
[Report tests](../../src/test/skiFeatureDetails.test.tsx) cover delayed loading, source links, chair capacity and report age in both status modes.

### 4. Focus and labels could disappear on refresh

**Medium.** Step 3 requires “Restore the invoking row, menu or pin where possible.”
[Place details](../../src/features/ski-status/SkiResortPlaces.tsx) focus the heading on selection.
Close returns focus to the original visible control or the map.
[Group buttons](../../src/features/ski-status/SkiAreaGroups.tsx) keep their identity across updates.
Escape dismisses the active overlay first. The [guide](../../projects/ski-status/readme.md#map-layers-and-sources) now gives this order.

### 5. Pass previews could hide the reason for a match

**High.** Step 4 requires “All eight marker modes and region coverage agree across surfaces.”
A resort that matched Epic could show only an unrelated Ikon restriction.
[Marker facts](../../src/features/ski-status/markerFacts.ts) check the product family before displaying its terms.
A shared resort can show an included pass and a blackout on another product.
[Tests](../../src/test/skiMarkerFacts.test.tsx) cover both combinations.
The pass key also uses list items. [Site search](../../scripts/__tests__/siteSearch.test.ts) no longer displays the entire key as a report.

### 6. A shortlist could request every provider and miss a usable camera

**Medium.** Step 5 calls for limited incidental work. The guide promises the “nearest eligible view on the selected approach.”
Comparing two providers triggered the same request as the whole driving map.
[The hook](../../src/features/ski-status/useSkiDriving.ts) requests a stable set of providers for the selected resorts.
[The camera search](../../src/features/ski-status/drivingView.ts) checks eligibility before applying the eight-item display limit.
[Request tests](../../src/test/useSkiDriving.test.ts) and [camera tests](../../src/test/skiStatusDriving.test.ts) include reordering and a ninth camera.

### 7. A recent inventory could contain an undated image

**High.** The [driving plan](../../projects/ski-status/driving-map-plan.md) says “Show an image only with a valid capture time and reuse terms.”
The inventory time establishes when the collector checked the list. It cannot establish the age of the image.
[The image filter](../../src/features/ski-status/drivingView.ts) rejects future times and images older than one hour.
The hosted page also rejects undated images. The agency link remains available.
Local review permits undated images from specific agency routes. The code cannot independently establish permission to reuse an image.

### 8. Device and skier validation remains open

**Partial.** Step 6 calls for testing “with skiers.”
Browser emulation covers viewport size, pointer events, focus and layout. It cannot measure outdoor readability or task success on a real phone.
The [release checklist](../../projects/ski-status/TODO.md) tracks physical device checks.
The [research plan](2026-12-18-ski-status-map-popups.md#how-to-decide-whether-it-improved) defines the skier tasks.

## Verification

The [ski-status coverage command](../../projects/ski-status/readme.md#local-checks) used the same file filters before and after this review.
The baseline includes the changes already present at the start of the review.

| Measure | Before | After |
| --- | ---: | ---: |
| Ski-status tests | 1,115 | 1,145 |
| Statements | 79.10% | 80.78% |
| Branches | 75.44% | 77.02% |
| Functions | 81.00% | 82.30% |
| Lines | 80.87% | 82.74% |
| Lines without coverage | 2,100 | 1,926 |

- The full suite passed 4,781 Vitest tests across 311 files. The Python suites passed 18 temperature tests and 53 ski tests.
- TypeScript and ESLint passed. Vite built the production bundle with local ski assets and test map keys.
- [Playwright](../../tests/e2e/ski-status.spec.ts) passed 61 scenarios in Chromium and the same 61 in WebKit.
- Touch tests used 320 × 568, 390 × 844 and 844 × 390 viewports. Tests used local terrain and simulated network responses.
- The local [aerial report](../../projects/ski-status/research/visitor-facilities/aerial-review/README.md) rendered from the archived images.
- The 412 place files contain 1,509 pins, 1,693 menu entries and 183 parking outlines. These counts describe the files.
- The [inventory check](../../projects/ski-status/scripts/visitor_facilities.py) verified all 403 areas outside the nine-area pilot.
- The [village sample](../../projects/ski-status/research/visitor-facilities/village-review/README.md#placement-checks) located 32 of 45 selected labels. The sample does not establish field accuracy.

**Scope decision.** The working tree also contained the region comparison, driving collectors, visitor surveys, place files and research reports.
The same branch commit includes them as requested. This review did not publish a feed, replace the terrain archive or deploy the site.

**Summary** — Six standards findings. The main risk was hosted access to personal camera feeds. Eight specification findings. The main risk was a misleading lift selection or report.
