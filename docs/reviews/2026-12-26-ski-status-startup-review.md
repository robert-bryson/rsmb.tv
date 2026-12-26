# Ski-status map startup and Garnet Hill reports

December 26, 2026 · Branch `feature/ski-status` through `1989d5e8` · Reference `origin/main` at `50dec749`

The common ancestor, `6781f596`, had the same files as the reference.
The review covers five commits. Two arrived during the review.
Commit `e0314058` separates the Playwright and Vitest caches. Commit `1989d5e8` adds local fixtures and collects timings during cleanup.
The closure defect predates these commits. The new report tests exposed a gap in the existing parser.

## Standards

### Writing rules

The [writing rules](../README.md#writing-rules) limit instructions to one action and 20 words. Descriptions can have up to 25 words.

1. The [runner load instruction](../../projects/ski-status/readme.md#diagnose-long-webkit-stalls) had 23 words. The guide now explains the effect separately.
2. The worker trace description had 36 words. Two sentences now separate the measurement from the result.
3. The [Garnet Hill procedure](../../projects/ski-status/readme.md#garnet-hill-hosted-reports) combined permission and sample verification. Each has a separate step.

### Correctness and tests

4. **The dry run could never supply the requested evidence.** The [source filter](../../projects/ski-status/scripts/conditions-report-sources.ts) also runs during a dry run.
   The guide now specifies a test branch with a permitted source. The hosted suspension remains in effect.
5. The page edit test failed before the parser read the date.
   The [test](../../scripts/__tests__/skiExpandedReports.test.ts) now supplies the complete report structure and positive trail values.
6. Both [worker tests](../../tests/e2e/ski-status.spec.ts) started on the globe.
   The phone tests now include a resort and a saved camera. Both keep the configured three workers.
7. The [benchmark](../../tests/e2e/ski-map-performance.spec.ts) measured **Layers** after the runner confirmed visibility and made two more browser calls.
   The browser now records the time when the dialog has a layout box. Playwright still checks visibility.
   Earlier measurements include the runner delay.

### Maintainability

8. The browser and build tests used different patterns for the pass file.
   Both tests now use the [same five catalog inputs](../../tests/fixtures/ski-status/catalog-inputs.ts).
9. The map and page each checked the 64 rem breakpoint.
   The [page](../../src/pages/SkiStatus.tsx) now passes its layout result to [map startup](../../src/features/ski-status/skiMapStartup.ts).

## Spec

1. **One failed click discarded timings for every page.** The [benchmark guide](../../projects/ski-status/readme.md#read-the-startup-report) says “Keep failed runs in the results.”
   Commit `1989d5e8` preserved the available timings, but cleanup could still interrupt another page.
   A simulated failure on page 3 also lost the **Layers** time for page 2.
   The [page checks](../../tests/e2e/fixtures/ski-map.ts) now finish independently. A failed page keeps its position and available measurements.
2. Commit `8301a269` requires the catalog “without duplicating its payload in a source map.”
   The [build test](../../scripts/__tests__/productionBuild.test.ts) accepted a missing map. Vite could then generate an inline copy.
   The test now requires explicit empty mappings. A [second test](../../scripts/__tests__/skiCatalogPlugin.test.ts) compares the transformed catalog with the original data.
3. The [worker policy](../../projects/ski-status/readme.md#ten-page-webkit-follow-up) says “The map keeps its initial workers when you zoom in.”
   Browser tests now check the worker count after zooming in and at initial zoom levels 7 and 9.
   [Unit tests](../../src/test/skiMapStartup.test.ts) check the boundary and restoration after a constructor failure.
4. The [report rules](../../projects/ski-status/readme.md#direct-operating-reports) say “A new download cannot renew yesterday's report.”
   A current article edit date cannot replace a missing bulletin date. A dated report expires at local midnight.
5. The [icon instructions](../../projects/ski-status/readme.md#terrain-fixture) allow replacement of missing icons.
   One Ikon file previously determined the result for every icon. This hid incorrect URLs and broke partial installations.
   Commit `1989d5e8` made both [test routes](../../scripts/ski-map-fixtures.ts) check each catalog path and file.
   Fixture responses now prevent browser caching. Only GET and HEAD requests with the benchmark header receive these responses.
6. The [hosted check](../../projects/ski-status/readme.md#garnet-hill-hosted-reports) requires a current sample.
   A successful workflow alone cannot verify Garnet Hill. The procedure lists the required fields and the effect of the scheduler setting.
7. **A closure could appear as limited skiing.** The [report rules](../../projects/ski-status/readme.md#direct-operating-reports) require an explicit closure to confirm a season end.
   A test bulletin showed two trails and 5 km open. The [parser](../../projects/ski-status/scripts/operator-snow-source.ts) overlooked the closure beside the visitor hours.
   It now returns `unknown` for conflicting evidence and `season-closed` for an explicit closure with four zero values.
   The tests also cover conditional text and a separate historical section.

## Verification

TypeScript and ESLint passed. The Python suites passed 109 ski tests and 18 temperature tests.
Vitest passed 5,077 tests across 324 files. It skipped one checksum and tile test because the full terrain archive was unavailable.
The 506 collector tests passed all four coverage thresholds for each file.
The [operator parser](../../projects/ski-status/scripts/operator-snow-source.ts) reached 100% line and branch coverage.
No test contacted Garnet Hill. The tests used local bulletins.

### Coverage

The same Vitest filters selected 593 tests at `1989d5e8` and 610 tests after the changes.
The measurements cover the operator parser, catalog plugin, map fixtures, ski page, map component and extracted startup function.
Browser tests run the WebGL map separately. Vitest includes the 852 map component lines in the denominator and records no browser execution.

| Metric | Before | After |
| --- | ---: | ---: |
| Statements | 40.25% | 41.65% |
| Branches | 37.95% | 38.72% |
| Functions | 48.12% | 49.88% |
| Lines | 40.55% (726 of 1,790) | 42.02% (754 of 1,794) |

### Browser checks

All 22 selected Chromium and WebKit checks passed without retries.
In a separate WebKit run, a temporary test forced the **Layers** click to fail on page 3.
The test failed as expected. The attachment identified page 3 and retained all ten readiness times and nine successful interactions.

The final [startup checks](../../projects/ski-status/readme.md#mobile-map-startup) used Chromium 161 and WebKit 27.2.
The bundle used the tracked test posts and the real catalog. The development checks used Vite.
Chromium used a 4× CPU slowdown. Only the WebKit development check added work to the runner.

| Check | Pages | Slowest ready time | Pages over 5 s |
| --- | ---: | ---: | ---: |
| Chromium bundle | 2 | 2,375 ms | 0 |
| WebKit bundle | 10 | 1,145 ms | 0 |
| Chromium development | 2 | 2,594 ms | 0 |
| WebKit development | 10 | 2,248 ms | 0 |

An earlier Chromium development page took 5,878 ms during the review.
The next comparison ran four groups of four pages. The first and last groups used `b7c65bfc`.
The other groups used the revision under test. Both versions passed on all eight pages each.
These results do not identify the cause of the earlier delay.

The standards review found nine issues. The unusable hosted check had the greatest impact.
The specification review found seven issues. The most serious was the incorrect skiing status.
