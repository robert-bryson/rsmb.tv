# Short links and ski-status implementation review

23 December 2026 · Branch `feature/ski-status` · Base `2c7c640e`

This review covers the tracked changes and new files in the working tree.
The [short link proposal](2026-12-23-short-urls.md) describes the public routes.
The [ski-status guide](../../projects/ski-status/readme.md) specifies the map, search, and camera behavior.
The review found two release blockers. Both failed existing checks before the fixes.

## Standards

### 1. Release blocker · The response headers exceeded the client limit

The camera policy alone used approximately 32,000 bytes.
The local release client rejected the headers before it could read the HTML.
Increasing the Node limit would leave other clients exposed to the same failure.

The [HTTP policy](../../customHttp.yml) now lists approved camera hosts.
The [build plugin](../../scripts/camera-policy.ts) restricts image and player paths in each document.
The browser enforces both policies. The path rules appear before resource links.
Personal camera sources stay out of the public lists.

The common response headers now use 13,205 bytes.
The [header tests](../../scripts/__tests__/amplifyConfig.test.ts) enforce a 14 KiB budget and reject missing camera hosts.
The [build tests](../../scripts/__tests__/productionBuild.test.ts) check the paths and declaration order in every generated page.

### 2. Release blocker · The search directory exceeded the JavaScript budget

The generated feature module used 1,470,119 bytes. The [build limit](../../scripts/__tests__/productionBuild.test.ts) is 1,400,000 bytes per JavaScript file.
The [visitor data plugin](../../scripts/ski-visitor-data-plugin.ts) now emits a JSON file with a content hash in its name.
The first search or a saved query loads the directory. This change removes the need to compile the data as JavaScript.
The [browser check](../../tests/trips/metadata.spec.ts) interrupts the first request and verifies recovery on focus.

### 3. Data integrity · Empty camera results replaced a valid inventory

A response could have the correct outer structure and contain no valid stations.
Four adapters published this result as available for up to six hours.
The [parser](../../projects/ski-status/scripts/driving-parsers.ts) now rejects this result for Scotland, Tirol, Kentucky, and North Dakota.
The [publication tests](../../scripts/ski-driving.test.ts) verify that the failed update retains the previous file and marks it unavailable.
An empty list of road incidents remains valid.

### 4. Resource use · Hidden previews kept live streams open

The layout could hide a video after the player had already started.
The [preview](../../src/features/ski-status/SkiMapPreview.tsx) now measures the card before it requests media.
A caption can remain visible without an image or player.
The [player tests](../../src/test/SkiLiveCamera.test.tsx) cover short hovers, hidden tabs, reconnects, fatal errors, and timeouts.

### 5. Maintainability · Search had two definitions of an area match

The suggestion list omitted some region names and skiing types that the result filter accepted.
Both consumers now use the [same area text and normalization](../../src/features/ski-status/browse.ts).
The [search tests](../../src/test/skiFeatureSearch.test.ts) compare the matching area IDs for five queries.

### 6. Interaction · Delayed map data could override the user's position

The map marked a request complete only after its data arrived.
The [map](../../src/features/ski-status/SkiStatusMap.tsx) now cancels a pending move on manual input or a new selection.
Programmatic fits and resizes still allow the search to finish.
The [browser test](../../tests/e2e/ski-status.spec.ts) delays the Sun Peaks file, pans the map, then releases the file.
It checks the center and the absence of a stale place card.

### 7. Security · The local report trusted evidence links and file paths

The report accepted links from CSV rows and resolved file names supplied by an archive manifest.
The [shared checks](../../projects/ski-status/scripts/visitor_facilities.py) require HTTPS for external links and reject credentials.
Local references must stay inside the archive after symbolic links resolve.
The [report generator](../../projects/ski-status/scripts/visitor_catalog_report.py) encodes local URLs and verifies the image bytes.
The [tests](../../projects/ski-status/tests/test_visitor_facilities.py) include absolute paths, directory traversal, symbolic links, and script URLs.

