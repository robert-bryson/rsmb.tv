# Ski-status collector recovery and coverage review

December 15, 2026 · Pacific time · Branch `feature/ski-status` at `cc3dc3d`

**Keep the hosted scheduler on hold.** The hosted configuration has a resort or regional source for only 12 of the 30 priority resorts.
The [rollout target](../../projects/ski-status/readme.md#daily-coverage) requires 15 current statuses at 11 a.m. local time on seven complete days.
The 12 are an upper limit. Snow-only observations, stale reports and failed requests can reduce this number.

The working tree was clean at the start of the review.
The comparison used `origin/main` at `a8e6083` and included ten branch commits.
The detailed checks focused on the three unpushed commits, especially the new scheduler and its recovery paths.
The findings below describe the starting code and the local corrections.

## Standards

| Risk | Reproduction and correction |
| --- | --- |
| High · An old writer could reopen a closed resort | Writer A saved an open report. Writer B published a closure. With no poll due, writer A published its old observation again. The [publisher](../../projects/ski-status/scripts/conditions-publication.ts) now checks the active manifest hash before it uses private observations. It rebuilds the cache and forecast schedule after a writer change or restore. HTTP validators expire with the cache. Request budgets and suspensions remain in effect. |
| High · An incomplete hosted catalog could go live | A station reading and a forecast passed the old activation check after all direct summaries failed. The private draft now records whether a direct resort summary passed. Activation also requires both forecast coverage checks. [Release checklist](../../projects/ski-status/TODO.md#hosted-data-feeds) |
| High · An invalid retention rule kept a skiing confirmation | The [Loveland reader](../../projects/ski-status/scripts/operator-snow-source.ts) required a positive status or a snow measurement. It now accepts a consistent, dated bulletin with zero open lifts, trails and acres. It still rejects missing or inconsistent counts. [Report rules](../../projects/ski-status/readme.md#report-and-forecast-rules) |
| High · A cooldown consumed unsent work | The [scheduler](../../projects/ski-status/scripts/collection-schedule.ts) reserved work before the HTTP policy could defer it. It now releases deferred and rate-limited work for a later permitted check. A failed forecast commit restores the previous schedule and keeps the cost of the request. |
| High · A block page looked like a success | The Vail reader parsed HTML after the transport recorded success. The [shared HTML reader](../../projects/ski-status/scripts/conditions-http.ts) now checks for denial pages before it records success. A changed query cannot bypass a suspension on a batch service. |
| Medium · The two coverage jobs applied different rules | The private audit omitted the midday warning and the split between skiing and closures. Both paths now use the [same cohort, reporting hours, target and warnings](../../projects/ski-status/scripts/daily-coverage.ts). |

Additional checks found two problems in the command-line path.
The command lost poll diagnostics when every source failed. It now saves sanitized results even if publication fails.
The [private journal](../../projects/ski-status/scripts/collector-store.ts) now rejects the site's public data bucket before it sends an S3 request.
The [entry point tests](../../scripts/__tests__/skiCollectorRun.test.ts) check both changes with simulated failures.

## Spec

The [refresh plan](2026-12-15-ski-status-refresh-architecture.md#implementation-order-and-acceptance-checks) requires independent evidence, bounded requests and comparison with the hourly schedule.
These checks use the same inputs for both schedules.

| Requirement | Result after correction |
| --- | --- |
| Respect operator withdrawals | A Loveland bulletin with 5 open lifts, 13 trails and 179 acres followed by three zeros changes the status from limited to unknown. Zero counts alone cannot confirm closure. |
| Recover deferred work | A 15-minute HTTP 429 cooldown prevents a forecast request until the first eligible tick. A quota delay with no request leaves the last attempt time intact. |
| Stop on access denial | After two Vail pages returned denial text with HTTP 200, the next process made zero requests to those pages. The test also checks that the journal excludes the page text. |
| Preserve independent station observations | A 16:00 station reading survived a 15:00 reading, an HTTP 503 error and a tick with no station poll. The [station merge](../../src/features/ski-status/conditions.ts) now compares the incoming reading with the last published one. |
| Distinguish coverage from availability | A complete day with only two confirmed resorts triggers the target warning without creating a sample gap. Each row records the evidence state and any poll failure. The [trial audit](../../projects/ski-status/scripts/monitor-trial.ts) uses the map's expiry rules. |
| Detect short interruptions | A closure and lift hold between 11:30 and 11:50 appeared in neither the three daily checks nor the hourly samples. The audit now compares every sample and reports one incident for each continuous difference. |

The hourly comparison measures what the previous schedule would have shown when the more frequent collector first detected a change.
It cannot prove the actual start time of an interruption. Check disputed events against dated operator bulletins.

## Verification

The [project coverage command](../../projects/ski-status/readme.md#local-checks) used the same filters and production source paths before and after the changes.
The baseline ran from an isolated Git archive of `cc3dc3d` with the same installed dependencies.
The [recovery tests](../../scripts/__tests__/skiCollector.test.ts) and [trial tests](../../scripts/__tests__/skiTrial.test.ts) use synthetic provider responses and local files.

| Ski-status coverage | Before | After |
| --- | ---: | ---: |
| Passing tests | 663 | 685 |
| Statements | 76.19% | 78.24% |
| Branches | 74.88% | 76.88% |
| Functions | 79.08% | 80.45% |
| Lines | 77.81% | 79.95% |
| Collection run lines | 25.00% | 98.73% |
| Lambda handler file lines | 0.00% | 100.00% |

Each coverage run skipped one test that needs the Heavenly terrain archive.
The Lambda tests used a simulated S3 client. They check private and hosted publication and duplicate events.

The full repository run used the staged archive. All 4,314 Vitest tests and 41 Python tests passed.
Four build and image tests timed out during a concurrent browser run. They passed in the separate full run with the original time limits.
All 202 ski-status browser tests passed in Chromium and WebKit.
Lint, the project and test type checks, the production build and the collector bundle passed.

The previous local journal loaded successfully. An offline replay with no sources due preserved all 430 stored rows and the manifest checksum.
It wrote no files. This check verifies recovery and preservation. It cannot establish live accuracy.

The private trial started on the earlier revision. It uses more sources than the hosted configuration.
Collect seven complete days of hosted results before you approve the switch.

The standards review found six issues. The highest risk was an obsolete report replacing a closure.
The spec review found six issues. The highest risk was a skiing confirmation that survived an operator withdrawal.
