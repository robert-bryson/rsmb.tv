# Ski-status live coverage and provider reliability

December 15, 2026 · [Candidate `f2f020c`](https://github.com/robert-bryson/rsmb.tv/commit/f2f020c9597f56f4e19d6bb486dd0b262b291de2) · [Draft PR 439](https://github.com/robert-bryson/rsmb.tv/pull/439)

See [regional coverage](#regional-coverage) for the latest local check and the command to repeat it.
The first sections describe the baseline before the collector changes.
See the [implementation check](#implementation-check) for the first candidate and the [collector review](#collector-review) for the corrections and test results.

**Only six of the 30 priority resorts could produce a current operating status at the baseline revision.**
Five did so on all five mornings. Lost Trail contributed on three. That gives **28 of 150 resort-days (18.7%)** at 11 a.m. local time.
The [target of 15 per day](../../projects/ski-status/TODO.md#coverage-after-launch) requires verified status for nine or ten additional resorts. Polling the same feeds more often cannot close that gap.

Keep **All resorts** as the default. Describe the service as a resort catalog with forecasts and selected daily reports.
The largest risk for a skier is reading **Ski today** as confirmation that a lift is running now.
The [status filter](../../src/features/ski-status/conditions.ts) selects open and limited reports for the local ski day. Confirmed closures count toward coverage only.

## What the skier can see

The [midday release check](2026-12-15-ski-status-catalog-release.md#coverage) and a new evening collection both started with empty storage.
The [public feed](https://data.rsmb.tv/ski-status/manifest.json) ran the older catalog. Its results include retained observations.
All times in this table are Pacific on December 15. The counts use the [candidate reader](../../src/features/ski-status/conditions-feed.ts).

| Source | Current status | Open or limited | Confirmed closed | Priority | Base forecasts | Summit forecasts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Candidate at 12:17 p.m. | 12/598 | 11 | 1 | 5/30 | 413 | 16 |
| [Public snapshot](https://data.rsmb.tv/ski-status/reports-337465d88e647a15eac317c5515d7b1589c43eb028b4858118fdf19e2d80f085.json) at 6:28 p.m. | 10/598 | 9 | 1 | 4/30 | 341 | 16 |
| Candidate at 7:10 p.m. | 8/598 | 7 | 1 | 3/30 | 413 | 16 |

The midday collector accepted 20 of 20 resort summaries. Eight lacked a usable current status. The other 12 covered **2.0% of the catalog**.
The evening collector accepted 19 of 20. Big Sky, Sugarloaf and Jackson Hole no longer had a positive open lift count. Brundage returned HTTP 403.
[Cypress](https://www.cypressmountain.com/mountain-report) supplied the confirmed temporary closure in both runs.
The [production deployment](https://www.rsmb.tv/deployment.json) still reported `e97a43b` at the check. The feed measurements do not imply that the candidate is deployed.

### Where the 598 areas go

| Mutually exclusive group at midday | Areas | Evidence |
| --- | ---: | --- |
| No automated observation source | 564 | 381 have a base forecast. The other 183 have neither a forecast nor an automated observation. |
| Station only | 6 | Snow depth. Big Sky is a seventh station and also has a resort summary. |
| Named terrain only | 8 | The Dolomiti inventories lack an area-wide report. |
| Summary with no valid report date | 4 | All four Open Data Hub summaries supplied the placeholder `0001-01-01T00:00:00`. |
| Summary with no operating evidence | 2 | Mammoth has a feed clock only. Castle Mountain dates the snow table. |
| Expired or inconclusive | 2 | Snoqualmie had a December 13 lift update. Lost Trail had 0/5 lifts and 21/69 trails. |
| Current operating status | 12 | One open, ten limited and one temporary closure. |

The [source list](../../projects/ski-status/scripts/conditions-report-sources.ts) covers 34 distinct areas with reports or measurements.
The [UI](../../src/features/ski-status/useSkiConditions.ts) merges seven [November records](../../projects/ski-status/data/conditions/operator-reports.json). Five add rows. None adds a current status.
The [admin panel](../../src/features/ski-status/SkiDataStatus.tsx) therefore shows 559 missing, 21 unverified, six stale and 12 current at midday.
[Official conditions links](../../projects/ski-status/data/areas.json) exist for 566 areas, including all 30 priorities.
Of those links, 456 have a check date. Eighteen areas have no link, forecast or automated observation.

### Where coverage is thin

The North American comparison uses US and Canadian areas with `skiing` set to downhill or both. The pass rows use [included membership](../../projects/ski-status/data/passes-2026-27.json) and can overlap.

| Midday scope | Areas | Summary sources | Current status | Base forecasts | Official links |
| --- | ---: | ---: | ---: | ---: | ---: |
| US and Canadian downhill | 352 | 16 | 12 | 230 | 337 |
| Epic | 44 | 0 | 0 | 30 | 44 |
| Ikon | 75 | 10 | 8 | 55 | 75 |
| Indy | 178 | 6 | 4 | 107 | 163 |
| Mountain Collective | 25 | 5 | 5 | 19 | 25 |

The [catalog](../../src/features/ski-status/catalog.ts) and [collector](../../projects/ski-status/scripts/conditions-report-sources.ts) give Colorado 0/27, California 0/19, Washington 0/13 and Oregon 0/7 current downhill reports. California includes the cross-border Heavenly record.
British Columbia had 3/27 and Alberta 1/7. No area outside the US or Canada had a current operating status.

## Five mornings and evenings

For each area, use the last public report published at or before the indicated **resort-local hour**.
Recalculate the [ski-day status](../../src/features/ski-status/conditions.ts) at that hour. The figures below count resort-days across December 11–15.
This compares like hours in different time zones. It is a replay of published data, separate from the two clean collections.

| Local time | Current among 20 configured summaries | Open or limited | Current among 30 priority areas |
| --- | ---: | ---: | ---: |
| 7 a.m. | 15/100 | 15 | 13/150 |
| 9 a.m. | 45/100 | 43 | 23/150 |
| 11 a.m. | 64/100 | 57 | 28/150 |
| 2 p.m. | 65/100 | 57 | 28/150 |
| 5 p.m. | 58/100 | 50 | 23/150 |

At 11 a.m., Epic had 0/50, Ikon 10/50 and Indy 18/50. The daily priority counts were 6, 6, 6, 5 and 5.
Lake Louise, Big Sky, Brundage, Big White and Mount Washington had a same-day report on all five days.
Lost Trail contributed on December 11–13. The last two days had zero lifts with trails still listed open. Keep those results unknown.

Of the other 24 priorities, 18 have no automated observation source, four have only station snow, and two have an adapter that always returns unknown for operations.
See the [Mammoth clock rule](../../projects/ski-status/scripts/report-pal-source.ts) and [Castle Mountain snow parser](../../projects/ski-status/scripts/operator-snow-source.ts).
Across the 100 configured observations at 11 a.m., 20 lacked a usable age, 12 were unknown and four were stale.
An hourly job can succeed throughout a gap. The replay found **18 of 132 publications with no current status** between 07:32 and 11:28 UTC, when North American reports had expired or had yet to arrive.

## What failed in the scheduled jobs

The [first run](https://github.com/robert-bryson/rsmb.tv/actions/runs/48591268716) and [last run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49701696275) bracket 132 matched jobs.
The median gap between publications was 59.5 minutes. The longest was 87.4 minutes.
The [published collector](https://github.com/robert-bryson/rsmb.tv/blob/a8e608336b6eb22d26f096ab0360c9c6e11462e2/projects/ski-status/scripts/sync-conditions.ts) counted terrain and summaries together and included Red Lodge.
The [candidate](../../projects/ski-status/scripts/conditions-publication.ts) counts those polls separately and excludes Red Lodge. Compare the source groups before comparing totals.

| Published source | Accepted / attempted | Finding |
| --- | ---: | --- |
| Report Pal | 1,188/1,188 | Nine feeds responded every time. Their lift and trail evidence varied. |
| Lake Louise | 132/132 | The dated status was current at 106 publications. |
| Open Data Hub | 1,584/1,584 | Twelve area responses per job. No verified current area status. |
| Operator pages | 724/924 | At least one rejection in 127 of 132 jobs. |
| SNOTEL | 880/924 | Six jobs lost all seven stations. Two lost one each. |
| Base and summit forecasts | 7,843/7,843 and 368/368 | All 23 forecast refreshes covered the 341 bases and 16 summits on the published catalog. |

The 200 operator-page rejections came from five resorts. Counts below refer to failed attempts. The [publisher](../../projects/ski-status/scripts/conditions-publication.ts) can still retain valid earlier data.

| Resort | Rejections / 132 | What to do |
| --- | ---: | --- |
| [Red Lodge](https://github.com/robert-bryson/rsmb.tv/actions/runs/49701696275) | 126 | The older parser reported a date mismatch. The candidate parser can read matching split timestamps. At 7:13 p.m. Pacific the [heading](https://www.redlodgemountain.com/mountain/snow-report/) had already advanced to December 16 while the snow post still said December 15. An isolated parser test correctly rejected this sample. Red Lodge ranks 11th on Indy. |
| [Jay Peak](https://github.com/robert-bryson/rsmb.tv/actions/runs/49603041211) | 51 | The parser could not establish a dated snow report. Of these, 35 came before 7 a.m. local. Separate a pending daily update from a missing measurement or changed markup. All five 11 a.m. checks were current. |
| [Castle Mountain](https://github.com/robert-bryson/rsmb.tv/actions/runs/49498807670) | 14 | The parser did not find a dated metric table. A successful snow fetch still cannot establish operation. The [evening narrative](https://www.skicastle.ca/snowreport/) already described the next day. |
| [Brundage](https://github.com/robert-bryson/rsmb.tv/actions/runs/49701696275) | 8 | HTTP 403. Seven fell between 8 a.m. and 4 p.m. local. Keep dated observations until expiry and track consecutive failures. |
| [Lost Trail](https://github.com/robert-bryson/rsmb.tv/actions/runs/49322921334) | 1 | The report failed schema validation on December 14. The log identifies no field. Add a field path to the validation error. |

## Where the UI can mislead

1. **Sunday River qualified for Ski today with zero lifts open in 57 of the 132 snapshots.** The [XML](https://reportpal-cdn.resorts-interactive.com/mtnxml/832) declared the resort open with 27 trails, seven scheduled lifts and 12 closed lifts in the evening sample. The [parser](../../projects/ski-status/scripts/report-pal-source.ts) returns limited for this combination. Show scheduled and operating counts separately. Preserve the daily report and avoid a claim of current lift service.
2. **Jackson Hole can keep an older lift count after a successful poll.** The [XML](https://reportpal-cdn.resorts-interactive.com/mtnxml/792) used 13:00 UTC for both the midday 10/13 and evening 0/13 responses. In 23 consecutive-snapshot comparisons, counts changed while the report time stayed fixed. The [merge](../../src/features/ski-status/conditions.ts) prefers the known status when the clocks tie. A local replay retained 10/13. The public feed retained an intermediate 8/13. Preserve the last confirmed daily status separately and flag contradictory counts whose order cannot be established.
3. **A green job says little about how many skiers have an answer.** The [poll check](../../projects/ski-status/scripts/check-report-polls.ts) requires one accepted resort summary. The [feed verifier](../../projects/ski-status/scripts/verify-conditions.ts) checks forecast freshness, snapshot integrity and, when requested, catalog identity. Neither requires current operating coverage. Track each resort's last successful poll, last verified ski day and reason for unknown status.

## Operator evidence

**Start with Banff Sunshine, Fernie and 49° North.** I checked operator pages on the evening of December 15. These samples establish what the sources expose. They cannot measure daytime reliability. The priority areas follow the [December 9 ranking](2026-12-09-ski-status-live-data-improvement-plan.md#what-is-available) using [included memberships](../../projects/ski-status/data/passes-2026-27.json) and [acreage](../../projects/ski-status/data/areas.json).

### Rockies pilot

The [separate collector](../../projects/ski-status/scripts/ski-big3-source.ts) produced two reports at 7:10 p.m. Pacific. Only one adds coverage.

| Resort | Spot check and decision |
| --- | --- |
| [Banff Sunshine](https://www.skibanff.com/the-mountain/mountain-report/current-conditions) | The [XML](https://xml.skibanff.com/) reported 10/12 lifts and 70/139 trails at 2:44 p.m. Mountain time. Both counts matched the [operator's terrain report](https://www.skibanff.com/the-mountain/mountain-report/lifts-trails-report). This adds one priority area if consistent. |
| [Lake Louise](https://www.skilouise.com/snow-conditions/) | The pilot, main collector and operator page agreed on 12 lifts and 39 runs in the evening. Count this resort once. |
| [Mt. Norquay](https://banffnorquay.com/conditions/) | The [directory](https://www.skibig3.com/api/) links to [an XML endpoint](https://xml.banffnorquay.com/) that redirected to the configured URL. Both checks ended at HTTP 500. The December 15 bulletin described four lifts and ten runs. Keep the page as a fallback. Norquay is outside the priority 30. |

With one feed unavailable every day, the three-resort pilot could reach only 14/21 against its [19/21 goal](../../projects/ski-status/TODO.md#rockies-report-pilot). Track Sunshine separately while resolving Norquay. One spot check does not complete the seven-day test.

### Eight Epic priorities share one terrain format

Each linked page assigned `FR.TerrainStatusFeed` twice. The first copy used numeric codes and a millisecond date. The second used an offset ISO `Date` and named states. Parse the JSON as data, validate `IsSuccessful` and `ResortId`, and use one copy. Count unique `Lifts[].Id` with `Status === "Open"` and `GroomingAreas[].Trails[].Id` with `IsOpen === true`. Keep scheduled lifts and holds separate. The table compares those item counts with the summary in the **same response**. Fractions show open records over the inventory in that source.

| Resort and feed ID | Named lifts | Named trails | Page comparison or caveat |
| --- | ---: | ---: | --- |
| [Whistler Blackcomb](https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 19 | 0/18 | 117/296 | No initial summary. The inventory splits gondolas into sections. |
| [Park City](https://www.parkcitymountain.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 14 | 21/43 | 91/349 | Page shows **21/44** lifts. Bonanza still said open at 20:07 local with a 16:00 close time. |
| [Vail](https://www.vail.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 15 | 0/34 | 97/277 | Both match. Fifteen lifts said scheduled. |
| [Heavenly](https://www.skiheavenly.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 7 | 0/27 | 65/113 | Both match. |
| [Northstar](https://www.northstarcalifornia.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 12 | 1/19 | 72/108 | Both match. Only Highlands Gondola said open. |
| [Keystone](https://www.keystoneresort.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 8 | 0/21 | 32/144 | Both match. The lift list includes Tubing Hill. |
| [Breckenridge](https://www.breckenridge.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 4 | 0/35 | 38/226 | Both match including 27 records with unknown `TrailType`. |
| [Kirkwood](https://www.kirkwood.com/the-mountain/mountain-conditions/terrain-and-lift-status) · 9 | 0/12 | 109/111 | Page shows **0/13** lifts and **83/84** trails. |

On a second read of Vail, Park City, Northstar and Kirkwood, all four payloads were identical after removing `Date`. [Northstar’s](https://www.northstarcalifornia.com/the-mountain/mountain-conditions/terrain-and-lift-status) `Date` advanced from 20:04:56 to 20:14:02 at UTC−07:00, or 19:04:56 to 19:14:02 in California. No item had an observation time. Treat `Date` as `feedUpdatedAt`, convert the instant using the [resort time zone](../../projects/ski-status/data/locations.json), and keep `status` unknown. The inventory alone cannot establish ski access, a day-long closure or the resort denominator. [Report schema and ski-day rules](../../src/features/ski-status/conditions.ts)

The same pattern extends beyond the eight. Of 44 included Epic downhill areas, 37 point to 35 distinct mountain-conditions pages.
Three catalog links led to weather pages. I followed their terrain links at [Okemo](https://www.okemo.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx), [Stevens Pass](https://www.stevenspass.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx) and [Stowe](https://www.stowe.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx).
All 35 pages then yielded distinct resort IDs. Only 21 included both lifts and trails. Twelve had neither, and two had just one type.
Check the mountain on each record. [Jack Frost and Big Boulder](https://www.jfbb.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx) share an ID, as do [Boston Mills and Brandywine](https://www.bmbw.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx).

**Snow is a separate opportunity.** All eight priority weather pages supplied `FR.snowReportData` with depth, 24-hour snow and `LastUpdatedText`.
Seven showed December 15. [Northstar](https://www.northstarcalifornia.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx) showed December 14.
[Vail](https://www.vail.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx) reported 29 inches of base depth and four inches in 24 hours at 5:33 a.m. MST.
Validate the reported unit and time zone, especially [Whistler's](https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx) PST label.
Keep snow and station timestamps independent from terrain status.

### The other two Epic areas publish separate daily and lift reports

Resorts of the Canadian Rockies publishes JSON with percent-encoded string values. Decode once and verify `resortName`, `saveDate` and its numeric offset. Both sites reported UTC−06:00, consistent with the catalog’s `America/Edmonton` and [Alberta Time](https://www.alberta.ca/albertas-new-time-system-abt). The public pages load counts and separate save times in a frame.

- **[Fernie](https://skifernie.com/conditions/snow-report/)** provides a promising daily report. At 11:49 on December 15 the [daily JSON](https://skifernie.com/wp-content/themes/kallyas-child/reportData/snowReport.json) had `resortOpenFlag=Open`, `liftsOperating=3`, `runsOpen=13` and an explicitly dated opening confirmation in `editor`. At 16:00 the [lift JSON](https://skifernie.com/wp-content/themes/kallyas-child/reportData/liftReport.json) had two `OpenCloseAuto` entries. The [display frame](https://skifernie.com/refresh/refresh.php) showed two lifts and 13 runs. Keep the 11:49 report together. Automatic lift states cannot confirm a lift is spinning.
- **[Kicking Horse](https://kickinghorseresort.com/conditions/snow-report/)** is the rejection test. The [daily JSON](https://kickinghorseresort.com/wp-content/themes/kallyas-child/reportData/snowReport.json) at 10:19 on December 15 carried an end-of-season flag alongside a forthcoming opening announcement. The [lift file](https://kickinghorseresort.com/wp-content/themes/kallyas-child/reportData/liftReport.json) said `resortOpenText=Open` but dated from April 23. The [frame](https://kickinghorseresort.com/refresh/refresh.php) also dated lifts, bowls and grooming to April. Keep the contradictory status unknown and retain the independently dated snow.

### Ikon and Indy cross-checks

| Operator | What the sample supports |
| --- | --- |
| [49° North](https://www.ski49n.com/mountain-info/expanded-conditions) | The December 15 07:33 Pacific report explicitly confirms a December 14–17 closure in **Special Notes**. This supports `temporarily-closed` on the report day. Both chair and trail counts were zero. Require an unambiguous dated statement and expire it at the local day boundary. |
| [RED Mountain](https://www.redresort.com/report/) | The [daily JSON](https://api.redresort.com/report/full) has `MountainReport.DateTime` at 11:57 UTC−08:00, or 12:57 in the [project’s B.C. time zone](../../shared/skiTimeZone.ts). `Notes` records Grey opening at 10:25 and a Paradise wind hold at 12:57. All nine `Lifts[].Status` values were blank, and `Runs` and `Acres` were zero. Ignore the hidden HTML closure banner. Verify the page’s separate `GetLifts` data and its timing before automating. |
| [Loveland](https://skiloveland.com/snow-report/) | The December 15 06:00 Mountain report lists 5/10 lifts, 13/94 trails and 179/1,800 acres. The [lift page](https://skiloveland.com/trail-lift-report/) warns that daily weather and mechanical interruptions are omitted. Treat as reported terrain availability only. |
| [Sun Peaks](https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/lifts-trail-status) and [Mt. Hood Meadows](https://cloudserv.skihood.com/) | Sun Peaks showed 0/13 lifts and 60/144 trails with no lift update time. The [snow clock](https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/weather-snow-report) differed between direct HTML (20:03) and web extraction (18:53). The [08:00 PDF](https://www.sunpeaksresort.com/grooming-report/today.pdf) dates grooming only. Meadows named four open lifts at 09:15 without a matching date on the update. |
| [Palisades Tahoe](https://www.palisadestahoe.com/mountain-information/mountain-report) and [Steamboat](https://www.steamboat.com/the-mountain/mountain-report) | Palisades delegates to the [MtnFeed widget](https://v4.mtnfeed.com/static/js/main.js) with `resortPath=palisades-tahoe`. Steamboat’s direct HTTP 200 returned a 212-byte challenge while web extraction showed the site navigation. Neither response established a dated operating report. |
| [Mt. Bachelor](https://www.mtbachelor.com/the-mountain/lift-trail-report/) | The [lift table](https://api.mtbachelor.com/api/v1/dor/agent-friendly/lifts) showed 16 closed lifts. All three open entries in the [trail table](https://api.mtbachelor.com/api/v1/dor/agent-friendly/trails) were Nordic or uphill routes. The [dated bulletin](https://api.mtbachelor.com/api/v1/dor/agent-friendly/snow-reports) described Nordic skiing. Exclude these rows from downhill totals. |
| [Mammoth](https://reportpal-cdn.resorts-interactive.com/mtnxml/525) and [Deer Valley](https://reportpal-cdn.resorts-interactive.com/mtnxml/1935) | Both XML feeds lacked inventory update times. Mammoth listed 22 lifts and 169 trail records open at midday. Its feed clock alone cannot confirm the operating day. |
| [Montana Snowbowl](https://www.montanasnowbowl.com/trails-report/index.php) and [Bear Valley](https://www.bearvalley.com/lift-and-trail-status) | Snowbowl's report was dated December 14. The Bear Valley HTML did not establish a dated count. Keep both unknown until a current source is verified. |

## Forecasts and observations

The [forecast configuration](../../projects/ski-status/scripts/conditions-forecast-points.ts) provides 413 bases for 598 areas (69.1%). The 16 summits are additional points at covered resorts.
All 185 areas without a forecast lack a recorded base point. The collector also excludes indoor and dry-slope areas outside the pilot.
The candidate adds 72 bases over the [public forecast snapshot](https://data.rsmb.tv/ski-status/forecasts-f077df333ebf5c5405bb90e191e701474848bdc2f559b6addae0681e0f1ea3cb.json). Seven of those additions are US or Canadian downhill areas. All 30 priorities already have base forecasts.
Loon and Snoqualmie are the two configured report areas without a base forecast.

| Midday measurement | Full catalog | Priority 30 |
| --- | ---: | ---: |
| Resort snow depth with a same-day observation | 10 | 7 |
| Resort snowfall with a same-day observation | 8 | 6 |
| Station readings | 7 | 5 |
| Areas with named terrain | 23 | 3 |
| Areas with at least one dated, current named status | 20 | 2 |
| Summit forecasts | 16 | 14 |

The [snow evidence rules](../../src/features/ski-status/conditionEvidence.ts) distinguish measurement dates from report dates.
Four of 14 stored depth readings and five of 13 snowfall readings had older dates or lacked a date.
The [Alta Badia summary](https://tourism.api.opendatahub.com/v1/Weather/SnowReport?lang=de&skiareaid=SKI04EBE61F5AA0473F871AF0297887D6C2&pagesize=5) gave a November 26 lower-station reading. Its separate named terrain can be current.

## Work in order

1. **Separate daily availability from lift service.** Keep the daily status, report time, last verified counts and today's scheduled lifts distinct. Test the Sunday River, Jackson Hole and Mt. Bachelor cases above. Require zero false claims of running lifts in these fixtures.
2. **Measure verified gains.** For seven local ski days, compare Banff Sunshine, Fernie and 49° North against their operator pages in the morning, at midday and after closing. Record agreements, contradictions and missing dates per area. Test a closure, partial opening, hold, failed refresh and midnight rollover. A closure improves coverage without adding an area to **Ski today**.
3. **Test Epic at scale.** Check the eight priority terrain inventories during operating hours. Test shared IDs, transport-only lifts, overnight schedules and count differences. Add dated snow independently. Require a dated operational statement or independently timed ski lift and downhill trail evidence before promoting a status.
4. **Track the target by resort.** Even if all three pilot additions work, the observed five to six reports would rise to eight or nine. Six or seven further additions would still be necessary. Prioritize direct operator reports for the remaining Epic areas and dated inventory clocks for Mammoth and Deer Valley.
5. **Monitor usefulness.** Keep the existing technical checks. Add a daily 11 a.m. local comparison for each priority area. Show current, stale, undated, inconclusive, failed and unconfigured separately. Track late or withdrawn reports during the ski day. Compare like weekdays and weekends before setting alert thresholds.

## Implementation check

The December 15 evening check used a clean local directory. The collector requested forecasts, then repeated the collection with its cache.
The second manifest was published locally at 03:52 UTC on December 16. Both runs accepted 22 of 23 resort summaries.
Brundage returned HTTP 403. The local verifier checked the catalog revision and snapshot checksums.

| Measure | Result |
| --- | --- |
| Current operations | 10 of 598 areas. Eight reported skiing and two reported closures. Six of the 30 priority areas had current status. |
| New summaries | Banff Sunshine and Fernie reported limited skiing. The dated closure notice at 49° North matched zero open lifts and trails. |
| Lift evidence | Sunday River had scheduled lifts only. Jackson Hole had no confirmed lift service. Both were outside **Ski today**. |
| Vail Resorts | All eight priority snow and terrain pages parsed. The collector kept 1,803 named records after exclusions. No page established an operating time. Northstar's snow was a day old. |
| Forecasts | All 413 original locations, 181 mapped area estimates and 16 summits were current. The repeat run made no forecast requests. |
| Daily comparison | The [monitor](../../projects/ski-status/readme.md#daily-coverage) reproduced 6, 6, 6, 5 and 5 current reports at 11 a.m. local time on December 11–15. All 450 checks across the three windows had a timely publication. |

The replay uses the original public snapshots. Their provider totals cannot identify individual poll failures.
The new per-area diagnostics apply to subsequent collections. Compare seven complete local days after rollout.
The evening candidate check cannot establish an improvement at 11 a.m.

The [first branch dry run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49715278260) verified 594 forecasts and 16 summits.
It accepted the same 22 of 23 summaries. Both Vail requests failed at all eight resorts on that runner.
Vail Mountain returned HTTP 403. The first diagnostics could not classify the other seven responses.
The [second dry run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49716237188) tested `212352e`.
It accepted all eight Vail snow reports and all eight terrain inventories. Northstar's snow was a day old.
The inventory pages gave no lift observation times. All eight operating statuses stayed unknown.
That run predates the corrections below. Repeat it on the final branch revision.

## Collector review

The review compared `feature/ski-status` at `212352e` with `origin/main` at `a8e6083`.
The working tree was clean at the start. The two lists cover different review questions. Some findings overlap.

### Standards

1. The app could show a current lift count from a partial inventory. The [reader](../../src/features/ski-status/conditions.ts) now checks the named count, number open, individual states and observation times.
2. The [49° North parser](../../projects/ski-status/scripts/operator-snow-source.ts) could treat a closure for one activity as a full closure. It now checks the scope, dates, weekdays and both counts.
3. A station-only report could keep an old timestamp after a newer reading. The [merge](../../src/features/ski-status/conditions.ts) now advances the station report only when it accepts the new reading.
4. A terrain change could give old Vail snow a new retrieval time. The [collector](../../projects/ski-status/scripts/vail-source.ts) now keeps the weather source and both snow times together.
5. A gap in one reporting window hid changes in the other two. The [monitor](../../projects/ski-status/scripts/daily-coverage.ts) now compares each adjacent pair with valid publications.
6. Retention could hide contradictory counts. The [publisher](../../projects/ski-status/scripts/conditions-publication.ts) now compares incoming counts with the prior report before retention.
7. The app owned rules that the collector and verifier also needed. All three now use the [shared report and forecast rules](../../shared/skiConditionsScope.ts).
8. Separate result and failure fields allowed inconsistent combinations. The [poll result type](../../projects/ski-status/scripts/conditions-diagnostics.ts) now requires a failure category for a rejected request.

### Spec

1. **Daily skiing and lift service.** A correction with the same report time could leave an old opening in **Ski today**. A complete timed inventory with only scheduled and unknown lifts now withdraws the earlier confirmation. A partial list cannot confirm current service.
2. **Dated closures.** Night skiing, tubing, conditional notices and contradictory dates cannot confirm a full closure at 49° North. A missing snow table no longer discards valid operating counts.
3. **Daily history.** Repeated failures after an early successful poll lost the last confirmed counts. The monitor now checks matched publications before the first window and reports the last accepted poll and verified ski day separately.
4. **Snow freshness.** Unchanged weather and failed weather requests now preserve the prior snow retrieval time when terrain changes.
5. **Downhill terrain.** The filter removed two tubing records at Heavenly and 20 records from Kirkwood's cross-country center. It kept downhill runs named **Tube** and **Ricky's Tube**.
6. **Failure diagnostics.** Schema errors now identify the field when possible. A bad response or cached snapshot no longer puts raw provider text in the warning.

The [monitor command](../../projects/ski-status/scripts/monitor-coverage.ts) also handles a corrupt optional diagnostic file.
It warns and uses the remaining files. A bad snapshot checksum still stops the check.
A missing publication window causes a failure after the command saves the report.

### Test coverage

Both runs used Node 24.23.0, npm 12.2.3 and the [same 37 test files](../../projects/ski-status/readme.md#local-checks).
Both omitted the optional archive test. The full repository run below includes it.

| Measure | `212352e` | After corrections |
| --- | ---: | ---: |
| Passing ski-status tests | 560 | 576 |
| Statements | 75.57% | 76.44% |
| Branches | 74.32% | 75.16% |
| Functions | 78.13% | 78.87% |
| Lines | 77.29% | 78.02% |

With the locally staged assets, all 4,205 Vitest tests and 41 Python tests passed.
All 202 ski-status browser tests passed in Chromium and WebKit.
Lint, type checks and the production build passed. The build included 605 runtime files.
Vite warned about the CSS source map setting and chunks larger than 1,400 kB.
Browser tests leave physical phone verification open.

### Collection and replay

The local check at 04:31 UTC on December 16 used an empty directory, then reused the cache.
Both collections accepted 22 of 23 resort summaries. Brundage returned HTTP 403.
Ten of 598 areas had a current status. The Vail pages supplied 1,781 named records after the exclusions above.
All eight terrain inventories and snow reports kept their retrieval times on the second poll.

The verifier found 413 current base or pilot forecasts, 181 area estimates and 16 summits.
The repeat run made no forecast requests. The `origin/main` schemas accepted both manifests and the report and forecast snapshots.
The catalog checksum was `ba2c8676e41ed9dab00e659bfdcb008b3c5fd3b787550a641a6e6cc0d5db4f46`.

The December 11–15 replay matched all 450 previous checks for resort, window, publication time, status and state.
The public December 15 check returned 5 of 30 current statuses at 11 a.m. local time. The target is 15.
These publications used the old collector. Measure seven complete local days after rollout before you assess the new coverage.

## Regional coverage

Run [`npm run ski:status`](../../projects/ski-status/readme.md#pull-current-operating-reports) to refresh the local map.
The personal collector checks 425 distinct areas for operating reports. Five more supply only named terrain.
A check can return an old report, a failure or no operating decision.

The [OnTheSnow mapping](../../projects/ski-status/data/conditions/regional-reports.json) covers 362 areas on 38 regional pages.
A national table can stop at 100 rows per status. Use the smaller [regional tables](https://www.onthesnow.com/rocky-mountains/skireport).
The [Japan mapping](../../projects/ski-status/data/conditions/japan-reports.json) adds 43 areas from [SNOLIO](https://snolio.ski/en/conditions/).
Use a separate ID for each mountain. An Aspen Snowmass aggregate cannot confirm a specific mountain.
[Mt. Bachelor](https://api.mtbachelor.com/api/v1/dor/agent-friendly/snow-reports) had a Nordic-only bulletin during the check.
The regional totals could not establish downhill skiing there.

| December 15, Pacific time | Current | Skiing | Closed | Priority |
| --- | ---: | ---: | ---: | ---: |
| Earlier collector at 8:31 p.m. | 10 | 8 | 2 | 6/30 |
| First regional check at 8:54 p.m. | 255 | 102 | 153 | 24/30 |
| Same 8:54 p.m. snapshot evaluated at 9:13 p.m. | 140 | 86 | 54 | 24/30 |
| Earlier 8:31 p.m. snapshot evaluated at 9:13 p.m. | 8 | 6 | 2 | 6/30 |
| Personal collector with both regional sources at 9:13 p.m. | 164 | 96 | 68 | 24/30 |

The two replays use the saved snapshots and the same cutoff as the last collection.
East Coast reports expired at 9 p.m. Pacific. The difference between two collection times includes new reports and expirations.
The 9:13 p.m. check found 223 stale, 22 undated and 16 inconclusive operating reports.
Another 173 catalog areas lacked an operating source. None of the 164 current reports had a complete lift inventory from the last hour.
These counts describe one evening. Use seven complete local days to assess the 11 a.m. target.

The personal run accepted 21 of 24 direct polls. Brundage returned HTTP 403.
[Jay Peak](https://digital.jaypeakresort.com/conditions/snow-report/snow-report/) still showed the previous local day.
[Red Lodge](https://www.redlodgemountain.com/mountain/snow-report/) showed December 16 in the header and December 15 on its snow post.
Brundage and Red Lodge had independent regional reports for the local day.
The release configuration excludes both Red Lodge sources. It returned 163 current reports in a local check at 9:15 p.m.
The verifier accepted 413 base or pilot forecasts, 181 area estimates and 16 summit forecasts.
The `origin/main` reader accepted the manifest and both snapshots.

Chromium and WebKit each showed 96 skiing areas and 68 closures across the comparison table pages.
Both opened the regional report link for Red Lodge in local mode. Twelve focused browser checks passed.
The full suite passed 4,259 Vitest tests and 41 Python tests. The production build contained all 605 runtime files.
With the same coverage filters as the previous review, 630 tests passed across 40 files.
Statement coverage rose from 76.44% to 77.00%. Branch coverage rose from 75.16% to 75.53%.

## Evidence and limits

I followed the [public manifest](https://data.rsmb.tv/ski-status/manifest.json) through its predecessor chain from December 16 at 02:28 UTC back to December 10 at 16:19 UTC.
I verified the linked file hashes and schemas for 132 reports and their manifests. Each publication time matched one checksum-verified GitHub diagnostic archive.
The source tags came from the refresh logs. The publisher used `d143ef1` for two jobs and `a8e6083` for 130. All 132 used catalog `bec40598`. The candidate used `577fe430`.

The [priorities](2026-12-09-ski-status-live-data-improvement-plan.md#what-is-available) are the ten largest US and Canadian downhill areas by published acreage for each included Epic, Ikon and Indy membership. The lists contain 30 distinct resorts.
The five-day replay sampled each local hour from 6 a.m. through 7 p.m. The latest available manifest at each check was four to 33 minutes old, rounded to minutes.
I excluded Red Lodge when replaying the candidate reader. It had a current status in 18 historical publications and is outside the priority group.
I also replayed the [publication merge](../../projects/ski-status/scripts/conditions-publication.ts) with midday state and evening responses. This reproduced the two extra retained results for Brundage and Jackson Hole. It does not reconstruct each intervening request.

These early-season samples measure report availability. They cannot establish full-season reliability or verify each status against its operator.
The local evidence is in `.cache/ski-status-live-coverage/2026-12-15/`. The key files are `totals.json`, `areas.json`, `observations.json`, `by-hour.json`, `rejections.json` and `validated-merge.json`.
The [collection procedure](../../projects/ski-status/readme.md#conditions-publication) and [release evidence](2026-12-15-ski-status-catalog-release.md#verification) describe the clean run.
