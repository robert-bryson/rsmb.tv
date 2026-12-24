# Ski-status trial recovery and provider audit

December 16, 2026

**Keep the hosted scheduler on hold.** Only 13 of the 30 benchmark resorts have a default hosted source.
The [release check](../../projects/ski-status/readme.md#daily-coverage) requires 15 current statuses at 11:00 on seven complete local days.

The working tree was clean at `2ec0b38` on `feature/ski-status`.
The review used `origin/main` at `a8e6083` as the baseline.
The detailed checks focused on the latest collectors, the paired trial and the published status rules.

## Trial recovery

**High severity.** A single date mismatch blocked the entire personal snapshot and the subsequent hosted trial.
The runner recorded `invalid field reports.78` at 17:40, 17:45 and 17:50 UTC.
The [snapshot validator](../../src/features/ski-status/conditions.ts) correctly rejected the row.

Castle Mountain reported snow on December 15. OnTheSnow reported skiing on December 16.
The regional report had a timestamp and no separate local date.
JSON omitted the missing date when the collector saved its private journal.
After reload, the [publisher](../../projects/ski-status/scripts/conditions-publication.ts) combined the old snow date with the new operating time.

An offline replay reproduced the failure with all 446 rows and with Castle Mountain alone.
Restoring the missing operating date field to `undefined` fixed both replays.
The publisher now selects the operating fields again before it combines the reports.
The [regression test](../../scripts/__tests__/skiRegionalReports.test.ts) saves and reloads the journal across two checks.
It verifies that the snow date survives and that the report checksum stays the same.

The paired runner restarted at 17:52 UTC with its existing journals, request budgets and end time.
Both collectors completed the 17:55 UTC check without an upstream request.
The 18:00 UTC collection made 23 requests and processed 250 forecast locations. No request failed.
The hosted trial used the same responses. Both manifests and their report and forecast checksums passed verification.
The failed checks remain in the history. The trial has no complete paired day yet.

| At 18:00 UTC | Current areas | Current benchmark reports | Base or area forecasts | Summit forecasts |
| --- | ---: | ---: | ---: | ---: |
| Personal | 306 of 598 | 26 of 30 | 594 | 16 |
| Hosted sources on the local runner | 35 of 598 | 5 of 30 | 594 | 16 |

These counts describe one instant. The trial measures each resort at its own local cutoff.
Mountain News supplied 258 of the 306 personal confirmations. No independent source confirmed those 258 decisions at that check.
A Mountain News outage would leave 48 confirmations.

A separate [regional fallback test](../../scripts/__tests__/skiRegionalReports.test.ts) found two linked lift errors.
A current inventory disappeared when the regional report replaced an expired operator summary.
The publisher now keeps the inventory source and time. Matching totals from another bulletin cannot establish inventory completeness.

## Standards

The review checked the [report rules](../../projects/ski-status/readme.md#report-and-forecast-rules) and [collection schedule](../../projects/ski-status/readme.md#scheduled-collection-and-private-trial).
The first four findings violated documented rules. The fifth was a maintainability concern.

| Finding at `2ec0b38` | Correction and evidence |
| --- | --- |
| 1. A missing count withdrew confirmed skiing. Big White lost an opening when the next bulletin omitted the lift count. | The [merge](../../src/features/ski-status/conditions.ts) keeps the original confirmation and time. The [publication test](../../scripts/__tests__/syncSkiStatus.test.ts) then supplies zero open lifts and checks the withdrawal. |
| 2. A throttled follow-up bypassed its deadline. A Vail page became due after 165 minutes. | The [scheduler](../../projects/ski-status/scripts/collection-schedule.ts) preserves the completed morning slot. It checks the 150-minute limit again after a delay. |
| 3. A cached report restored backup credit after a same-time correction. | The private journal keeps the disputed time for each source and area. The [tests](../../scripts/__tests__/skiCatalogCoverage.test.ts) cover both sources, a restart, an identical response and a newer bulletin. |
| 4. Even sample sizes used the upper middle time. Jay Peak moved to 07:40 instead of 06:55. | The [calendar tests](../../scripts/__tests__/skiCollector.test.ts) check four and six observations. The scheduler averages both middle times before rounding. |
| 5. The scheduler repeated provider rules during recovery. The terrain schedule blocked a deferred Open Data Hub summary. | Selection and recovery now share the schedule for each channel. A [reader test](../../scripts/__tests__/skiCollector.test.ts) retrieves two summaries and one inventory. |

The hourly GitHub fallback still uses temporary storage. Its request history ends with the job.
The [rollout guide](../../projects/ski-status/readme.md#aws-collector-rollout) describes this limitation.

## Spec

The review checked the [paired trial](../../projects/ski-status/readme.md#scheduled-collection-and-private-trial), provider comparisons, shared reports and AWS rollout.

| Finding at `2ec0b38` | Correction and evidence |
| --- | --- |
| 1. High. Steamboat still showed skiing after a newer closed-group report. | The [association readers](../../projects/ski-status/scripts/mountain-associations.ts) retain validated withdrawal evidence. [Tests](../../scripts/__tests__/skiAssociationReports.test.ts) cover Colorado, Utah, an override, an older report and a cached check. A withdrawal alone leaves status unknown. |
| 2. High. The private AWS trial selected personal sources and skipped hosted activation checks. | [Lambda](../../projects/ski-status/scripts/collector-lambda.ts) now uses hosted sources in both AWS modes. [Simulated S3 tests](../../scripts/__tests__/skiCollectorRun.test.ts) verify private storage, unpublished drafts and duplicate events. |
| 3. Medium. An unchanged clock regained backup credit five minutes after a conflicting report. | A cached check cannot clear the [conflict](../../projects/ski-status/scripts/conditions-diagnostics.ts). A newer source report can restore eligibility. |
| 4. Medium. Opposite provider decisions appeared identical to missing evidence. | The [audit](../../projects/ski-status/scripts/monitor-trial.ts) retains the other provider family and status. [Tests](../../scripts/__tests__/skiTrial.test.ts) exclude expired reports and providers with a common supplier. |
| 5. Medium. A saved SnoCountry comparison changed on the next day. | The [offline command](../../projects/ski-status/scripts/evaluate-snocountry.ts) accepts a fixed cutoff with an offset. It rejects a later manifest, a future cutoff or a damaged snapshot. |
| 6. Low. Even samples delayed the expected morning check. | The scheduler now adds ten minutes to the rounded median. The request limit stays the same. |

## Verification

Both runs used the [same ski-status coverage filters](../../projects/ski-status/readme.md#local-checks), installed dependencies and staged assets.
The baseline used an isolated Git archive of `2ec0b38`. Each run included 47 test files.

| Measure | Before | After |
| --- | ---: | ---: |
| Passing tests | 743 | 761 |
| Statements | 79.74% | 80.01% |
| Branches | 78.20% | 78.59% |
| Functions | 82.41% | 82.69% |
| Lines | 81.48% | 81.73% |

The full repository suite passed 4,389 Vitest tests and 41 Python tests.
All 202 ski-status browser tests passed in Chromium and WebKit. These tests used the staged terrain archive.
Lint and TypeScript checks passed. The collector archive built and loaded locally. The Vite build passed in test mode.
The AWS tests used simulated storage. The private trial used the local runner.
See the [release checklist](../../projects/ski-status/TODO.md#candidate-checks) for checks that still need evidence.

**Standards had five findings. The worst was loss of a valid opening. Spec had six findings. The worst was a false skiing confirmation after withdrawal.**
