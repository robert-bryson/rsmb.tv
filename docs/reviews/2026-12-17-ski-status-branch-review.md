# Ski-status branch review

December 17, 2026

**Keep the merge on hold.** The fixes change the release candidate. The [candidate checks](../../projects/ski-status/TODO.md#candidate-checks) apply to the final commit.

The working tree was clean at `08b7d51` on `feature/ski-status`.
The comparison with `origin/main` at `a8e6083` covered 18 commits and 164 files.
The review used the [project guide](../../projects/ski-status/readme.md) and [release criteria](../../projects/ski-status/TODO.md#hosted-data-feeds).
The examples below use local test data.

## Standards

1. **Personal data changed hosted results.** A local OnTheSnow closure counted as a hosted confirmation for Palisades Tahoe.
   The [coverage audit](../../projects/ski-status/scripts/daily-coverage.ts) now filters both reports and poll history.
   The same [archive test](../../scripts/__tests__/skiCoverage.test.ts) counts the closure only in personal mode.
2. **A later poll changed an earlier result.** A failed poll at 18:05 reused the 16:55 manifest.
   The audit now ignores diagnostics with a check time after publication. Older records can lack that time.
3. **An old lift record hid a recent hold.** A 16:30 update masked an 18:27 hold on another chair.
   The [trial audit](../../projects/ski-status/scripts/monitor-trial.ts) now checks the hold time separately.
   The [test](../../scripts/__tests__/skiTrial.test.ts) counts the interruption once across two samples.
4. **An impossible distance confirmed skiing.** A report showed 17 km open with a total of zero.
   The [regional reader](../../projects/ski-status/scripts/regional-reports.ts) now treats that distance as inconclusive.
   The partner reader rejects inconsistent totals.
5. **A restart could restore a spent request.** The [request policy](../../projects/ski-status/scripts/request-policy.ts) now saves each partner reservation before sending.
   The [budget tests](../../scripts/__tests__/skiPartnerReports.test.ts) cover a failed save and a restart after attempt 1,200.
   A slow save left only 500 milliseconds for a request. The collector now checks the deadline again before sending.

The readers now share [one HTML parser helper](../../projects/ski-status/scripts/operator-document.ts).
It closes each document even if the second Ski Utah document fails to parse.
The [workflow guide](../github-actions-oidc.md#enable-ski-status-sync) now directs operators to the run artifact for diagnostics.

## Spec

1. **Report Pal could reverse a newer chair status.** The trail update advanced from 13:00 to 14:00 while the lift update moved back from 15:00.
   The [merge](../../src/features/ski-status/conditions.ts) now keeps the latest observation for each listed item.
   It recalculates counts only from complete timed inventories.
   The [tests](../../scripts/__tests__/mammothConditions.test.ts) cover open and closed chairs, reversed input order and a delayed lift overview.
2. **Chamonix could miss a reopening.** At 09:10 a chair opened for a run already open at 08:45.
   The [reader](../../projects/ski-status/scripts/chamonix-source.ts) uses the new chair time to order the reports.
   It keeps 08:45 for the age of the skiing confirmation.
3. **An older notice could cancel a current opening.** Ski NH and Ski Vermont now check schedule times and reject invalid dates and weekdays.
   [Ski Utah](../../projects/ski-status/scripts/mountain-associations.ts) checks the timestamp and snow readings for countdowns and closures.
   The [association tests](../../scripts/__tests__/skiAssociationReports.test.ts) cover stale, future and malformed notices.
4. **A successful page could suppress a retry.** The [scheduler](../../projects/ski-status/scripts/collection-schedule.ts) now tracks each Vail and Fernie page separately.
   The [Vail tests](../../scripts/__tests__/vailConditions.test.ts) check both directions after HTTP 429.
   The [Fernie test](../../scripts/__tests__/skiCollector.test.ts) checks the requested path.
5. **The audit missed late morning confirmations.** It now compares both pairs of [adjacent windows](../../projects/ski-status/readme.md#daily-coverage).
   A gap still prevents a comparison.
6. **The hosted filter discarded eligible terrain.** A personal summary with station snow and independent terrain lost the terrain record.
   The [filter](../../shared/skiHostedReport.ts) now keeps both independent sources and their times. It discards the personal summary.
7. **The public verifier could accept one forecast.** An uppercase host and explicit port made the verifier count only the returned locations.
   The [verifier](../../projects/ski-status/scripts/verify-conditions.ts) now resolves the feed directory before selecting the forecast scope.
   The [tests](../../scripts/__tests__/syncSkiStatus.test.ts) also reject credentials and unsafe feed URLs before the first request.

## Verification

Both runs used Node.js 24.23.0, npm 12.2.3 and the same 20 API test files.
The baseline was `08b7d51`. The second run included the fixes in this review.

| Measure | Before | After |
| --- | ---: | ---: |
| Passing tests | 406 | 430 |
| Statement coverage | 81.60% | 81.88% |
| Branch coverage | 77.92% | 78.47% |
| Function coverage | 86.17% | 86.38% |
| Line coverage | 83.71% | 84.01% |

Run this command from the repository root in Bash or Zsh.

```bash
npm run test:coverage -- \
  scripts/__tests__/{lakeLouise,mammoth,operatorSnow,priority,skiBig3,snotel,vail}Conditions.test.ts \
  scripts/__tests__/ski{AssociationReports,Collector,CollectorRun,Coverage,ExpandedReports,JapanReports}.test.ts \
  scripts/__tests__/ski{OperatingStatus,OperatorExpansion,OperatorTrial,PartnerReports,RegionalReports,Trial}.test.ts \
  scripts/__tests__/syncSkiStatus.test.ts \
  --coverage.include='projects/ski-status/scripts/*.ts' \
  --coverage.include='shared/ski*.ts' \
  --coverage.include='src/features/ski-status/conditions{,-feed,-response}.ts'
```

`npm run lint` and `npm run typecheck` passed. The collector package built and loaded in an isolated directory.
The comparison excludes component tests. The tests used fixtures for provider responses.
The GitHub results and phone preview for `08b7d51` predate these changes.

Standards had five findings, including personal data in hosted results. Spec had seven, including a false reopening from stale lift data.
