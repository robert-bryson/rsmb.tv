# Ski-status direct operator integration plan

December 16, 2026. Baseline for `feature/ski-status` at `58e20e4`.
The [implementation record](#implementation-record) lists the private readers, their first results and the remaining evidence gaps.
The [operator review](2026-12-16-ski-status-operator-review.md) records the subsequent corrections and verification results.

Increase the number of ski areas that can confirm daily service without Mountain News.
Start with the existing reports and the 30 benchmark resorts.
Keep regional reports available during operator outages. Preserve an explicit withdrawal of an earlier decision.

## Starting point

The verified personal snapshot at 11:40 Pacific contained 310 current reports for 598 areas.
It confirmed skiing at 168 areas and temporary closures at 142.

| Selected source | Current areas | What the count measures |
| --- | ---: | --- |
| OnTheSnow | 261 | Mountain News supplied 84.2% of all current reports. |
| Associations | 32 | Four associations supplied the reports. Ski NH shares an upstream provider with SnoCountry. |
| Operator sites | 10 | The collector read the operator site or its feed. Verify upstream ownership in step 1. |
| Report Pal | 7 | A shared service delivered reports for individual resorts. |
| Open Data Hub | 0 | No current daily decision came from this service. |

The [source inventory](../../projects/ski-status/scripts/source-inventory.ts) labels 32 areas as `direct`.
These include 20 areas with operator websites, eight Report Pal areas and four Open Data Hub areas.
Only Big Sky, Brighton and Sugarloaf had verified lift counts from the past hour. All three used Report Pal.

The [paired trial](../../projects/ski-status/readme.md#scheduled-collection-and-private-trial) uses each resort's local clock.
At 11:00 local time, personal collection confirmed 25 of 30 benchmark resorts. Six used operator sites.
The hosted simulation confirmed six of 30. It started partway through the day.
These observations cannot establish a daily success rate.

**The hosted configuration can cover at most 13 of 30 benchmark resorts.**
The existing release check requires at least 15 current reports each day.
Two additions would require every eligible report to succeed.

## Proposed targets

| Measure | First expansion target |
| --- | --- |
| Benchmark resorts with an eligible hosted source | Increase from 13 to 18. This permits three missing reports at 11:00. |
| Areas with a verified operator source | Audit the 20 candidates. Reach 30 distinct areas across the catalog. Count each area once. |
| Current operator coverage | Add at least five current operator reports per day at 11:00 across the catalog. Compare identical samples for seven complete days. |
| Provider loss | Increase the number of areas that retain a current status without Mountain News. Report the daily change and each lost status. |

These are planning targets. Keep the [existing release check](../../projects/ski-status/readme.md#daily-coverage) unchanged.

## 1. Identify the operator and the supplier

Extend the [source registry](../../projects/ski-status/scripts/conditions-report-sources.ts) and the inventory first.

1. Record the area, publisher, delivery service, upstream provider family and eligible collection modes for each source.
2. Record which fields the source can confirm. Include the service, sector, local time zone and timestamp for each field.
3. Count a report as direct only if the operator controls the decision and publishes the report itself.
4. Classify embedded third-party feeds by supplier. Mark uncertain origins as unknown. Exclude them from independent backup counts.
5. Store private observations by source and area. Keep old journals readable. Preserve the public v1 format.

Test two suppliers for one resort and two resorts on one endpoint.
Verify that neither observation replaces the other after a restart.
Check that [provider loss calculations](../../projects/ski-status/scripts/provider-dependency.ts) group OnTheSnow with Mountain News.
Show the selected source and its age in the area details. Identify a regional fallback when it supplies the status.

## 2. Recover existing reports and test two additions

Inspect the 15 reports in the inventory's `direct` group that lacked a current decision at 11:40.
Eight were inconclusive, four lacked dates and three had expired.
All four undated reports came from Open Data Hub. Check these separately from the operator sites.
Compare saved observations with the scheduled check and the operator's publication time.
Fix parsing errors first. Move a check only when the history supports a different time.

Review the 11:00 misses at Fernie, Mt. Bachelor, Castle Mountain, Lost Trail and Montana Snowbowl.
Separate late publication from missing collection and genuine uncertainty.
Use Banff Sunshine and 49° North as regression cases for skiing and closure.

| First candidate | Implementation | Rejection test |
| --- | --- | --- |
| [Castle Mountain](https://www.skicastle.ca/snowreport/) | Reuse the [snow response](../../projects/ski-status/scripts/operator-snow-source.ts). Find a dated operating statement or dated lift and downhill trail evidence. | Reject tomorrow's narrative and counts dated only by the snow table. Keep valid snow. |
| [Kicking Horse](https://kickinghorseresort.com/conditions/snow-report/) | Compare its daily and lift files with [Fernie's reader](../../projects/ski-status/scripts/fernie-source.ts). Share parsing only for matching fields. Check the resort ID. | Replay the [April lifts and conflicting December bulletin](2026-12-15-ski-status-live-coverage.md#the-other-two-epic-areas-publish-separate-daily-and-lift-reports). Expect unknown. |

Save a positive case, a closure and a rejected case for each reader. Label synthetic test cases.
Keep a candidate out of publication until real reports support its decisions.

## 3. Check the other 15 benchmark gaps

Start the Vail investigation during the first two pilots. It affects eight resorts through one common format.

| Priority | Resorts | Evidence to obtain |
| --- | --- | --- |
| 1 | Vail and Whistler Blackcomb, then Park City, Heavenly, Northstar, Keystone, Breckenridge and Kirkwood | Find a dated operating bulletin or an independently timed service record. Test both pilot resorts before expansion. The [terrain feed clock](2026-12-15-ski-status-live-coverage.md#eight-epic-priorities-share-one-terrain-format) advanced with unchanged data. Keep snow and named terrain separate. |
| 2 | [Mt. Hood Meadows](https://cloudserv.skihood.com/) and [RED Mountain](https://www.redresort.com/report/) | Match the Meadows lift update to a local date. Verify the separate RED lift response, time offset and area. |
| 3 | [Sun Peaks](https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/lifts-trail-status) and [Bear Valley](https://www.bearvalley.com/lift-and-trail-status) | Find a dated decision. Exclude grooming times, empty page templates and undated lift counts. |
| 4 | Mammoth and Palisades Tahoe | Check [Report Pal and MtnFeed](2026-12-15-ski-status-live-coverage.md#ikon-and-indy-cross-checks) for dated inventories. Count a verified platform report separately from direct coverage. |
| Hold | Brundage | Keep the HTTP 403 suspension. Retain eligible regional coverage. Review access before any further operator request. |

If a source lacks evidence, record the missing field and move to the next candidate.
Stop the Vail expansion if neither pilot establishes a reliable service date.

## 4. Expand through shared operator reports

Rank candidates by additional current areas per request and by coverage during a provider outage.
Track an area with no previous report separately from an area that gains a backup.

The [inventory](../../projects/ski-status/scripts/source-inventory.ts) identifies 16 areas without a source in these groups.
Seven more areas could gain an independent operator report.

| Operator group | Areas without a source | Areas with a possible backup |
| --- | --- | --- |
| 4 Vallées | Nendaz, Thyon and Veysonnaz | Bruson uses OnTheSnow. Check the existing Verbier and La Tzoumaz response first. |
| Ski Arlberg | Lech, St. Anton, St. Christoph, Stuben and Zürs | None in this group. |
| Sun Valley and Snowriver | Bald Mountain, Dollar Mountain, Black River Basin and Jackson Creek Summit | None in these groups. |
| Les 3 Vallées | Brides-les-Bains, Les Menuires, Orelle and Val Thorens | Courchevel and Méribel use OnTheSnow. |
| Aspen Snowmass | None in this group. | Aspen Highlands, Aspen Mountain, Buttermilk and Snowmass use Colorado Ski Country. |

Verify each sector ID, time and service independently. A shared host alone cannot establish a shared report.
Test an open sector next to a closed sector. Never copy a group total to each mountain.

## 5. Validate and release each batch

Use the existing collector. Run candidate readers privately alongside the current selection.
Compare results with and without the candidates from the same saved observations.
Keep personal and hosted eligibility separate.

- **Daily service.** Require a local-day decision or documented evidence of ski access. Zero lifts, scheduled service and wind holds cannot establish a full-day closure.
- **Lift service.** Require a same-day observation within the past hour. Keep scheduled lifts separate. Use counts and totals from the same source and scope.
- **Conflicts.** Test withdrawals, newer closures, expired reports and restart recovery against the [publication rules](../../projects/ski-status/scripts/conditions-publication.ts). Never restore a withdrawn opening from an older regional report. Investigate every disagreement before promotion.
- **Time.** Test local midnight, clock changes, future dates and unchanged responses. Preserve the source time after a cache hit or HTTP 304.
- **Traffic.** Reuse responses across areas and collection modes. Start with at most four checks per new endpoint per day. Cap the first batch at 20 extra attempts per day, including retries. Apply stricter [request limits](../../projects/ski-status/scripts/request-policy.ts) first.
- **Failures.** Honor `Retry-After`. Suspend blocked sources. Record failures per area. Keep valid observations until expiry. Verify recovery with saved responses.

For seven complete days, compare the 08:00, 11:00 and 17:00 local samples for all 598 areas.
Use the last sample within 15 minutes before or at each cutoff.
Record missing samples separately from unknown decisions.
Report current skiing, closures, fresh lift counts, disagreements, requests, bytes and failures by supplier.
Repeat the comparison with each major supplier removed. Exclude all feeds from the same provider family together.
Count a gain only when the area has a current decision after removal. Report replacements separately from new confirmations.

Promote one reader at a time after review. Require no known false openings or closures and no unexplained coverage losses.
Disable the affected reader if these checks fail. Retain the journal and restore the previous selection rules.

**Keep hosted scheduling on hold.** Verify the final hosted configuration for seven complete local days.
Require at least 15 of 30 current reports at 11:00 **on every day**.
Exclude incomplete dates and private candidate results. Test cloud scheduling and publication separately before activation.

## Implementation record

December 16, 2026. The [paired trial](../../projects/ski-status/readme.md#private-operator-comparison) now accepts eight private candidates.
The personal and hosted publishers still use the existing source list.
The [inventory](../../projects/ski-status/scripts/source-inventory.ts) distinguishes operator feeds, platforms, associations and regional feeds.
The 20 active operator areas include 19 eligible for hosted use. The 12 platform areas have a separate count.

### Replay results

The following observations came from individual December 16 responses. Each row uses the time of its own source.
These results do not establish a daily increase.

| Source | Result | Reason |
| --- | --- | --- |
| [Castle Mountain](https://www.skicastle.ca/snowreport/) | Unknown | The dated text gave hours and a weekly schedule. The lift and trail counters lacked an observation time. |
| [Kicking Horse](https://kickinghorseresort.com/conditions/snow-report/) | Unknown | The open flag conflicted with zero lifts, zero runs and a December 19 announcement. Five lift records had a separate update time. |
| [4 Vallées](https://verbier4vallees.ch/fr/informations-utiles/horaires-ouvertures-live) | Limited skiing at Thyon and Veysonnaz | The 09:28 lift and trail panels showed both [Matze at Thyon](https://www.thyon.ch/hiver/) and [Cheminée at Veysonnaz](https://www.veysonnaz.ch/fr/P77283/teleski-de-la-cheminee) open. Each pair covers part of one sector. |
| [Sun Valley](https://www.sunvalley.com/the-mountain/mountain-report/) | Limited skiing on Bald Mountain | The 11:04 bulletin confirmed skiing on Baldy. It gave hours for Dollar Mountain. Hours alone cannot confirm skiing. |
| [Snowriver](https://www.snowriver.com/mountain-info/mountain-report) | Limited skiing at Jackson Creek Summit | The daily statement named Jackson Creek Summit. The Black River Basin announcement concerned a future date. |

### Existing reports

At the 11:00 local cutoff, Verbier, La Tzoumaz, Brévent and Grands Montets had current reports.
Their later European evening reports could no longer confirm service.
Les Houches had no current confirmation at 11:00.
A later Fernie bulletin confirmed skiing after its local cutoff.
[Mt. Bachelor](https://api.mtbachelor.com/api/v1/dor/agent-friendly/snow-reports) described Nordic skiing.
Lost Trail reported zero operating lifts. Montana Snowbowl still showed December 14.
Great Glen lacked open Nordic distance. Garnet Hill and Snoqualmie had expired reports.
Four Open Data Hub areas lacked a dated daily decision.
Keep the current check times until repeated observations identify a better time.

### Remaining evidence gaps

| Source | Decision |
| --- | --- |
| [Vail](https://www.vail.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) and [Whistler Blackcomb](https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx) | Neither saved inventory dated actual lift service. Keep all eight Vail resorts on the current snow and terrain rules. |
| Meadows, RED Mountain, Sun Peaks and Bear Valley | The Meadows date concerned avalanche work. RED's lift query lacked an observation time. The other two pages lacked dated service evidence. |
| Mammoth and Palisades Tahoe | Mammoth supplied a feed time. The Palisades widget uses a separate platform. Neither provided verified operator evidence. |
| Brundage | The HTTP 403 suspension remains in force. The migration left its inactive record untouched. |
| Nendaz and Bruson | The [operator distinguishes Siviez from Nendaz](https://www.nendaz.ch/fr/A2106/ouverture-progressive-du-domaine-skiable). Bruson had a run panel without a matching lift panel. |
| Ski Arlberg, Les 3 Vallées and Aspen Snowmass | The saved pages had group totals, embedded maps or opening schedules. They lacked dated service evidence for individual mountains. |

### Validation

A private replay migrated 109 active primary records locally and 66 in the hosted simulation.
Both passes produced identical report checksums for all 446 personal and 66 hosted rows.
The preserved trial has a gap between 12:10 and 13:55 Pacific on December 16.
The paired runner resumed with all eight candidates at 13:55 Pacific. It retains the December 25 stop time at 02:20 UTC.
No candidate contributes to the hosted release check.

At 14:00 Pacific, four new requests returned five candidate reports without a request failure.
The two Kicking Horse files used 5,512 bytes. The Sun Valley and Snowriver pages used 903,049 and 154,159 bytes.
Bald Mountain and Jackson Creek Summit confirmed skiing. The three other decisions stayed unknown.
The hosted simulation made no extra requests. Castle Mountain, Thyon and Veysonnaz will use their next scheduled page reads.

The initial test run used the local staging archive. All 4,401 Vitest tests and 41 Python tests passed.
The TypeScript checks, lint checks for changed files and collector build also passed.
