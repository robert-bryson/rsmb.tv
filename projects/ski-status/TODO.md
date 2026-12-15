# ski-status tasks

Use the project guide for procedures. Read the dated reviews for test results. [Project guide](readme.md), [Review index](../../docs/README.md#reviews)

## Release checks

**Hold production until the remaining release checks pass.** Release the resort catalog, terrain and forecasts first.
Show the scope of current operating reports in **Ski today**. Keep official conditions links available for named resorts.
[December 15 review and reproductions](../../docs/reviews/2026-12-15-ski-status-release-readiness.md)

| Order | Work | Decision |
| --- | --- | --- |
| 1 | [Local fixes](#local-fixes) | Local regressions passed. Repeat the affected checks if the candidate changes. |
| 2 | [Candidate checks](#candidate-checks) | Test one candidate with its final assets. Complete the phone check before merge. |
| 3 | [Hosted preview](#hosted-preview) | A push to `main` can start production automatically after validation. The workflow has no manual pause. |
| 4 | [Hosted data feeds](#hosted-data-feeds) | Verify the deployed site and conditions publication. Keep live driving coverage separate. |

### Local fixes

The [candidate checks](../../docs/reviews/2026-12-15-ski-status-candidate.md) cover navigation, site search, report monitoring and catalog corrections.
The [engineering review](../../docs/reviews/2026-12-15-ski-status-engineering.md) records the follow-up fixes and verification.
The public mirror contains all 605 runtime files. Keep the verified archive in local staging until the NAS is available.

### Candidate checks

- [ ] **Verify the branch revision.** Match the [Sync Ski Status](../../.github/workflows/sync-ski-status.yml) dry run to the candidate commit.
  Check `ski-conditions-run` for accepted resort summaries and fresh forecasts. Repeat this check after any revision change.
  The [previous dry run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49613555923) covers only `45eab71`.
  If the runtime assets change, repeat the [mirror checks](readme.md#release-assets) with an empty asset directory.
- [ ] **Check a physical phone.** Serve the production bundle from the candidate. Find a resort with a missing or expired report.
  Open **All resorts**, **Official conditions** and **Getting there**. Close details and return to the map.
  Confirm that the controls remain reachable. Record the device, browser, revision and result with the [discovery checks](readme.md#release-checks).

### Hosted preview

- [ ] **Before merge**, confirm that the [pull request checks](../../.github/workflows/ci.yml) pass, including `ci` and `mail-dns`.
  Repeat affected checks if the candidate changes. Record the current production revision for recovery.
- [ ] **On the push to main**, follow the [automated release](../../scripts/release-amplify.js).
  Verify the `release-validation` report against the resulting `main` commit and Amplify `previewJobId`.
  Require a matching archive checksum and valid HTTP 206 byte ranges. Confirm that `skiTerrainRanges` exceeds zero.
  Check the Heavenly Gondola and Cloud 9 tooltips.
  The [release proof](../../docs/release-validation.md#release-proof) must match that revision and job and be at most 24 hours old.
  If validation fails, keep the previous deployment. Correct the failure and rerun the gated workflow.

### Hosted data feeds

- [ ] **Confirm the catalog release.** Match production `deployment.json` to the released commit and production job.
  Repeat the named search and terrain checks. Run [**Sync Ski Status** on main](../../docs/github-actions-oidc.md#enable-ski-status-sync) with publication enabled.
  Compare the public `catalogRevision` with the candidate digest. Check the summary counts, current reports and fresh forecasts against configured locations.
  At least one resort summary must succeed. More than half of the configured bases must have fresh forecasts.
  Run `node --import tsx/esm projects/ski-status/scripts/verify-conditions.ts`. Verify the previous manifest and the next scheduled check.
  Record both job IDs, validation evidence and coverage in a dated review before announcing availability.
- [ ] **Enable live driving separately.** Deploy the scoped role for the [driving jobs](../../.github/workflows/sync-ski-driving.yml).
  Set `AWS_SKI_DRIVING_SYNC_ROLE_ARN` to the deployed role. Run [**Sync Ski Driving** on main](../../docs/github-actions-oidc.md#enable-ski-driving-sync).
  If the manifest still fails, check publication in storage and delivery through the public origin separately.
  Verify the public manifest and each report and camera checksum. Confirm provider times in **Driving coverage**.
  Simulate a failed refresh with fixtures. Retained bulletins must show **Last reported**. Verify [recovery on the next refresh](driving-map-plan.md#implementation-order-and-acceptance-checks).

**Recovery.** For a bad conditions publication, use the [previous manifest procedure](readme.md#restore-a-previous-manifest) and repeat verification.
For a site regression, revert the faulty change through the same release workflow. Keep the old asset paths available.
The catalog can launch with unavailable road reports after the fallback passes. Announce live coverage only for verified providers.

## Driving map

- [ ] Check WSDOT alert fields with an access code. Verify each matched road section up to its exit. [Washington sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Compare credentialed UDOT events with the official map. Check direction, mileposts, and the affected section. [Utah sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Check a TripCheck sample and the reuse terms. Add verified Oregon coverage and parking entrances by corridor. [Oregon sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Verify county, route, direction, and postmile limits on the California approaches. Compare a matching closure and a bulletin past the turn. [California sources](driving-map-plan.md#official-sources-and-pilot-corridors)
- [ ] Evaluate a route provider for driving distance and time. Check route coverage and closure handling. [Travel estimate checks](driving-map-plan.md#implementation-order-and-acceptance-checks)

## Rockies report pilot

Lake Louise and Banff Sunshine matched the operator reports in the last spot check. Mt. Norquay returned HTTP 500. [Rockies spot checks](../../docs/reviews/2026-11-21-ski-status-engineering-review.md#rockies-spot-checks)

- [ ] Confirm the storage and display terms for Banff Sunshine and Mt. Norquay. [Report sources](readme.md#sources-and-pilot)
- [ ] Recheck the Mt. Norquay XML feed. If it responds, compare its counts with the operator's report. [Report sources](readme.md#sources-and-pilot)
- [ ] Compare **Ski today** with the three operator reports for seven ski days. Verify at least 19 of 21 area days. Record local dates, times, and differences in terrain counts. [Pilot checks](readme.md#conditions-publication)

## Catalog and visitor data

Start with the latest batch checkpoint. Check the recorded retry dates. [Coverage counts](readme.md#catalog), [Acreage review queue](research/data-quality-queue.md), [Data quality log](research/data-quality-log.md)

### Area records

- [ ] Complete the largest downhill areas first. Fill the six comparison fields. Record units, scope, source, and check date. [Batch order](.agents/skills/ski-status-data-quality/SKILL.md#choose-a-batch), [Catalog coverage](readme.md#catalog)
- [ ] Verify official conditions links for areas without a report. Check that each link covers the area. [Catalog](readme.md#catalog)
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