### 8. Evidence · Duplicate observations could pass independent checks

Two copies of one footprint could support a building correction without an address.
The [catalog check](../../projects/ski-status/scripts/visitor_catalog_review.py) now counts distinct datasets.
The [frontage check](../../projects/ski-status/scripts/visitor_entrance_review.py) requires two valid capture dates for the images used in the readings.
Two filenames alone gave no assurance that the images came from different dates.
The mutation tests reject both forms of duplicate evidence.

### 9. Ownership · A build script depended on a browser feature

The [ownership rule](../shared-modules.md#ownership) puts common Node and browser code under `shared/`.
The [directory generator](../../scripts/ski-feature-directory.ts) and map now share [camera positioning](../../shared/skiCameraPosition.ts).
The [camera sources](../../shared/skiCameraSources.ts) and [image pairs](../../shared/skiCameraPairs.ts) contain no browser host checks.
The Node build can read them without a browser global.

## Spec

| Requirement | Failure and resolution | Regression check |
| --- | --- | --- |
| Find an area by region or skiing type | Suggestions and filters disagreed on “British Columbia” and “freeride”. Both now use the same terms. | [Feature search](../../src/test/skiFeatureSearch.test.ts) |
| Close one item per Escape key press | Escape removed a summit marker behind the Layers panel. The first press now closes the panel and restores focus. | [Summit selection](../../tests/e2e/ski-status.spec.ts) |
| Show cameras on the selected approach | A road with two signed numbers matched neither number. Big Moose and Crystal Ridge now accept either number and reject unrelated routes. | [Approach cameras](../../src/test/skiStatusDriving.test.ts) |
| Keep the last report on failure | A malformed station list erased the previous inventory. The collector now retains the last verified file. | [Driving publication](../../scripts/ski-driving.test.ts) |
| Start media only for visible previews | A caption could start a live stream. A constrained Whitecap preview now sends zero camera requests. | [Camera previews](../../tests/e2e/ski-status.spec.ts) |
| Preserve social previews at short URLs | The release check accepted any nonempty image URL on a post. It now compares both short paths with the canonical page. | [Release validation](../../tests/release/release-validation.spec.ts) |

## Additional checks

- The [redirect validator](../../scripts/project-redirects.ts) rejects malformed external URLs that the URL parser would silently change.
- [Copy link](../../src/components/CopyShortLink.tsx) ignores late clipboard permission results after navigation.
  A rejected request on the current page still offers the correct address for manual copying.
- The [search deadline test](../../src/test/SearchMatch.test.tsx) checks its own timer.
  It covers departure before the deadline and cleanup after the deadline.

## Verification

The full Vitest run passed 4,966 tests in 316 files, including the local terrain archive check.
Line coverage rose from 88.99% to 89.45% between two successful runs during this review.
Branch coverage rose from 83.75% to 84.09%. The first run used the default archive location.
The final run used the matching archive in `.cache/ski-status-nas/assets`.

| Check | Result |
| --- | --- |
| TypeScript, ESLint, and Git whitespace checks | Passed |
| Dependency audit | No known vulnerabilities reported |
| Python | 83 ski-status, 48 Pins, and 18 temperature tests passed |
| Local Chromium | 50 selected project and ski-status tests passed |
| Built site in desktop and mobile Chromium | 224 metadata, sharing, and reading tests passed |
| Release validation | 26 browser checks passed with the default HTTP header limit |
| Terraform | Formatting and validation passed. All nine mock AWS tests passed. |
| Data files | 556 JSON, JSON Lines, and CSV files parsed successfully |

The archive audit verified 2,282 files. The local report generator reproduced all four catalog review stages.
The browser checks used local builds and fixtures. They do not verify the current availability of each external camera.
This review made no changes to production.

The [release procedure](../release-validation.md#short-link-deployment) covers the temporary production redirects and the next deployment.
The review found nine standards issues and six behavior issues. The largest risks were rejected response headers and loss of valid camera data.
