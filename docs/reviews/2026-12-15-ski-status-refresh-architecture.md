# Ski-status refresh architecture

December 15, 2026 · Pacific time · Candidate `6572bd9` · [Live coverage review](2026-12-15-ski-status-live-coverage.md#regional-coverage)

This analysis describes the original proposal. See the [collector review](2026-12-15-ski-status-collector-review.md) for recovery tests and the current hosted coverage limit.

**Keep the shared collector and static delivery. Change the polling policy first.**
A five-minute timer is useful for deciding which work is due. Running the proposed timetable across all providers would more than triple the current request volume.
Start with a small group of timed feeds and match the other checks to the source's publication pattern.

The revised plan models **1,199 upstream requests a day** compared with 2,432 for the hourly workflow and 8,318 for the first proposal.
The core AWS estimate is **about $3 per month** before allowances, public traffic and feed fees.
The main tradeoff is slower detection of midday changes on daily reports. One regional provider supplied 134 of 163 current statuses in the evening sample.
Test the schedule privately and measure missed changes before extending it to the hosted site.

For personal use, [`npm run ski:status`](../../projects/ski-status/readme.md#pull-current-operating-reports) and a local scheduler can share a persistent cache.
For unattended collection, use [EventBridge Scheduler and one Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-eventbridge-scheduler.html) with private state.
Keep the current S3 and CloudFront delivery for fields suitable for the hosted site.
No cloud resources or schedules were changed for this review.

## Daily request budget

I ran the [release configuration](../../projects/ski-status/scripts/conditions-report-sources.ts) with a simulated HTTP transport that recorded URLs and returned a terminal response.
It attempted 97 distinct non-forecast requests. A full forecast refresh added 26 HTTP requests.
These are scheduled first attempts. Local runs, retries, manual checks and missing forecast points add traffic.

The model uses a 12-hour active window and 12 quiet hours per endpoint for 30 days of in-season operation.
The first proposal groups all terrain inventories with five-minute lift checks and operator pages with ten-minute bulletins.
The revised column gives a budget to test where automated access is appropriate. It assumes the same sources remain available for comparison.
A blocked source gets zero routine requests. A shared region gets one schedule even when its resorts span several time zones.

| Source | Hourly workflow | First proposal | Revised | Revised checks |
| --- | ---: | ---: | ---: | --- |
| OnTheSnow, 38 pages | 912 | 2,052 | 114 | Three regional passes near local reporting windows |
| SNOLIO, one bulk file | 24 | 54 | 9 | One after each scheduled collection window |
| Vail, 8 terrain and 8 weather pages | 384 | 1,488 | 48 | Three per page, shared across all readers |
| Report Pal, 9 XML feeds | 216 | 1,404 | 414 | Three every 10 minutes, six every 30 minutes. All every two hours when quiet |
| Open Data Hub, 12 terrain inventories | 288 | 1,872 | 360 | Every 30 minutes when active, two hours when quiet |
| Open Data Hub, 4 summaries | 96 | 336 | 56 | Hourly when active, six hours when quiet |
| Lake Louise, Sunshine and Fernie | 72 | 252 | 42 | Fourteen per feed, concentrated around publication |
| Other operator pages, 7 | 168 | 588 | 28 | Up to four per page, adjusted to bulletin times |
| SNOTEL, 7 stations | 168 | 168 | 24 | One hourly batch |
| Open-Meteo, 26 batches | 104 | 104 | 104 | Four complete forecast runs |
| **Total HTTP requests per day** | **2,432** | **8,318** | **1,199** | **51% below hourly and 86% below the first proposal** |

For example, a five-minute active interval and an hourly quiet interval give 156 requests per endpoint per day.
The revised Report Pal budget is 3 × 78 + 6 × 30.
These are ceilings for a normal day before retries. Reduce checks further on confirmed off-season days and keep a low-frequency check for reopening.
Use local operating hours, including night skiing, when they are known.
Even if the first proposal treated Vail terrain as a 30-minute snow check, it would still generate 7,310 requests per day.
The current [workflow](../../.github/workflows/sync-ski-status.yml) also refreshes missing and expired forecasts.
Changing only its timer to five minutes would cause 27,936 non-forecast requests each day.

## Performance and delivery

- **Network and waiting time dominate the regional check.** The saved OnTheSnow pages totaled 13.17 MB decoded. A local gzip simulation gave 2.32 MB.
  The 16 saved Vail pages totaled another 7.32 MB decoded. The 38 regional pages and one Japan JSON file took a median of 42 ms to parse and validate in ten warm runs using in-memory responses.
  This excludes DNS, network time, other sources, storage and Lambda startup. The first local pass took 70 ms.
- **Conditional requests have limits.** All 38 sampled OnTheSnow responses and eight sampled Vail responses included `no-store` and supplied neither `ETag` nor `Last-Modified`.
  Respect [HTTP cache directives](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.5). Avoid storing raw pages for routine reuse.
  Where validators exist, [handle 304](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.5) before the [body reader](../../shared/readResponseBytes.ts) rejects it.
  A successful recheck can advance the check time. Preserve the observation time.
- **Protect the publication deadline.** The [HTTP module](../../projects/ski-status/scripts/conditions-http.ts) permits four concurrent requests per hostname and starts a 30-second timeout after a slot opens.
  Nineteen slow requests to one regional host can occupy five waves, or about 150 seconds. The [publisher](../../projects/ski-status/scripts/conditions-publication.ts) waits for forecasts, stations, regions and direct feeds together.
  Give due work a time budget. Defer unfinished groups and publish independent successful updates. Keep forecast work outside the operating deadline.
- **Keep delivery small.** The personal snapshot measured 1,483,638 bytes, or 110,736 bytes with local gzip.
  A trial projection of area ID, status, counts, clocks and source measured 15,322 bytes with gzip, about 86% smaller.
  Include timed service evidence and expiry in a production projection and measure it again. Load terrain and detailed snow on demand.
  Keep [immutable snapshots and conditional manifest writes](../../projects/ski-status/scripts/conditions-store.ts).
  Check the manifest on return to the foreground. Poll every one to two minutes only while visible and in active use.
  The [current browser](../../src/features/ski-status/useSkiConditions.ts) waits five minutes and updates the clock on visibility changes.
- **Budget for time after a change.** Suppose a feed changes just after a ten-minute check. With an on-time next check, 30 seconds to collect and publish, a [60-second manifest cache](../../projects/ski-status/scripts/conditions-store.ts) and a one-minute browser poll, the change could take about 12½ minutes to reach a reader.
  Source reporting lag, retries and outages add time. Keep the last successful check and the source observation time visible.

## Data quality

At 9:15 p.m. the release configuration returned 163 current statuses in a local run.
OnTheSnow supplied 134 and SNOLIO supplied 22. **Two regional sources accounted for 156 of 163 current statuses.**
Seven selected reports came from other sources. Removing a source could also change which fallback wins.
The [personal run](2026-12-15-ski-status-live-coverage.md#regional-coverage) included Red Lodge and found 164 current statuses.
No current report in that evening sample proved complete lift service within the previous hour.
In the personal run, 173 of the 598 catalog areas had no operating source. Faster polling cannot add these areas.
These figures describe availability at a specific time. They do not measure accuracy.
For wider coverage, prioritize a second independent source for areas that rely on a single regional table, plus operator feeds that cover multiple unmapped areas.

I rechecked the SHA-256 hashes and compared 132 [historical publications](2026-12-15-ski-status-live-coverage.md#evidence-and-limits) from December 11–15.
For each adjacent pair, I compared the sorted named lift IDs and states. I also applied the [current lift-service rule](../../src/features/ski-status/conditions.ts) at each publication time.

| Report Pal feed | Lift inventory changes in 131 comparisons | Complete observations within one hour in 132 publications |
| --- | ---: | ---: |
| Big Sky | 44 | 43 |
| Mammoth | 33 | 0 |
| Sugarloaf | 14 | 20 |
| Sunday River | 13 | 24 |
| Cypress | 0 | 9 |

Pilot faster checks at Big Sky, Sugarloaf and Sunday River if the feed supports them.
Mammoth needs an observation clock. Faster polling cannot supply it. The historical collector and early-season sample cannot reveal every change between hourly polls.
Across nine Report Pal feeds, 71 of 133 changes to status or lift and trail totals occurred without a changed report clock, including missing clocks.
Keep a content fingerprint and retrieval time alongside the source time. Record corrections without making old observations appear recent.

Keep daily skiing, timed lift service, schedules, holds and confirmed closures separate.
Expire daily reports at resort-local midnight or the earlier provider deadline. Retain an expired report as history with its age.
Respect a same-day operator withdrawal. Agreement between a syndicated report and its origin can reflect one observation.
Audit local dates, changed totals, contradictory evidence, missing records and provider identity before display.
Track the delay from first seeing a provider change to displaying it separately from the age of the provider's observation.
A ten-minute polling interval alone cannot guarantee a ten-minute end-to-end result.

## Provider guidance

**Hosted and personal use.** The [release collector](../../projects/ski-status/scripts/conditions-report-sources.ts) includes OnTheSnow and Vail. Their `exportable: false` flag limits [CSV export](../../src/features/ski-status/skiCsv.ts), while [public snapshots](../../projects/ski-status/scripts/conditions-publication.ts) can still carry the values. Unless a separate agreement covers collection and display, omit those sources from hosted refreshes and retained results. Keep independent observations, forecasts and official links. Apply the [Red Lodge precedent](../../shared/skiConditionsScope.ts) per source so one restricted input cannot suppress another provider’s valid report. [Red Lodge’s terms](https://www.redlodgemountain.com/terms-conditions/) explicitly cover downloaded data and permit ordinary links.

**OnTheSnow.** Section 4 of both the [US terms](https://www.onthesnow.com/news/onthesnow-terms-conditions/) and [UK terms](https://www.onthesnow.co.uk/news/onthesnow-terms-conditions/) limits the service to personal use and prohibits reproduction for other purposes. Both [US](https://www.onthesnow.com/robots.txt) and [UK](https://www.onthesnow.co.uk/robots.txt) crawler files allow all paths. The [Mountain News Partner API](https://partner.docs.onthesnow.com/) offers an alternative for licensed use. Its [FAQ](https://partner.docs.onthesnow.com/faqs) reports mostly daily updates and default account limits of 10 requests per second and 5,000 per day. At one request for each of the [362 local resort mappings](../../projects/ski-status/data/conditions/regional-reports.json), 14 full passes would take 5,068 calls before retries. Ask about bulk delivery, price and retention rights before budgeting for a switch.

**Vail Resorts.** The [website terms](https://www.vail.com/policies?tc_1=3) apply to sites that link to them. They license one personal, noncommercial copy and prohibit posting covered content elsewhere. The [collector](../../projects/ski-status/scripts/vail-source.ts) extracts embedded snow and terrain data from two pages per resort. None of the eight crawler files excluded those paths on December 15 ([Vail](https://www.vail.com/robots.txt), [Whistler](https://www.whistlerblackcomb.com/robots.txt), [Park City](https://www.parkcitymountain.com/robots.txt), [Heavenly](https://www.skiheavenly.com/robots.txt), [Northstar](https://www.northstarcalifornia.com/robots.txt), [Keystone](https://www.keystoneresort.com/robots.txt), [Breckenridge](https://www.breckenridge.com/robots.txt), [Kirkwood](https://www.kirkwood.com/robots.txt)). Seek an approved feed for public use. If a [403 recurs](2026-12-15-ski-status-live-coverage.md#implementation-check), pause that source for review.

**SNOLIO.** Its [JSON guidance for assistants](https://snolio.ski/llms.txt) identifies the same all-resort file the [Japan collector](../../projects/ski-status/scripts/japan-reports.ts) shares. Enabled scrapers have nine daily slots from 06:30 to 21:45 JST. Rewrites after updates occur at most once every five minutes and responses can be cached for 60 seconds. Try one shared read after each slot, allowing for collection lag. Retain each resort’s [check time and confidence](https://snolio.ski/en/about/data/). Test `after_hours` before declaring closure and compare `counted_*` with same-day factual counts before displaying totals. The [main host](https://snolio.ski/robots.txt) restricts crawling under `/data/` with an SVG exception. The [live host](https://live.snolio.ski/robots.txt) returned only comments. Public redistribution terms and a client quota remain unverified.

**Report Pal.** [Resorts Interactive](https://resorts-interactive.com/reportpal) describes MTN.XML distribution to third-party apps and lists webhooks. Confirm which of the [nine feeds](../../projects/ski-status/scripts/report-pal-source.ts) permit public display, caching and push delivery. The product page gives no polling interval. The [CDN crawler file](https://reportpal-cdn.resorts-interactive.com/robots.txt) returned 401, which establishes only that the file was unavailable.

Record access rules separately from permission to display, archive and export each source. [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html#section-1) distinguishes crawler instructions from authorization. Check each origin and normally [cache its crawler rules for at most 24 hours](https://www.rfc-editor.org/rfc/rfc9309.html#section-2.4).

**Open-Meteo.** The [forecast code](../../projects/ski-status/scripts/conditions-sources.ts) groups 594 base or area points and 16 summit points into 26 requests.
The [maintainer's explanation](https://github.com/open-meteo/open-meteo/issues/1295) and [rate schedule](https://open-meteo.com/en/pricing) imply about 610 billable call units per full refresh for the current six variables and six days.
Four runs use about 2,440 units per day. The [free endpoint](https://open-meteo.com/en/terms) has limits of 600 per minute, 5,000 per hour and 10,000 per day.
A single burst can exceed the minute limit. The successful runs do not prove spare headroom.
Use a shared rolling budget of 250 location units per minute initially. Charge retries and manual refreshes against it. Spread work across at least three minute windows and run it separately from operations.

**Open Data Hub.** Keep the application's `Referer`. The [quota rules](https://docs.opendatahub.com/use-data/authentication-and-access/quotas-and-tools/) list 20 requests per second for unregistered traffic with a referrer, grouped by referrer, IP and path.
Set a lower local rate and stagger inventory requests. Concurrency alone cannot enforce a per-second limit.

**SNOTEL.** The [NRCS station guide](https://www.nrcs.usda.gov/state-offices/montana/montana-snow-survey/frequently-asked-snow-survey-questions-montana) describes hourly updates.
The [AWDB REST specification](https://wcc.sc.egov.usda.gov/awdbRestApi/v3/api-docs) accepts comma-separated station triplets for `/services/v1/data`.
Change the [single-station reader](../../projects/ski-status/scripts/snotel-source.ts) to match rows by triplet and validate each station independently.
Retain missing stations with their original observation times and test duplicates, omissions and reordered results.

**Shared etiquette.** Schedule each distinct URL once and share its parsed observations where allowed.
Use one recognizable user agent with a working contact URL. Start with one in-flight HTML request per operator group and at least five seconds between starts.
Apply that budget across related domains, workers, local runs and retries. Stagger requests with jitter.
Persist [Retry-After](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3) across runs. Back off on 429 and transient errors. Stop automatic retries on access denial.
The current [HTTP retry](../../projects/ski-status/scripts/conditions-http.ts) handles short waits within one request. It does not enforce the next run's cooldown.
Map loads and refreshes should never poll a resort. A reader can still follow the operator link.

## Monthly cost model

The following estimates use a 30-day month, US East (N. Virginia) example rates in USD, one timer every five minutes and 8,640 invocations.
They are planning scenarios before applicable free allowances, taxes or credits. No AWS account bill was inspected.

| Item | Model | Monthly estimate |
| --- | --- | ---: |
| [EventBridge Scheduler](https://aws.amazon.com/eventbridge/pricing/) | $1 per million invocations before its monthly allowance | $0.009 |
| [Lambda](https://aws.amazon.com/lambda/pricing/) | x86, 1 GB, 10 seconds per tick at $0.0000166667 per GB-second plus $0.20 per million requests | $1.44 |
| [S3 Standard](https://aws.amazon.com/s3/pricing/) | Four PUTs and four GETs per tick plus 5 GB average retained, at $0.005 and $0.0004 per 1,000 requests and $0.023 per GB-month | $0.30 |
| [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/) | 0.1 GB log ingestion, three standard custom metrics and three standard one-metric alarms | $1.25 |
| **Core total** | Excludes viewer traffic and paid data feeds | **$3.00** |

The [Scheduler allowance](https://aws.amazon.com/eventbridge/scheduler/) covers 14 million invocations per month. Lambda's published free allowance includes 400,000 GB-seconds. Shared account usage affects the actual charge.
At 60 seconds per invocation with the same memory, the modeled core total rises to about $10.20.
Avoid unnecessary [VPC attachment](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html). At the [AWS NAT example rate](https://aws.amazon.com/vpc/pricing/) of $0.045 per hour, one gateway adds $32.40 over 30 days before data processing.
One standard custom metric for each of 425 resorts at $0.30 each can add $127.50 per month. Keep high-detail diagnostics in private compressed files and publish a few aggregate metrics.

At 10,000 visible browser-hours per month, a one-minute poll creates roughly 600,000 manifest checks.
With the measured 4,096-byte gzip manifest and no 304 responses, that is about 2.29 GiB of response bodies.
The [North America example rates](https://docs.aws.amazon.com/solutions/latest/guidance-for-deploying-a-prebid-server-on-aws/cost1.html) give about $0.79 before [CloudFront allowances](https://aws.amazon.com/cloudfront/faqs/).
This excludes changed snapshots, maps and other site traffic. Provider contracts require separate pricing.

The [publisher](../../projects/ski-status/scripts/conditions-publication.ts) currently writes a manifest history and a diagnostic record even when report content stays unchanged.
A representative 415 KB record every five minutes adds about 3.34 GiB of uncompressed diagnostics per month.
Adding a distinct 1.48 MB report and an archived manifest on every tick would take this to about 15.35 GiB per month before forecasts.
Keep a compact daily index, compress private logs, and expire unreferenced history after the selected retention period. Keep snapshots referenced by active manifests and rollback points.

## Implementation order and acceptance checks

1. **Separate eligibility and state.** The current [CloudFront origin policy](../../infra/temperature-data.tf) can read the entire data bucket. Use a separate private store or explicitly exclude private objects from the distribution.
   Keep provider observations, last attempt, last success, next permitted request, validators, failure counters and deadlines there.
   Allow only selected public fields in hosted snapshots. Check previous snapshots and nested terrain or snow during fallback.
2. **Fix incremental updates before changing the timer.** The [row updater](../../projects/ski-status/scripts/conditions-publication.ts) filters previous rows to the configured set.
   Supply the full set and select due work separately. Passing only due areas as the configured set would discard the rest.
   Test a single changed source, a source outage, simultaneous writes and a replayed timer tick.
3. **Keep one publisher.** Use the [AWS SDK for JavaScript](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-package.html) behind the existing store interface in Lambda. The current adapter launches the AWS CLI.
   Use a short execution deadline, bounded retries and a per-window claim. [Asynchronous delivery can repeat](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html).
   Keep the existing [S3 ETag precondition](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html). Separate a successful heartbeat from a changed snapshot.
4. **Update monitoring first.** The [daily replay](../../projects/ski-status/scripts/daily-coverage.ts) stops at 192 publications. Five-minute writes fill that window in 16 hours.
   The [coverage workflow](../../.github/workflows/ski-coverage.yml) reads only 40 recent diagnostic artifacts, about 3 hours 20 minutes at that frequency.
   Save daily indices by resort-local day or UTC interval. Check scheduler gaps separately from unchanged source data.
5. **Run a seven-day trial.** Use the same 30 priority resorts at 8 a.m., 11 a.m. and 5 p.m. local time.
   For feeds moving to faster checks, select hourly samples from the new observations to simulate the old schedule.
   For feeds moving to slower checks, replay the slower schedule against existing hourly observations before cutting traffic. Where history is absent, sample one set of checks and compare both schedules on that set.
   Record missed midday closures and holds. Move checks closer to the times that matter or seek a faster direct feed if the reduced schedule misses changes.
   Measure confirmed and conflicting days, complete timed lift inventories, changes per 100 requests, bytes, request failures, and median and 95th-percentile delay.
   Check selected results against the operator. Expand faster polling only where it improves timely, correct decisions without increasing denials or quota violations.

## Evidence and limits

The input files are local, ignored review artifacts. The December 11–15 [replay procedure](2026-12-15-ski-status-live-coverage.md#evidence-and-limits) covers the older hosted collector.
The regional checks used the saved headers and bodies in `.cache/ski-status-live-coverage/operations-2026-12-15/` and the Vail samples under `operator-evidence/` and `2026-12-15/northern-sample/` in the same parent directory.
The 9:15 p.m. release simulation was local. The 12-hour season model and Lambda duration are assumptions. No production throughput test or new conditions crawl was performed.

## Implementation and trial observations

The tables above describe the original candidate. The [implementation guide](../../projects/ski-status/readme.md#scheduled-collection-and-private-trial) covers the revised collector and hosted exclusions.
Loveland now has a direct reader. Its December 15 bulletin reported 5 of 10 lifts and 13 of 94 trails. This establishes daily availability only.

For the schedule replay, I verified each report file against its SHA-256 name.
I walked 132 hourly publications in chronological order and grouped direct resort rows by their [scheduled local slot](../../projects/ski-status/scripts/collection-schedule.ts).
I kept the first available observation in each slot and compared it with every hourly observation at the same cutoff.
The older archive had 3,799 comparisons at 29 areas. It lacked the new regional readers.
An hourly archive cannot reveal changes between its own observations.

| Historical comparison | Initial windows | Adjusted windows |
| --- | ---: | ---: |
| Different daily status | 30 | 2 |
| Known status lost | 22 | 0 |
| Recent, complete lift count lost | 11 | 0 |
| Missed recorded closures | 0 of 131 | 0 of 131 |
| Missed observations with holds | 0 of 17 | 0 of 17 |

The adjusted windows use the same number of requests. Both remaining differences were at Big White late in the evening.
The simulated status still indicated skiing that day after the hourly report became inconclusive.
These results use the same dates that informed the tuning. Check a separate week before relying on them.

The first three private checks on December 16 UTC used 250, 250 and 110 forecast location units.
One HTTP 403 suspended the Brundage page. No check received a 429.
The initial evening check also rejected the Jay Peak and Red Lodge bulletin times.
At 22:55 Pacific the local feed had 127 current statuses. At 23:00 it had 61.
Re-evaluating the same prior snapshot showed all 66 expirations occurred at each affected resort's local midnight.
All 430 stored rows remained available. The coverage trial needs seven complete sets of daytime windows.

On the 430-row snapshot from 21:13 Pacific, the implemented overview compressed to 35,711 bytes with local gzip, compared with 110,736 bytes for the original full report.
The overview preserves the lift inventory. Daily status and timed lift service matched the full snapshot for every row.
No AWS resources were applied during the trial startup.
