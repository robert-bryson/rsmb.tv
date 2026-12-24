# Ski-status release readiness

December 15, 2026

**Hold production.** The catalog, terrain and forecasts support a useful first release after the checks below.
Only 12 of 598 areas had a current operating report. A skier cannot reliably use **Ski today** to decide where to go.
Keep direct operator links prominent. Reserve live road claims for the [separate driving rollout](../../projects/ski-status/TODO.md#hosted-data-feeds).

The review compared `feature/ski-status` at `01c5539` with `origin/main` at `a8e6083`.
It included one additional commit, the pending edits and the untracked [acreage queue](../../projects/ski-status/research/data-quality-queue.md).
The application review also covered existing behavior on `main`. The catalog gains below require the pending edits.

## Before production

| Decision | Evidence and acceptance check |
| --- | --- |
| Restore green CI | [Main CI](https://github.com/robert-bryson/rsmb.tv/actions/runs/48601251207/job/149348076542) failed before release. All four [site search cases](../../tests/e2e/post-search.spec.ts#L416) failed locally in Chromium and WebKit at 320 and 1,280 pixels. The query `no matching page` finds the ski map. Its index contains “No verified operating report”, “Browse matching resorts” and “Resort webcam page”. [Search allows words in separate fields](../site-search.md#matching-and-controls). Use a unique absent token for the empty state. Keep the draft exclusion check. Rerun all four cases. |
| Keep navigation usable | Fix [Getting there](#getting-there) and the [Layers keyboard regression](#standards). Test both views on a phone. Confirm that **Close**, **Official conditions** and the road link remain reachable during a feed outage. |
| Protect trust in the results | Correct the two [operator discrepancies](#spec) and separate terrain fetches from report health. Show users when current reports or product rules are missing. Verify the results with California and White Pass. |
| Verify the actual release | Include the intended data, queue and asset references in one candidate. Verify the mirror and run the [hosted checks](../release-validation.md#release-proof) on that revision. Compare the published catalog revision and forecast counts after sync. |

The [production deployment](https://www.rsmb.tv/deployment.json) identified `e97a43b` (job 450).
The [preview](https://release-preview.d38ki8k4lanh8s.amplifyapp.com/deployment.json) identified `d143ef1` (job 29).
The preview returned HTTP 206 for its existing terrain archive and 404 for the new path.
This checks the older deployment only. The candidate mirror remains unverified.

## Catalog quality

The [catalog](../../projects/ski-status/data/areas.json) has 598 unique IDs across 21 primary countries.
All areas have locations, time zones and icons. The 534 downhill entries include 28 areas with both downhill and Nordic skiing.
The other 64 entries cover specialist activities.

The six comparison fields are skiable acres, vertical drop, lift count, trail count, base elevation and summit elevation.
These counts measure populated fields. They include qualified figures and do not establish accuracy.

| Measure | origin/main | Reviewed files |
| --- | ---: | ---: |
| Downhill areas with all six fields | 317/534 (59.4%) | 449/534 (84.1%) |
| US and Canada | 285/352 (81.0%) | 346/352 (98.3%) |
| Other countries | 32/182 (17.6%) | 103/182 (56.6%) |
| Downhill areas missing acreage | 150 | 81 |
| Official conditions links | 560/598 | 566/598 |
| Links with a recorded check date | 383/560 | 455/566 |

All populated comparison fields have a field citation or a general statistics link.
For example, 366 of 455 acreage values have a field citation. The other 89 rely on the general link.
The acreage queue matches all 81 missing downhill entries. Lake Songhua, Megève, Mona Yongpyong and Yunding have acreage but lack other fields.
The [regional inventory](../../projects/ski-status/research/north-america-2026-11-16-summary.csv) has 458 unresolved candidates out of 848. Eligibility remains unknown for those candidates.
Neither list needs to reach zero for a clearly scoped catalog launch.

The [terrain index](../../projects/ski-status/data/resort-terrain.json) covers 574 areas. The [base points](../../projects/ski-status/data/resort-bases.json) include 187 verified entrances and 225 inferred lift bases.
Retain those labels when giving directions. Of 566 conditions links, 111 lack a recorded check date. Another 32 areas have no link.

## Live coverage

The [public feed](https://data.rsmb.tv/ski-status/manifest.json) passed freshness, checksum and cross-origin checks for both site origins.
The previous manifest also matched its recorded digest. A separate local refresh started with an empty directory.
Times are Pacific. A row can contain snow or terrain observations without a current operating status.

| December 15 snapshot | Rows | Current operating reports | Fresh base forecasts | Current summit forecasts |
| --- | ---: | ---: | ---: | ---: |
| Public, 8:34 a.m. | 35 | 12 | 341 | 16 |
| Local, 9:26 a.m. | 34 | 12 | 413 | 16 |

The public feed used catalog `bec40598`. The local run used `8802034a` and covered all 413 configured bases.
The [verifier](../../projects/ski-status/scripts/verify-conditions.ts#L58) requires fresh forecasts for more than half the expected bases. It does not enforce catalog equality.
The difference in counts alone cannot establish a provider outage.

The local run found 11 open or limited areas and one temporary closure. It rejected conflicting dates at Red Lodge.
Across the [ten largest included US and Canadian areas per pass](2026-12-09-ski-status-live-data-improvement-plan.md), Ikon had 2 current reports, Epic 0 and Indy 3.
The 30 distinct areas had 30 base forecasts, 14 summit forecasts and 30 dated operator links.
The [initial targets](2026-12-09-ski-status-live-data-improvement-plan.md#L73) are 15 operating reports after local morning updates, 30 base forecasts and 15 summit forecasts.
Repeat the sample after each area's reporting window before judging provider reliability.

The [driving manifest](https://data.rsmb.tv/ski-status/driving/manifest.json) returned HTTP 403. The response does not establish the cause.
Recent scheduled runs showed [conditions succeeding](https://github.com/robert-bryson/rsmb.tv/actions/runs/49596022982) and [driving skipped](https://github.com/robert-bryson/rsmb.tv/actions/runs/49599655601).
Of 349 areas with static approaches, 346 have official road links. Only [seven areas](../../shared/skiDrivingCatalog.ts#L49) map directly to live providers.
Keep the [Rockies pilot](../../projects/ski-status/TODO.md#rockies-report-pilot) separate until the reuse checks and 19 of 21 area-days pass.

## User experience

On desktop, the list beside the map makes it easy to scan status, report time and lift counts together.
Named search, official links and separate base and summit forecasts worked well. The interface distinguishes unknown status from closure.
At 390 × 844, the header took 217 pixels and the results list moved to a separate view.
At globe scale, the reporting markers were hard to distinguish from the surrounding dots.
Give phone users a prominent way to open the reporting list directly from its count.

### Getting there

1. Open `/projects/ski-status/map?view=map&status=all&area=whistler-blackcomb` at 390 × 844.
2. Select **Getting there**.
3. Check the page header, the resort's **Close** button and the bottom of the map.

In Chromium the document moved 626 pixels. Only 218 pixels of the application remained visible.
The document also moved 289 pixels in **Results** and 190 pixels on desktop. WebKit reproduced displacement at 320 and 1,366 pixels.
The [handler](../../src/pages/SkiStatus.tsx#L598) calls `scrollIntoView` inside a [fixed-height interface](../../src/features/ski-status/skiStatus.css#L2).
That call can scroll the document as well as the details panel.

| Reviewed application | Browser-only trial |
| --- | --- |
| ![Driving access occupies the top strip above a blank screen.](2026-12-15-ski-status/getting-there.png) | ![The header, map, resort name, Close button and driving section remain visible.](2026-12-15-ski-status/panel-scroll-trial.png) |

The trial scrolled only the resort panel and allowed for its sticky heading.
All eight Chromium and WebKit combinations kept `window.scrollY` at zero. The trial changed no application files.
Add regression checks for focus, the visible heading and the document position in both views.

### Discovery and comparison

| Flow | Observed behavior | Recommendation |
| --- | --- | --- |
| First visit | **Ski today** is the [documented default](../../projects/ski-status/readme.md#L10). California showed zero current reports beside “20 matches in view”. The gray markers represent context. | Consider opening **All resorts** for the catalog release. If the default stays, distinguish reporting markers and offer **Browse all 20 resorts** beside the zero count. |
| Pass eligibility | White Pass appeared under Indy. Selecting **Indy Base Pass** returned “No ski areas match these filters.” The [product filter](../../src/features/ski-status/passRules.ts#L120) drops unverified access. | Show the number of unverified resorts and a link to check access. Preserve the distinction between missing evidence and a known exclusion. |
| Mobile comparison | A 320-pixel screen showed a 1,801-pixel table. Area and region occupied most of the first screen. After **Next**, searching Canada showed rows 51–80 of 80. | Put one key metric next to the name. [Reset pagination](../../src/features/ski-status/SkiAreaTable.tsx#L33) when filters change. Test the existing [shortlist prototypes](../../src/pages/SkiStatus.tsx#L78) with phone users. |
| CSV export | The default 598-row export omitted acreage and static lift and trail counts. Only five rows had vertical and six had base and summit elevations. | Preserve the [source permission checks](../../src/features/ski-status/skiCsv.ts#L13). Preview the available fields before download. |

For 2026/27, at least one product rule covers 136/136 included Ikon areas, 98/98 Epic areas and 34/34 Mountain Collective areas.
Indy has rules for 111/297 included areas. The [113 total Indy areas with rules](../../projects/ski-status/data/pass-rules/indy-2026-27.json) include two outside that group.
Coverage of one product does not establish eligibility for every product or date.

## Engineering checks

| Check | Result |
| --- | --- |
| Type checks, lint and whitespace | Passed. |
| Application and collector tests | 4,130 Vitest tests passed. The one conditional archive test passed in a separate run with staged assets. All 40 Python tests passed. |
| Ski browser tests | All 90 Chromium cases passed across two runs. WebKit passed ten smoke cases and the real Heavenly archive case. |
| Release validator | All 22 local fixture cases passed. Hosted candidate verification remains open. |
| Other site tests | Four reproduced search failures. Run `PLAYWRIGHT_WEBKIT=1 npm run test:page-recovery -- --grep "site search finds full article text"`. |
| Production-mode Vite build | Passed with local assets. The complete hosted build was outside this check. |

The initial map requested the ski page, MapLibre and visitor data before any driving interaction.
Their compressed JavaScript sizes were 419, 301 and 170 kB respectively.
The minified ski page alone reached 2,014 kB, above the 1,400 kB build warning.
Consider loading the [driving card](../../src/features/ski-status/SkiStatusMap.tsx#L16) on demand. Measure startup on a physical phone before further changes.

The browser walkthrough used the production bundle, local snapshots and a simulated HTTP 403 matching the public driving response.
Automated accessibility checks found no violations on the 390-pixel entry screen or 320-pixel details and comparison screens.
These were emulated viewports. The manual keyboard finding below remains open.

## Standards

1. **Keyboard regression.** The [guide](../../projects/ski-status/readme.md#L85) requires Escape to return focus to **Layers**.
   Open `?view=map&area=heavenly&details=0`, open **Layers**, then press Shift+Tab until **Resort details** has focus.
   In Chromium, Escape left the panel open. The [region handler](../../src/features/ski-status/SkiStatusMap.tsx#L705) accepts only the region itself.
   The [sibling button](../../src/pages/SkiStatus.tsx#L530) lies outside the inner map handler.
2. **Mixed terrain sources.** The [same-CSV rule](../../projects/ski-status/readme.md#L508) requires one build for locations and mapped values.
   [Kimberley Nordic Club](../../projects/ski-status/data/locations.json#L5121) has 30.1 km and 66 named trails from the [December rebuild](../../projects/ski-status/research/data-quality-log.md#L3715).
   The file identifies the November 16 build. The importer cannot regenerate this count.
3. **Stale coverage figures.** The [batch rule](../../projects/ski-status/.agents/skills/ski-status-data-quality/SKILL.md#L121) requires updated guide counts.
   The candidate has 396 lodge records, 195 visitor pins, 113 Indy areas with rules, 108 with all four general products and 16 XC venues.
   The [guide](../../projects/ski-status/readme.md#L453) and [task list](../../projects/ski-status/TODO.md#area-records) still mark [Amihari’s 1,831-foot vertical](../../projects/ski-status/data/areas.json#L668) as pending.
4. **Possible Repeated Switches.** This is a design judgment. [Provider classification and fetching](../../projects/ski-status/scripts/sync-conditions.ts#L46) both branch on `'sourceId' in area` and `'feedId' in area`.
   Pair each provider's metadata with its fetch function to keep the diagnostics consistent.

## Spec

**Release evidence is incomplete.** The [release guide](../../projects/ski-status/readme.md#L800) says “Build from the HTTPS mirror. Run the release validator on the hosted preview.”
All 604 icons and the 14,539,696-byte terrain archive matched their local SHA-256 checksums.
The [checkpoint](../../projects/ski-status/research/data-quality-log.md#L3788) records local staging. Verify the 20 new icon paths and new archive on the mirror.
Match the revision and `previewJobId` to a [proof](../release-validation.md#release-proof) no older than 24 hours.
Require positive `skiTerrainRanges` and both Heavenly Gondola and Cloud 9 tooltips.

1. **High — Terrain alone can hide a resort-report outage.** The [guide](../../projects/ski-status/readme.md#L747) says “The check fails if no resort poll succeeds.”
   The [collector](../../projects/ski-status/scripts/sync-conditions.ts#L58) classifies all 12 Open Data Hub areas as resort polls. [Eight](../../projects/ski-status/scripts/conditions-sources.ts#L13) only request terrain.
   A failed summary can also return [terrain alone](../../projects/ski-status/scripts/conditions-sources.ts#L168), which [counts as success](../../projects/ski-status/scripts/conditions-publication.ts#L183).
   In an [outage simulation](../../scripts/__tests__/syncSkiStatus.test.ts#L886), Alta Badia returned HTTP 503 for its summary. One lift loaded and the second operator failed.
   The [check](../../projects/ski-status/scripts/check-report-polls.ts) exited successfully with “Accepted 1 of 2 resort report polls.” No current report existed.
   Track summary responses, terrain downloads and current statuses separately. Fail the check when all summary requests fail.
2. **Medium — A failed driving module removes the official link.** The [checklist](../../projects/ski-status/TODO.md#local-fixes) says “Check the official road link where available.”
   Whistler retained DriveBC during an HTTP 403. Blocking the driving JavaScript module left only [failure text](../../src/pages/SkiStatus.tsx#L609).
   Use the [provider mapping](../../shared/skiDrivingCatalog.ts#L49) in the outer fallback.
3. **Medium — Mont-Sainte-Anne lists 100 graded runs against 71 total.** The [guide](../../projects/ski-status/readme.md#L438) says “Keep the original basis for percentages”.
   The [operator](https://mont-sainte-anne.com/en/mont-sainte-anne-mountain-statistics/) gives 21%, 46%, 20% and 13%.
   The [record](../../projects/ski-status/data/areas.json#L17300) stores counts, so [details](../../src/features/ski-status/SkiAreaDetails.tsx#L412) omit the percentage signs. Store percentages by trail count.
4. **Medium — Named trails cannot refresh for the new UUID.** The [guide](../../projects/ski-status/readme.md#L256) says “The importer updates named route counts when the location file uses the same build.”
   Even with matching builds, [the importer](../../projects/ski-status/scripts/build-resort-terrain.py#L242) accepts only 40 hexadecimal characters. Kimberley uses a UUID.
   Accept the same identifiers in both import paths. Test a changed trail count.
5. **Low — Published coverage is stale.** The [release check](../../projects/ski-status/readme.md#L805) requires “counts of recent reports and coverage by field.”
   The files contain 272 planned areas and 240 actual season records across 102 areas.
   Annual snowfall, monthly snowfall and monthly depth totals are 247, 78 and 96.
   The [field totals](../../projects/ski-status/readme.md#L157), [season counts](../../projects/ski-status/readme.md#L568) and [Indy counts](../../projects/ski-status/readme.md#L545) understate coverage.

**Existing eligibility issue.** The [guide](../../projects/ski-status/readme.md#L805) says “Verify the source and eligibility of each area.”
[Snowstar](https://www.skisnowstar.com/) and the [batch log](../../projects/ski-status/research/data-quality-log.md#L3366) identify a tubing-only 2026/27 season.
The [catalog](../../projects/ski-status/data/areas.json#L27044) still returns Snowstar under **Night skiing** with six lifts and 15 trails.
It shows unknown operating status. Add the seasonal exception or remove it from current downhill discovery.

The comparison found no material work outside the stated scope.

**Standards** — 4 findings, led by the Layers keyboard regression. **Spec** — 7 findings, led by missing hosted release proof.
