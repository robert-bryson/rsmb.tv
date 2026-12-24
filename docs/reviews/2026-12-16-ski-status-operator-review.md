# Ski-status operator review

December 16, 2026. The review covered the uncommitted work on `feature/ski-status` at `58e20e4`, including the new files.

**Keep all eight readers in the private trial.** A replay checks parsing and recovery. It cannot establish reliability over seven days.
The default hosted configuration still covers only 13 of 30 benchmark resorts.
The [release check](../../projects/ski-status/readme.md#daily-coverage) requires 15 current reports at 11:00 on each of seven complete local dates.

The two reviews used different criteria. Each table keeps its own findings, including issues that both reviews found.
All changes below apply to the reviewed branch. The public v1 report format is unchanged.

## Standards

The [collection rules](../../projects/ski-status/readme.md#scheduled-collection-and-private-trial) govern evidence, request limits and recovery.
The repository also defines [module ownership](../shared-modules.md#ownership) and [writing rules](../README.md#writing-rules).

| Finding | Failure and correction |
| --- | --- |
| 1. Independent observations | A daily update could discard a valid lift file after a failed request. The [trial reader](../../projects/ski-status/scripts/operator-trial.ts) now merges each clock separately. |
| 2. Complete dates | The [audit](../../projects/ski-status/scripts/monitor-trial.ts) included partial dates in supplier ratios. It now uses the same complete local dates for gains and requests. |
| 3. Module ownership | Browser code received a download URL and suspension rules. The [collector](../../projects/ski-status/scripts/operator-snow-source.ts) now owns those settings. |
| 4. Deferred work | A quota delay or HTTP 429 consumed the whole window. Each deferred file remains due. A successful companion file keeps its reservation. |
| 5. Mountain scope | One Sun Valley closure could cancel a neighboring opening. A later closure on the same mountain could also go undetected. The [reader](../../projects/ski-status/scripts/operator-candidates.ts) checks the named subject and excludes uphill restrictions. |
| 6. Supplier identity | A recognized adapter could give an unexpected publisher independent backup credit. The [provider check](../../projects/ski-status/scripts/provider-dependency.ts) now requires matching identities. |
| 7. Regional fallback | The area details missed association fallback at 50 areas. The [source lookup](../../shared/skiReportOrigin.ts) now uses the same association membership as the collectors. |
| 8. Restart isolation | The first reader after an upgrade could inherit another supplier's report and dispute. [Publication](../../projects/ski-status/scripts/conditions-publication.ts) checks the old publisher before migration or snapshot reuse. |
| 9. Instruction length | The definition of direct reporting exceeded the instruction limit. The plan now uses a shorter definition. |
| 10. Terminology | The release guide called all 31 resort summaries direct. It now identifies 19 operators and 12 platform areas. |
| 11. Future service | A Snowriver sentence ending in “on Saturday” could confirm skiing today. The reader now requires a complete present-day statement. |

The following design findings were judgment calls.

| Finding | Change |
| --- | --- |
| 12. Duplicated identity and clock rules | Report Pal now shares publisher identities with the display. The inventory uses the reader's clock type. Only the operator gets its sector ID. |
| 13. Duplicated cache lookup | Schedule, publication and backup checks now use one lookup for source records and legacy records. |
| 14. Duplicated comparison rules | The audit reuses the cutoff result and the provider independence check. |
| 15. Unclear date arguments | The reader now selects a named format instead of two Boolean arguments. |

## Spec

The [direct operator plan](2026-12-16-ski-status-direct-operator-plan.md) defines the trial and the conditions for later promotion.

| Plan requirement | Failure and correction |
| --- | --- |
| 1. “Test an open sector next to a closed sector.” | Shared bulletins could return two unknown decisions. The tests now check simultaneous opening and closure at Sun Valley and Snowriver. |
| 2. “Keep valid observations until expiry.” | An older daily bulletin could suppress a newer lift file. The [Kicking Horse tests](../../scripts/__tests__/skiOperatorTrial.test.ts) cover both partial failures and reversed update order. |
| 3. “Compare identical samples for seven complete days.” | A partial day could appear in the 11:00 gain rate. A missing candidate now excludes that date. A valid unknown report remains a sample. |
| 4. “Never restore a withdrawn opening from an older regional report.” | Adding candidates could only increase the count. The comparison now subtracts withdrawals and lists the affected areas under `losses`. |
| 5. “Share parsing only for matching fields.” | The new parser rejected a valid Fernie headline and extended closure authority. The [regression tests](../../scripts/__tests__/priorityConditions.test.ts) preserve Fernie's opening rule. Only Kicking Horse tests the new closure rule. |
| 6. “Mark uncertain origins as unknown.” | A known reader could mask the wrong publisher. An unmatched publisher receives no independent backup credit. |
| 7. “Use the last sample within 15 minutes before or at each cutoff.” | A late candidate could discard a valid earlier pair. The audit now keeps the last ready pair and preserves the original publication time. |
| 8. “Record which fields the source can confirm.” | Jackson Hole had a feed clock but no lift clock. The [inventory](../../projects/ski-status/scripts/source-inventory.ts) now distinguishes those clocks and lists separate snow and terrain feeds. |
| 9. “Honor `Retry-After`.” | The next permitted tick could skip a deferred request. Tests cover cooldown, a partial retry, a restart and the rolling attempt limits. |
| 10. “Identify a regional fallback when it supplies the status.” | The [display tests](../../src/test/skiStatusComponents.test.tsx) now cover operator, platform, association, fallback and regional-only reports. |

## Verification

The [documented V8 run](../../projects/ski-status/readme.md#local-checks) used the same test filters and source paths before and after the review.

| Measure | Before fixes | After fixes |
| --- | ---: | ---: |
| Passing ski-status tests | 773 | 785 |
| Statements | 80.49% | 80.91% |
| Branches | 78.94% | 79.33% |
| Functions | 83.19% | 83.65% |
| Lines | 82.26% | 82.60% |

All 4,413 Vitest tests and 41 Python tests passed with the local staging archive.
The TypeScript checks, changed-file lint and collector build passed.
The request policy saves the trial budget before it sends a request. A failed save blocked the request in the test.

Two offline restarts preserved the report checksums for 446 personal rows and 140 hosted rows.
The suspended Brundage record stayed inactive.
The [saved December 16 responses](2026-12-16-ski-status-direct-operator-plan.md#replay-results) confirmed skiing at four of eight candidates.
The other four decisions remained unknown. No candidate entered either publication.

The [remaining release work](../../projects/ski-status/TODO.md#operating-reports) includes the full trial and hosted verification.
The December 16 gap excludes that date. No private comparison contributes to release approval.

The standards review found 15 issues. The most serious was supplier substitution on restart.
The specification review found 10 issues. The most serious was a withdrawn opening that still counted as current.
