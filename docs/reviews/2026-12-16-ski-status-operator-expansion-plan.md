# Ski-status direct operator expansion plan

December 16, 2026. Phase two for `feature/ski-status` at `1c343a1`.
This plan follows the [first eight readers](2026-12-16-ski-status-direct-operator-plan.md#implementation-record) and their [code review](2026-12-16-ski-status-operator-review.md).
The [project task list](../../projects/ski-status/TODO.md#operating-reports) tracks the work.
The [implementation record](#implementation-record) lists the verified changes and remaining limits.
The [expansion review](2026-12-16-ski-status-expansion-review.md) records the subsequent fixes and tests.

**Keep the eight candidates private. Start the next investigation with Mammoth, RED Mountain and Mt. Hood Meadows.**
Only Castle Mountain and Kicking Horse can improve the 30-resort benchmark in the current trial.
Even if both qualify, all 15 configured resorts must report every day to meet the hosted minimum.
Aim for 18 eligible resorts. Find three more if both qualify, four if one qualifies, or five if neither qualifies.

## What the trial shows

A direct report comes from an operator that controls and publishes the decision.
Count platforms, associations and regional providers separately. A configured source can return an unknown decision.

| Measure | Personal collection | Hosted simulation |
| --- | ---: | ---: |
| Areas with an operating source | 441 of 598 | 133 of 598 |
| Areas with a direct operator source | 20 | 19 |
| Benchmark resorts with a source | 30 of 30 | 13 of 30 |
| Current benchmark reports at 11:00 local on December 16 | 25 of 30 | 6 of 30 |
| Current benchmark reports at 17:00 local on December 16 | 26 of 30 | 9 of 30 |

At 19:35 Pacific, the personal snapshot had 281 current decisions, including closures.
Operators supplied nine, platforms three, associations 32 and regional providers 237.
OnTheSnow supplied 215 of 281 decisions. This snapshot measures dependence at one instant.

At 17:00 local, six of eight candidates had paired samples.
Bald Mountain and Jackson Creek Summit added two skiing confirmations. Neither belongs to the benchmark.
There were no losses or independent backups in that sample.
The Swiss cutoffs preceded the trial. The [saved Swiss responses](2026-12-16-ski-status-direct-operator-plan.md#replay-results) cannot fill those gaps.

## 1. Establish a reliable comparison

Keep one [paired runner](../../projects/ski-status/readme.md#private-operator-comparison) and the same eight candidates.
Prepare new readers offline during this trial. Keep both publishers unchanged.

December 16 was incomplete. Both journals also missed five Australian samples at 08:00 local on December 17.
**December 18 through 24 is the earliest possible seven-day comparison.**
The last cutoff is December 25 at 02:00 UTC. The runner is scheduled to stop 20 minutes later.

Run these audits from the repository root after the last cutoff.

```bash
npm run ski:trial -- --date 2026-12-24 --days 7 --compare-hosted .cache/ski-hosted-trial/.collector/hosted/days --output .cache/ski-status/.collector/local/operator-audit.json
npm run ski:trial -- --date 2026-12-24 --days 7 --directory .cache/ski-hosted-trial/.collector/hosted/days --output .cache/ski-hosted-trial/.collector/hosted/operator-audit.json
```

- Verify all 598 areas at 08:00, 11:00 and 17:00 in each area's time zone.
- Require `paired.complete` and seven dates in `paired.days`. Check each candidate at all 21 cutoffs.
- Use the last complete pair within 15 minutes before or at each cutoff. Keep unknown decisions separate from missing samples.
- If a sample is missing, retain the failed date. Continue the same trial until a rolling seven-day window is complete.
- Record the roster, configuration version and catalog revision with each comparison. Start a new comparison when the roster changes.

### Recover existing hosted coverage first

Five configured resorts lacked hosted reports at 11:00 on December 16.
Big White, Loveland and Mount Washington had current personal reports. Fernie and Lost Trail had inconclusive personal reports.

1. Replay a cold start and a restart through [TrialWindow](../../projects/ski-status/scripts/trial-window.ts).
2. Trace each eligible source from its request slot through selection, expiry and publication.
3. Distinguish a missed shared request from a failed fetch, a late bulletin or an inconclusive report.
4. If startup caused the loss, reuse only eligible, unexpired observations from the same publisher and area.
5. Verify that recovery preserves source times, conflicts and withdrawals. Reject personal-only observations.

Check Montana Snowbowl's stale report and Mt. Bachelor's Nordic-only evidence separately.
Measure when Fernie, Banff Sunshine and 49° North first confirm skiing. Change check times only after repeated observations.

## 2. Measure the effect of each reader

The original trial audit combined gains and backups in `daysAtTarget`.
Five backups could meet that target without adding a single current area.
The [revised audit](../../projects/ski-status/scripts/operator-comparison.ts) counts net new confirmations on verified dates.
Report these measures separately for the benchmark and the full catalog in each mode.

| Measure at 11:00 local | Calculation |
| --- | --- |
| New confirmations | Count areas that change from unknown to current. List skiing and closures separately. |
| Lost confirmations | List each current decision that becomes unknown. Explain withdrawals and other losses. |
| Net coverage | Subtract losses from new confirmations. Show the lowest daily result and each day's total. |
| Direct coverage | Count distinct areas with a selected current operator decision. Report the change from the control. |
| Independent coverage | Remove the entire Mountain News family from both selections. Count additional surviving decisions. List new losses. |
| Reliability and cost | Show first confirmation time, disagreements, failures, attempts and bytes per supplier. Separate reused responses from extra requests. |

Replay identical observations through [publication](../../projects/ski-status/scripts/conditions-publication.ts) with and without each candidate.
Use isolated stores and the same clock. Compare the control with the saved output before trusting the result.
Save the minimum private inputs for future replays if old journals lack evidence. Mark those older comparisons as estimates.
Repeat the replay without each major supplier. Remove OnTheSnow and Mountain News together.
Give no independence credit to an unknown supplier or a second delivery path from the same family.

## 3. Work through the 17 benchmark gaps

All 17 currently depend on OnTheSnow in personal collection. None has a default hosted operating source.
For each lead, record the publisher, delivery service, upstream family, area, service, local date and observation time.
Stop a lead when the required evidence is absent. Record the missing field before moving on.

| Order | Resorts | Next test and decision |
| --- | --- | --- |
| 1 | Castle Mountain and Kicking Horse | Review the existing pairs first. Reject weekly hours at Castle. Keep a contradictory Kicking Horse headline unknown. Assess its timed lifts separately. |
| 2 | [Mammoth Mountain](https://www.mammothmountain.com/on-the-mountain/mountain-report) | Check whether the dated Daily Message arrives before 11:00. The saved Report Pal XML had an empty report comment. Verify the message publisher and date independently. Separate a wind hold from a mountain closure. |
| 3 | [RED Mountain](https://www.redresort.com/report/) | Verify the local offset and meaning of `MountainReport.DateTime` for `Notes`. Require explicit downhill service today. Never apply this time to the separate lift response. |
| 4 | [Mt. Hood Meadows](https://cloudserv.skihood.com/) | Find a date tied to the lift update or a dated downhill bulletin. Reject avalanche notices and next-day plans. |
| 5 | [Sun Peaks](https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/lifts-trail-status), [Palisades Tahoe](https://www.palisadestahoe.com/mountain-information/mountain-report) and [Bear Valley](https://www.bearvalley.com/lift-and-trail-status) | Check operator bulletins for a current decision. Exclude grooming times, undated widgets and planned opening dates. Enable only the decisions supported by real examples. |
| Parallel investigation | [Vail](https://www.vail.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) and [Whistler Blackcomb](https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) | Check saved reports for a separate dated service update. The [terrain clock](2026-12-15-ski-status-live-coverage.md#eight-epic-priorities-share-one-terrain-format) can advance without a service change. Keep snow and named terrain separate. |
| After both Vail pilots pass | Park City, Heavenly, Northstar, Keystone, Breckenridge and Kirkwood | Verify each resort ID, time zone, operating decision and hosted response independently. Stop expansion if the common format lacks a service date. |
| Hold | Brundage | Keep the HTTP 403 suspension. Retain the regional fallback. Do not send automatic probes. |

## 4. Expand the catalog within the request limit

All eight current candidates could raise direct coverage from 20 to 28 areas. The first target is 30.
Rank new groups by additional current areas per request. Rank backups separately by coverage without Mountain News.

- Validate the Thyon and Veysonnaz lift and run pairs in the existing 4 Vallées response.
- Check [Andermatt, Sedrun and Disentis](https://live.andermatt-sedrun-disentis.ch/pisten/gemsstock) for separate sector times and service evidence.
  Gemsstock and Andermatt–Sedrun lack sources. Disentis could gain a backup.
- Check [Big Bear](https://www.bigbearmountainresort.com/mountain-information) for separate decisions at Bear Mountain, Snow Summit and Snow Valley.
  All three could gain backups. Never copy a group total to each resort.
- Use the [remaining shared reports](2026-12-16-ski-status-direct-operator-plan.md#4-expand-through-shared-operator-reports) when a lead lacks evidence.

Replace the resort-name exceptions in [OperatorTrial](../../projects/ski-status/scripts/operator-trial.ts) before adding another shared reader.
Give each endpoint a stable key, schedule, response type and list of members.
Define the service, sector, time zone, evidence fields and eligible modes for each member.
Fetch each file once. Parse each mountain independently. Preserve existing reservations after a restart or member change.

Eight extra requests transferred 2,125,769 bytes in the first partial trial. Sun Valley accounted for 85% of those bytes.
Four endpoints at four checks each use 16 of the 20 allowed attempts per rolling 24 hours.
Start one new endpoint at one or two checks per day after the fixed comparison. Reserve capacity for retries.
Rotate low-yield endpoints before adding more. Apply stricter [request limits](../../projects/ski-status/scripts/request-policy.ts) first.
Count failed and conditional requests. Honor `Retry-After` and suspensions. Keep the original observation time after HTTP 304.

## 5. Promote one reader at a time

1. Save real examples for each supported decision. Include contradictory, stale and future reports. Label synthetic fixtures.
2. Test adjacent sectors, partial failures, clock changes, midnight, restarts and provider removal.
3. Verify that an older fallback cannot restore a withdrawn opening. Preserve a valid fallback during a fetch failure.
4. Require a same-day observation within 60 minutes for live lift service. Require a complete inventory for totals.
5. Keep scheduled lifts and named observations separate. Never infer a full-day closure from zero running lifts.
6. Run the [local checks](../../projects/ski-status/readme.md#local-checks). Confirm that the public v1 format stays unchanged.
7. Review seven complete paired dates. Resolve every disagreement. Reject false openings, false closures and unexplained losses.
8. Enable the verified fields for one area in personal collection. Verify hosted eligibility separately.
9. Disable the affected reader on a false decision or a source identity change. Preserve the journal. Restore the previous selection rules.

Aim for five additional current direct decisions at 11:00 on each complete day across the catalog.
Report the change in surviving decisions without Mountain News. Count each area once.

**Keep hosted scheduling on hold.** Test the final hosted selection for seven new complete local dates.
Require [at least 15 of 30 current reports](../../projects/ski-status/readme.md#daily-coverage) at 11:00 every day.
Private comparisons cannot satisfy this check. Verify cloud scheduling and publication separately before activation.

## Implementation record

December 16, 2026. The [paired collector](../../projects/ski-status/readme.md#private-operator-comparison) retains the original eight candidates.
The two new readers require explicit selection. No private result entered a public report.

### Recovery and comparison

The hosted simulation started at 16:40 UTC. It missed several earlier morning reports.
The [publication failure](2026-12-16-ski-status-trial-review.md) also prevented the hosted checks at 17:40, 17:45 and 17:50 UTC.
The personal journal recorded current observations for Big White, Loveland and Mount Washington at 17:40.
The [recovery test](../../scripts/__tests__/skiCollectorRun.test.ts) reproduced the missing Big White report between request slots.
The simulation now recovers an eligible observation without a new request. It preserves the original clock and dispute.
The historical gaps remain in both journals.

The first personal skiing confirmations appeared at 12:00 UTC for Banff Sunshine and 13:15 UTC for Fernie.
Fernie's 14:15 UTC sample was inconclusive. Its next confirmation appeared after the 11:00 local cutoff.
At 15:00 UTC, 49° North supplied a temporary closure. One date cannot establish a better polling time.

The [audit](../../projects/ski-status/scripts/monitor-trial.ts) records the roster, reader revision and catalog revision.
The [replay](../../projects/ski-status/scripts/operator-replay.ts) uses isolated stores for each supplier outage and each candidate.
An offline restart preserved the checksums for 446 personal reports and 143 hosted reports. It made no external requests.
The Kicking Horse replay exposed a withdrawal that could hide a confirmed closure.
The corrected replay only withdraws an older or simultaneous skiing confirmation.

### Source checks

| Source | Observed evidence and limit |
| --- | --- |
| [Mammoth winter feed](https://www.mtnpowder.com/feed?resortId=60) | The message carried a 06:10 local time. The evening response listed 22 expected lifts and three closed lifts. No open chair confirmed skiing. The message time cannot prove when the message first appeared. |
| [Meadows report](https://www.skihood.com/mountain-report) | The [lift file](https://www.skihood.com/api/weather/poi?include=Nordic%20Center,Lifts,Parking%20Lots,Access%20Gates,TERRAIN_PARKS) showed six scheduled lifts and five closed lifts. Several records dated from April. The separate availability dates covered the previous season. |
| [RED Mountain](https://www.redresort.com/report/) | Both saved reports used an offset one hour behind the catalog's local clock. The December 15 note and its save time also differed by one hour. Keep this reader inactive. |
| 4 Vallées | The saved 09:28 panels confirmed the Matze and Cheminée pairs independently. Neither pair provides an area total. |
| Vail Resorts | All eight saved inventories parsed. None supplied a service time for an individual lift or trail. Keep the existing snow and terrain rules. |
| [Gemsstock](https://live.andermatt-sedrun-disentis.ch/anlagen/gemsstock) | The lift panel supplied first and last ride times. Neither the lift panel nor the run panel supplied an observation date. |
| [Big Bear](https://www.bigbearmountainresort.com/mountain-information) and [Palisades Tahoe](https://www.palisadestahoe.com/mountain-information/mountain-report) | Both pages embedded MtnFeed. Neither saved page supplied an independent dated operating decision for each mountain. |
| Ski Arlberg, Les 3 Vallées and Aspen | The saved Arlberg and Saint-Martin pages lacked a usable service time. The saved Aspen lift report had a null update time. |

The [inventory](../../projects/ski-status/scripts/source-inventory.ts) records the missing evidence for each of the 17 hosted benchmark gaps.
Run `npm run ski:sources` to inspect the list. The configured totals remain 20 direct operator areas and 13 hosted benchmark resorts.
Use the [paired audit](../../projects/ski-status/readme.md#private-operator-comparison) before changing the roster.

### Verification

The [expansion tests](../../scripts/__tests__/skiOperatorExpansion.test.ts) simulate seven local dates.
The simulation checks 21 windows, a configuration change, a missed request and supplier removal.
It also checks schedules, stale lifts, conflicting reports, duplicate identifiers and invalid offsets.
The December 16 audit retained the original benchmark counts. It rejected that date for a complete comparison.

The [project coverage run](../../projects/ski-status/readme.md#local-checks) passed 802 tests.
The previous measurements come from the [operator review](2026-12-16-ski-status-operator-review.md#verification).

| Measure | Previous | Expansion |
| --- | ---: | ---: |
| Statements | 80.91% | 81.34% |
| Branches | 79.33% | 79.70% |
| Functions | 83.65% | 84.14% |
| Lines | 82.60% | 83.03% |

All 4,430 Vitest tests and 41 Python tests passed with the local staging archive.
The TypeScript checks, changed-file lint and collector build passed.
The paired runner restarted at 04:16 UTC on December 17 with its existing directories, limits and stop time.
At 04:20 UTC, both journals recorded the same eight candidates, configuration revision, catalog revision and scheduled time.
Both journals saved the Castle Mountain and Kicking Horse replay inputs. Neither collector needed an upstream request for that window.
