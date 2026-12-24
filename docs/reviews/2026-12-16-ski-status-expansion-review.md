# Ski-status operator expansion review

December 16, 2026. The review covered all uncommitted changes on `feature/ski-status` at `1c343a1`, including new files.
The [expansion plan](2026-12-16-ski-status-operator-expansion-plan.md) defines the comparison.
The [project task list](../../projects/ski-status/TODO.md#operating-reports) tracks the remaining release work.

**Keep the eight readers private.** The default hosted configuration still supports 13 of the 30 benchmark resorts.
The [release check](../../projects/ski-status/readme.md#daily-coverage) requires 15 current reports at 11:00 on each of seven complete local dates.
A private result cannot satisfy this check. The public v1 format did not change.

## Standards

The review used the [report rules](../../projects/ski-status/readme.md#report-and-forecast-rules), [collector instructions](../../projects/ski-status/readme.md#private-operator-comparison) and [writing rules](../README.md#writing-rules).
The tables describe the original defects and their corrections. The two reviews can identify the same defect.

| Finding | Failure and correction |
| --- | --- |
| 1. Publisher identity | A missing input could match a dated unknown decision. Two publishers in the same family could also match. The [comparison](../../projects/ski-status/scripts/operator-comparison.ts) checks the publisher, origin, family, source time, expiry and decision. |
| 2. Withdrawn opening | Hosted recovery skipped corrections at the same source time. A Big White test retained skiing after the operator corrected the open lift count to zero. [Recovery](../../projects/ski-status/scripts/trial-window.ts) now applies the publication rules and preserves the dispute. |
| 3. Evidence of skiing | The Mammoth reader accepted any open lift except one spelling of “Gondola”. The [reader](../../projects/ski-status/scripts/operator-inventories.ts) requires a known ski chair and an explicit dated skiing statement. Contradictory updates prevent confirmation. |
| 4. Access denial | An HTTP 200 denial page caused another JSON request at the next check. The [HTTP reader](../../projects/ski-status/scripts/conditions-http.ts) now detects the denial before parsing JSON. The request policy suspends the endpoint. |
| 5. Lift age | Held and scheduled counts could outlive their observations. The [private sample](../../projects/ski-status/scripts/operator-trial.ts) now retains the necessary lift times. The audit checks each time at the cutoff. |
| 6. Collection instructions | The guide omitted recovery between requests. It now distinguishes a recovered report from a successful poll. The plan identifies the earlier target calculation as historical. |

The following design findings required judgment.

| Finding | Change |
| --- | --- |
| 7. Duplicate decision rules | The [replay](../../projects/ski-status/scripts/operator-replay.ts) and the estimates now share expiry and withdrawal rules. Verified losses use the two publication results. |
| 8. Reader capabilities | The response format controlled whether a reader could withdraw skiing. The [reader definition](../../projects/ski-status/scripts/operator-candidates.ts) now specifies that authority. The optional inventories have none. |
| 9. Audit responsibilities | The audit repeated the daily metrics and mixed journal parsing with selection. The [sample reader](../../projects/ski-status/scripts/trial-samples.ts) now validates journals and selects cutoff samples. The comparison calculates both sets of metrics. |

## Spec

Each entry refers to the [requirements for the comparison](2026-12-16-ski-status-operator-expansion-plan.md#1-establish-a-reliable-comparison) or the [reader measurements](2026-12-16-ski-status-operator-expansion-plan.md#2-measure-the-effect-of-each-reader).

| Plan requirement | Failure and correction |
| --- | --- |
| 1. “Verify that recovery preserves source times, conflicts and withdrawals.” | A missing collection could leave a withdrawn opening in the hosted cache. The collector now checks the restored snapshot first. A failed shared request remains a failure after recovery. |
| 2. “Compare the control with the saved output before trusting the result.” | An empty replay could earn a gain against a dated report. The audit distinguishes a missing operating input from a valid snow-only report. A mismatch excludes the date. |
| 3. “Repeat the replay without each major supplier.” | The audit calculated losses only from selected reports outside the trial roster. In a Deer Valley test, removing Ski Utah exposed a current regional report. The audit now replays areas with multiple operating sources. |
| 4. “Use the last complete pair within 15 minutes before or at each cutoff.” | A later publication without a private result could hide a valid pair. The audit searches earlier collections in the same configuration. The published coverage figure keeps its original cutoff. |
| 5. “Require a same-day observation within 60 minutes for live lift service.” | One recent lift could hide an expired hold. The test checks a 09:56 hold and a 10:00 schedule at 11:00. Only the schedule remains current. |
| 6. “Separate reused responses from extra requests.” | The hosted journal lacked the checks used for first confirmation and reuse. Both journals now record the same checks. The audit separates failed area checks from failed requests. |
| 7. “Check each candidate at all 21 cutoffs.” | Different collections could pass the paired check. The [audit](../../projects/ski-status/scripts/monitor-trial.ts) now compares the collection time and candidate evidence for each area. Missing configuration data prevents a pass. |

## Verification

The [ski-status checks](../../projects/ski-status/readme.md#local-checks) used the same V8 filters as the [expansion baseline](2026-12-16-ski-status-operator-expansion-plan.md#verification).

| Measure | Before review | After review |
| --- | ---: | ---: |
| Passing ski-status tests | 802 | 815 |
| Statements | 81.34% | 81.68% |
| Branches | 79.70% | 80.32% |
| Functions | 84.14% | 84.41% |
| Lines | 83.03% | 83.35% |

All 4,443 Vitest tests and 41 Python tests passed with the local staging archive.
The project and test TypeScript checks passed. The changed files passed lint. The collector build succeeded.

The [expansion tests](../../scripts/__tests__/skiOperatorExpansion.test.ts) simulate seven local dates for all eight readers.
Each mode matched 168 comparisons. The private results met both trial targets. The simulated hosted reports did not pass the release check.
The [collector tests](../../scripts/__tests__/skiCollectorRun.test.ts) check publication and recovery.
An offline restart preserved the report checksums for 446 personal rows and 143 hosted rows. It made no requests.
A separate check covered all 598 catalog areas in each mode.
All 63 personal selections and eight hosted selections with replay inputs matched their controls.

The first comparison of receipt times rejected 17 valid personal records.
An unchanged report can retain its earlier receipt. An independent snow update can also give the report a later receipt.
The audit checks the original operating time. It rejects inputs received after the collection check.

The [source inventory](../../projects/ski-status/scripts/source-inventory.ts) identifies the missing evidence for all 17 hosted benchmark gaps.
The two optional readers remain inactive. Brundage remains suspended after HTTP 403.

The saved Mammoth inventory contained 22 scheduled lifts and three closed lifts.
The Meadows inventory contained six scheduled lifts and five closed lifts. Neither inventory confirmed skiing.
The December 16 audit retained 25 current personal benchmark reports at 11:00. It rejected the incomplete date.

The paired runner restarted at 05:35 UTC on December 17. It retained the eight original readers and the December 25 stop time.
At 05:40 UTC, both journals recorded the same collection time, roster, revisions and candidate evidence.
Neither publisher made a request in that window.
December 18 through 24 remains the earliest possible seven-day comparison.

The standards review found nine issues. The most serious was the retained opening after a correction.
The specification review found seven issues. The most serious was the false gain from missing control evidence.
