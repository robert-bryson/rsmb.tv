# ski-status tasks

Use the project guide for procedures. Read the dated reviews for test results. [Project guide](readme.md), [Review index](../../docs/README.md#reviews)

## Release checks

**Hold the merge.** The first release will cover resort discovery, comparison, terrain and forecasts.
Show current operating reports where available. Keep official resort and road links accessible during outages.

The [catalog release checks](../../docs/reviews/2026-12-15-ski-status-catalog-release.md) found 12 current operating reports for 598 areas.
The local build verified all 605 runtime files. The collector returned 413 base and 16 summit forecasts.
Use these figures for comparison. Report coverage changes during the ski day.
The [collector review](../../docs/reviews/2026-12-15-ski-status-live-coverage.md#collector-review) records the later local run.
It returned 413 base or pilot forecasts, 181 area estimates and 16 summit forecasts.
Of 23 resort summaries, 22 passed validation. Ten had a current operating status.
The later [regional check](../../docs/reviews/2026-12-15-ski-status-live-coverage.md#regional-coverage) found 164 current reports locally, including 24 priority resorts.
Run [the personal command](readme.md#pull-current-operating-reports) for a new count.

| Priority | Work in order | Decision |
| --- | --- | --- |
| P0 · Before merge | [Discovery and data checks](#local-fixes), then [candidate checks](#candidate-checks) | Merge only after the final branch revision passes. |
| P0 · During release | [Hosted preview](#hosted-preview), then [production and feeds](#hosted-data-feeds) | A push to `main` can release automatically. There is no manual pause after preview validation. |
| P1 · After launch | [Reporting and catalog coverage](#coverage-after-launch) | Measure improvement against the same resorts and local reporting windows. |
| P2 · Separate work | [Driving, archive and product improvements](#separate-rollouts) | Release live road reports only for verified providers. |

### Local fixes

- [x] **Start with the catalog.** The [first-visit test](../../src/test/skiStatusPage.test.tsx) covers the [default](../../src/features/ski-status/skiFilters.ts).
  A missing or invalid status opens **All resorts**. **Ski today** stays one tap away.
  Explicit status links, older catalog links and saved exclusions still work. [Guide](readme.md#use-ski-status)
- [x] **Show the limits of live coverage.** The [toolbar](../../src/pages/SkiStatus.tsx) uses the same search, pass filters and map area for both counts.
  Confirmed closures count as reports. Only open or limited areas count as reporting skiing.
  The catalog remains usable during report checks and outages.
- [x] **Check the changed data.** [Batch 130](research/data-quality-log.md#batch-130--2026-12-15--red-lodge-report-access) verified the Red Lodge link and report date.
  Keep the report in the personal collector only. The hosted site keeps the independent forecast and official link.
  The [release review](../../docs/reviews/2026-12-15-ski-status-catalog-release.md#sources-and-permissions) records the source, date and CSV checks.
- [ ] **Confirm public reuse before launch.** Record any separate grants for storage and display of operator data.
  Follow the [source and reuse rules](readme.md#report-and-forecast-rules). Omit any field without the required permission.

Use fixed report fixtures for these [browser tests](../../tests/e2e/ski-status.spec.ts).

| Scenario | Expected result |
| --- | --- |
| Open the bare map URL with no saved filters. Block the feed. | The catalog opens with resort markers and results. The failed request does not imply closure. |
| Choose **Ski today** in California with no current reports. | Show zero current reports and a route to all matching areas. A named search still reaches **Official conditions**. |
| Supply one open, one limited, one closed, one expired and one missing report. | Three of five areas have current reports. Two report skiing. The expired and missing records remain distinct. |
| Apply a map area, change a pass and share the view. | Map, Results and Compare use the same scope. The shared link, reload, Back and Forward preserve the selected mode. |
| Check White Pass, Eagle Point and Snowstar. | White Pass shows unverified Indy Base access. Indy Add-On excludes it when selected as home. The other two stay out of 2026/27 downhill results. |

### Candidate checks

- [x] **Build the local candidate.** [Verification results](../../docs/reviews/2026-12-15-ski-status-catalog-release.md#verification)
  Run lint, type checks and `npm test` before the [browser suites](readme.md#local-checks).
  Run Chromium, WebKit, site search and the release validator. Include the real Heavenly archive.
  Build from the [HTTPS mirror](readme.md#release-assets) with an empty local asset directory. Verify every path and checksum.
  Run the [collector](readme.md#conditions-publication) in an empty temporary directory with forecasts. Repeat without `--forecasts`.
  Save the manifest's `catalogRevision`, the configured forecast counts and the poll results.
- [ ] **Check the final revision on GitHub.** Update [PR 439](https://github.com/robert-bryson/rsmb.tv/pull/439) from `feature/ski-status`.
  The [dry run for `212352e`](https://github.com/robert-bryson/rsmb.tv/actions/runs/49716237188) predates the collector review.
  Record the full commit in the pull request and local staging evidence.
  Run [Sync Ski Status](../../.github/workflows/sync-ski-status.yml) on the branch with `dry_run=true`.
  Match the run to the full commit. Check `ski-conditions-run` and the verifier output against the [poll and forecast criteria](#hosted-data-feeds).
  Compare the public catalog only after publication.
  Use the latest run on the pull request head. A run for an earlier commit cannot verify later changes.
- [ ] **Test the production bundle on a physical phone.** Prioritize Safari on iPhone and Chrome on Android.
  Start with a missing or expired report. Check **Official conditions**, **Getting there** and the road link during an outage.
  Close details. Pan and zoom. Apply **Search this area**. Compare, sort and filter the results.
  Reopen a shared view at another width. Confirm that controls stay reachable and the map returns to the expected area.
  Record the device, browser, commit and [test results](readme.md#release-checks). Browser emulation alone does not complete this check.
- [ ] **Make the merge decision.** Require passing [pull request checks](../../.github/workflows/ci.yml), including `ci` and `mail-dns`.
  Confirm the branch run and phone results apply to the candidate. Repeat affected tests and the dry run after changes.
  Record the current production revision, job ID and conditions manifest for recovery.
  Check that the deployed reader can use scheduled updates during deployment. Deploy a compatible reader first if the format changes.
  Keep the branch unmerged if any required check fails or lacks evidence.

### Hosted preview

- [ ] **On the push to main**, follow the [automated release](../../scripts/release-amplify.js).
  Verify the `release-validation` report against the resulting `main` commit and Amplify `previewJobId`.
  Require a matching archive checksum and valid HTTP 206 byte ranges. Confirm that `skiTerrainRanges` exceeds zero.
  Check the Heavenly Gondola and Cloud 9 tooltips.
  The [release proof](../../docs/release-validation.md#release-proof) must match that revision and job and be at most 24 hours old.
  If validation fails, keep the previous deployment. Correct the failure and rerun the gated workflow.

### Hosted data feeds

| Check | Pass condition |
| --- | --- |
| [Automated resort check](scripts/check-report-polls.ts) | At least one resort summary succeeds. Terrain inventories and station readings do not count. |
| [Automated forecast check](scripts/verify-conditions.ts) | Require at least 298 of 594 fresh forecasts, including at least 207 of 413 base or pilot points. |
| Coverage review | Compare with the clean candidate run. Investigate missing locations and record the cause of each shortfall before sign-off. |
| Public catalog | Run the verifier with `--catalog-scope` from the released revision. The manifest checksum must match the candidate. The independent health check alone cannot establish a match. |

Report accepted summaries, current operating reports and forecast coverage separately.
Use the clean run as the coverage target. Report mapped estimates separately from recorded base points.

- [ ] **Verify production.** Match [deployment.json](https://www.rsmb.tv/deployment.json) to the released `main` commit and production job.
  Repeat the first visit, named search and terrain checks.
  Run [Sync Ski Status on main](../../docs/github-actions-oidc.md#enable-ski-status-sync) with publication enabled.
  Run `node --import tsx/esm projects/ski-status/scripts/verify-conditions.ts --catalog-scope` for the production and preview origins.
  Apply the checks above to the [public manifest](https://data.rsmb.tv/ski-status/manifest.json) and the run diagnostics.
- [ ] **Confirm recovery and monitoring.** Verify the previous manifest and the next scheduled publication and independent check.
  Record the commit, job IDs, proof, catalog digest, counts and exceptions in a dated review.
  Hold the announcement until the site and feed agree. Track the [first week of monitoring](../../docs/reviews/2026-12-09-ski-status-live-data-improvement-plan.md#activate-and-monitor-the-live-job).

For a bad feed, use the [previous manifest procedure](readme.md#restore-a-previous-manifest). Repeat verification.
For a site regression, revert the faulty change through the same release workflow. Keep the old asset paths available.

## Coverage after launch

Use the [30 priority resorts](../../docs/reviews/2026-12-09-ski-status-live-data-improvement-plan.md#what-is-available) for comparable measurements.
The [December 15 baseline](../../docs/reviews/2026-12-15-ski-status-catalog-release.md#coverage) had five current operating reports, 30 base forecasts and 14 summit forecasts for these areas.

| Order | Work | Measure of progress |
| --- | --- | --- |
| 1 | [Operating reports](#operating-reports) | Aim for 15 of 30 current statuses after local morning updates. |
| 2 | [Official links and pass rules](#area-records) | Track missing links, undated checks and unverified product rules separately. |
| 3 | [Forecasts](#product-backlog) and [visitor entrances](#visitor-and-map-records) | Aim for 30 base and 15 summit forecasts. Track verified entrances separately from inferred points. |
| 4 | [Mountain statistics](#area-records) | Reduce the 85 incomplete downhill records. Document unavailable fields. |
| 5 | [Regression coverage](#recurring-checks) | Compare the same test scope with the December 15 baseline. |

### Operating reports

- [x] Test the Red Lodge report date, including split timestamps and conflicts. Keep the [official link](https://www.redlodgemountain.com/mountain/snow-report/) available.
- [x] Separate daily reports, timed lift service, scheduled lifts, holds and explicit closures. Record individual poll failures and freshness.
- [x] Add Banff Sunshine, Fernie and 49° North. Collect snow and named terrain independently at eight Vail resorts.
- [x] Check all 598 areas at three [local reporting times](readme.md#daily-coverage). Keep the original 30 resorts for comparison.
- [x] Add [direct reports](readme.md#direct-operating-reports) for four Chamonix areas, two 4 Vallées sectors, Mt. Bachelor, Montana Snowbowl and two Nordic areas.
- [x] Check named lifts at Fernie on a separate operator clock. Keep automatic transitions separate from verified operation.
- [x] Add Colorado Ski Country and Ski Utah. Compare each provider family with independent, current alternatives.
- [x] Adjust morning checks from three or more distinct days. Keep the per-source request limits.
- [x] Start a [separate hosted coverage trial](readme.md#scheduled-collection-and-private-trial) with one shared collection.
- [ ] Review seven complete paired dates. Compare the timing of closures, disagreements, failed polls, source age and provider losses.
- [ ] Obtain a representative SnoCountry sample before considering a subscription. The three-resort demo added no confirmations.
- [ ] **Keep the hosted scheduler on hold.** Only 13 of the 30 priority resorts have a hosted operating source by default.
  Add eligible sources. Verify at least 15 current hosted statuses at 11 a.m. on seven complete local days. [Collector review](../../docs/reviews/2026-12-15-ski-status-collector-review.md)
- [ ] Check seven complete local days for the three new summaries. Compare times, counts and closures with the operator pages.
- [x] Suspend the Brundage page after HTTP 403. Keep its regional report in personal mode. Review access before you resume requests.
- [x] Match SNOLIO decisions by local date. Preserve the original expiry when the feed rolls forward.
- [x] Add 30 state association reports and one conditional morning follow-up per regional page.
- [x] Separate recent lift updates from verified resort totals. Track expired reports and provider share at each cutoff.
- [x] Add [regional reports](readme.md#regional-operating-reports) for 405 areas locally. Use separate daily reports at the eight Vail resorts.
- [ ] Compare the regional reports with operator bulletins at 11 a.m. for seven complete local days. Check lift service separately.
- [ ] Validate the [Mountain News candidates](readme.md#optional-mountain-news-reports) against the partner account. Check the 17 missing benchmark areas first.
- [ ] Use `npm run ski:sources` to track the 500 personal and 450 hosted source goals. The default configuration covers 441 and 133 areas.
  With all 307 partner candidates verified, hosted coverage could reach 440. Find at least 10 more hosted sources.
  Prioritize direct operator reports. Mountain News and OnTheSnow have the same upstream dependency.
- [ ] Verify the operating evidence for the 95 remaining downhill areas, 50 Nordic areas and 12 other services. Keep access and departure checks separate.
- [ ] Compare current reports with the 85% midday goal for in-season downhill areas. Record how many season windows are unknown.
- [ ] Check the four Aspen Snowmass operator feeds for reliable lift times. Check weekday closures and Nordic-only openings before adding a match.
- [ ] Replace the 181 mapped forecast estimates with verified or inferred bases as evidence becomes available. Start with Loon and Snoqualmie.

## Separate rollouts

The catalog can launch with unavailable road reports after the official link fallback passes.
Announce live coverage only for verified providers.

- [ ] **Enable live driving separately.** Deploy the scoped role for the [driving jobs](../../.github/workflows/sync-ski-driving.yml).
  Set `AWS_SKI_DRIVING_SYNC_ROLE_ARN` to the deployed role. Run [**Sync Ski Driving** on main](../../docs/github-actions-oidc.md#enable-ski-driving-sync).
  If the manifest still fails, check publication in storage and delivery through the public origin separately.
  Verify the public manifest and each report and camera checksum. Confirm provider times in **Driving coverage**.
  Simulate a failed refresh with fixtures. Retained bulletins must show **Last reported**. Verify [recovery on the next refresh](driving-map-plan.md#implementation-order-and-acceptance-checks).
- [ ] **Complete the archive copy when the NAS is available.** Keep the [local staging files](readme.md#local-assets) until then.
  Copy the pending batch snapshots, originals and runtime files. Verify each copy against its manifest. Preserve previous editions.
- [ ] **Review the next product changes.** Use the [comparison tasks](#product-backlog) to measure time, errors and mobile scrolling.
  Prioritize [snow history](#season-and-weather-records), [visitor information](#visitor-and-map-records) and [map performance](#research) from the results.

## Driving map

- [ ] Check WSDOT alert fields with an access code. Verify each matched road section up to its exit. [Washington sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Compare credentialed UDOT events with the official map. Check direction, mileposts, and the affected section. [Utah sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Check a TripCheck sample and the reuse terms. Add verified Oregon coverage and parking entrances by corridor. [Oregon sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Verify county, route, direction, and postmile limits on the California approaches. Compare a matching closure and a bulletin past the turn. [California sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Evaluate a route provider for driving distance and time. Check route coverage and closure handling. [Travel estimate checks](driving-map-plan.md#implementation-order-and-acceptance-checks)

## Rockies report pilot

The main collector includes Lake Louise and Banff Sunshine. The local comparison still includes Mt. Norquay, which returned HTTP 500. [Rockies spot checks](../../docs/reviews/2026-11-21-ski-status-engineering-review.md#rockies-spot-checks)

- [ ] Recheck the Mt. Norquay XML feed. If it responds, compare its counts with the operator's report. [Report sources](readme.md#sources-and-pilot)
- [ ] Compare **Ski today** with the three operator reports for seven ski days. Verify at least 19 of 21 area days. Record local dates, times, and differences in terrain counts. [Pilot checks](readme.md#conditions-publication)

## Catalog and visitor data

Start with the latest batch checkpoint. Check the recorded retry dates. [Coverage counts](readme.md#catalog), [Acreage review queue](research/data-quality-queue.md), [Data quality log](research/data-quality-log.md)

### Area records

- [ ] Complete the largest downhill areas first. Fill the six comparison fields. Record units, scope, source, and check date. [Batch order](.agents/skills/ski-status-data-quality/SKILL.md#choose-a-batch), [Catalog coverage](readme.md#catalog)
- [ ] Verify official conditions links, starting with areas without a current report. Check the resort, season and destination.
  Record the check date. The December 15 catalog had 110 undated links and 32 areas without a link. [Catalog](readme.md#catalog)
- [ ] Verify the remaining Indy product rules. Record exceptions, blackout dates, and reservation rules. [Pass rules](readme.md#pass-access-by-product-and-date), [Batch log](research/data-quality-log.md)
- [ ] Review North American candidates by region. Record each decision and source. Update the regional counts. [Candidate log](research/north-america-2026-11-16.csv), [Regional counts](research/north-america-2026-11-16-summary.csv)
- [ ] Verify Wikipedia articles for the exact ski area. [Catalog](readme.md#catalog)

### Season and weather records

- [ ] Record actual opening and closing dates. Check at least three recent seasons when operators give both dates. Verify opening-day terrain and breaks in operation. [Season date rules](readme.md#opening-and-closing-dates)
- [ ] Record current and past snowfall totals from operators. Fill gaps in monthly snowfall and snow depth. Give the measurement site, period, and source for each series. [Snow history](readme.md#season-and-snowfall)

### Visitor and map records

- [ ] Verify visitor entrances and public lodges. Check services, maps, parking, shuttles, fares, and cameras. [Visitor data](readme.md#recurring-data-batches), [Base points](../../docs/reviews/2026-11-20-ski-status-map-and-resort-data-review.md#terrain-and-base-points)
- [ ] Verify roads from the main highways to each public base. Add spur roads, named passes, and official road status links. [Road data](readme.md#access-routes-and-webcams)
- [ ] Check official trail maps for named summits. Verify the summit locations before you add markers. [Peak records](readme.md#mountain-peaks)
- [ ] Find and bundle verified official marks for missing resort icons. Test the icon on the map, in Results, and in details. [Icon procedure](.agents/skills/ski-status-data-quality/SKILL.md#resort-icons)

## Product backlog

- [ ] Test three tasks in resort details. Find today's and tomorrow's conditions. Compare resorts for a weekend. Plan a trip with season history and pass access. [Interface review](../../docs/reviews/2026-11-20-ski-status-interface-review.md)
- [ ] Build a season calendar from verified daily reports. Remove duplicate observations. Check coverage before you add terrain, snow, and temperature. [Calendar design](readme.md#season-conditions-calendar)
- [ ] Extend the weather panel to more resorts. Fill missing observations and forecast fields. Test local dates, units, and missing values. [Forecast design](readme.md#resort-conditions-and-5-day-forecast)
- [ ] Add verified lodge locations to the map. Show the services at each location. [Visitor information](readme.md#inspect-and-compare-areas)
- [ ] Show published run access, length, maximum slope, and grooming status. [Terrain guide](readme.md#runs-and-lifts-at-resort-zoom)
- [ ] Store visited areas on the device. Add a filter and a backup format. [Visited areas](readme.md#visited-areas)

## Recurring checks

- [ ] Add regression tests for report expiry, shared views, failed map loads and permission checks as those paths change.
  Repeat the [coverage command](readme.md#local-checks). Use the [37-file comparison](../../docs/reviews/2026-12-15-ski-status-live-coverage.md#test-coverage) that includes the priority and Vail collectors.
  Report browser results separately. Vitest excludes the browser renderer interactions.
- [ ] Confirm pass access and discounts at the start of each season. Check the countries in each shared ski area. [Pass rules](readme.md#pass-access-by-product-and-date)
- [ ] Check missing and shared terrain after each build. Review changes to base points. Update the browser fixture when its terrain groups change. [Terrain importer](readme.md#runs-and-lifts-at-resort-zoom)
- [ ] Verify field scope, local ski dates, and reuse terms before you add a scheduled feed. Compare its values with the operator's report. [Report rules](readme.md#report-and-forecast-rules)

## Research

- [ ] Find operator policies for uphill travel. Record a source for each area.
- [ ] Evaluate a comparison of lift tickets, rentals, and dining prices. Check which sources publish dates and terms.
- [ ] Measure how long it takes to compare acreage, vertical drop, and lift count. [Interface review](../../docs/reviews/2026-11-20-ski-status-interface-review.md)
- [ ] Test a side-by-side view of terrain and mountain statistics. Use the same zoom for both maps. [Map display](readme.md#map-display)
- [ ] Test terrain overlays at resort-specific zoom levels. Keep a default for other areas. Compare 3D terrain and imagery at close zooms. [Map display](readme.md#map-display)
- [ ] Check sources for snowfall, slope angle, and freezing level layers. Check snow depth coverage outside the contiguous United States. Record reuse terms. [Report rules](readme.md#report-and-forecast-rules)
- [ ] Check sources for official weather warnings, avalanche forecasts, and avalanche terrain. Verify their coverage and reuse terms.
- [ ] Evaluate fitness app imports for ski tracks, trip totals, and records of runs and resorts visited. Review StatsHunters as a reference.
- [ ] Check if ski-day GPS tracks can identify runs and lifts. Measure the accuracy of estimates for lift queues and ride times.
- [ ] Verify ski-area boundaries and marked backcountry gates with operators or land managers. Record the source and check date. [Terrain audit](readme.md#openskidata-audit)
- [ ] Trace terrain errors to their source. Submit verified OpenStreetMap corrections when the source permits use. Check each correction in the next OpenSkiData build. [Terrain audit](readme.md#openskidata-audit)
