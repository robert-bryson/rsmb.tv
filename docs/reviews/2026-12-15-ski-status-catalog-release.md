# Ski-status catalog release checks

December 15, 2026

**Hold the merge.** The candidate opens in **All resorts**. The [release checklist](../../projects/ski-status/TODO.md#release-checks) tracks the remaining checks.
Use the pull request head for the branch checks. A merge to `main` can start an automatic production release.

## What changed

The first visit previously opened in **Ski today**. Most areas had no current report.
The [toolbar](../../src/pages/SkiStatus.tsx) now shows the catalog count and current report count together.
The search, pass and applied map area set the scope for both counts.
A current closure contributes to the report count. Only open and limited areas contribute to the skiing count.

The first-visit test failed before the change. The new [browser tests](../../tests/e2e/ski-status.spec.ts) cover these cases.

| Check | Result |
| --- | --- |
| Block the report feed. | All 598 areas remained in the map source. The catalog showed a warning. |
| Select **Ski today** in California. | With no current reports, **Browse all 20 resorts** opened the matching results. Heavenly retained its official link. |
| Supply five Australian areas. | Three had current reports. Two reported skiing. The other rows distinguished a stale report from a missing report. |
| Share an applied map area. | The selected mode and area survived a change of screen width. Back, Forward and reload preserved the expected mode. |
| Apply pass and activity filters. | White Pass showed unverified Indy Base access. Selecting it as the Add-On home area excluded it. Eagle Point and Snowstar stayed out of downhill results. |

## Sources and permissions

The source check compared `areas.json` with `origin/main` at `a8e6083`. It found 295 changed area records.
All populated comparison fields on those records had a field citation or a general statistics link.
The check covered source references and dates. It did not independently confirm every statistic with its operator.
There were 187 visitor entrances and 225 inferred lift bases. A lift base does not establish public road access.

| Source | Decision |
| --- | --- |
| [Red Lodge snow report](https://www.redlodgemountain.com/mountain/snow-report/) | The December 15 date and 6 a.m. clock appeared in adjacent paragraphs. The date matched the heading. The parser had expected a single label. Tests reject conflicting dates, duplicate times and unrelated paragraphs. |
| [Red Lodge site terms](https://www.redlodgemountain.com/terms-conditions/) | The posted terms limit use of site data. The collector skips the report. The reader omits it from older snapshots. Keep the official link and independent forecast. |
| [Eagle Point](https://www.eaglepointresort.com/eagle-point-resort-announces-2026-27-winter-season-closure-following-cottonwood-fire/) and [Snowstar](https://www.skisnowstar.com/) | The operators confirm a winter closure and a tubing-only season, respectively. The CSV omits seasonal replacement values. |
| [White Pass](https://www.indyskipass.com/our-resorts/white-pass) | The partner listing alone does not establish access on a given product and date. Keep the official link when a rule is missing. |
| [Open Data Hub](https://tourism.api.opendatahub.com/) | All 36 catalog statistics sources marked for export returned `LicenseInfo.License = CC0` and `ClosedData = false`. These include 18 new or revised citations. |
| [Open-Meteo](https://open-meteo.com/en/terms) and [forecast attribution](https://open-meteo.com/en/licence) | Keep the forecast source and license with exported data. Check the API service terms if site use changes. |
| Other report sources | In the local snapshot, 22 of 34 report rows excluded CSV export. This flag alone does not establish storage or display rights. See the [release checklist](../../projects/ski-status/TODO.md#local-fixes). |

The [batch log](../../projects/ski-status/research/data-quality-log.md#batch-130--2026-12-15--red-lodge-report-access) records the link check.
The snapshot stays in local staging pending the NAS copy.

## Coverage

The collector started in an empty directory at 19:35 UTC. The second run omitted `--forecasts`.
Both runs accepted 20 of 20 enabled resort summaries. The collector also accepted 12 terrain inventories and seven station readings.
The initial parser investigation included Red Lodge. The release configuration excludes it from the denominator.

The catalog checksum was `577fe430ac5e0d81a4fc8820434e7ff2041c1ba005824d8ac4f386e4c4b8550c`.
The [verifier](../../projects/ski-status/scripts/verify-conditions.ts) matched it against local inputs and checked both snapshot hashes.
The repeat run reused both snapshots and made no forecast requests.

| Scope | Current operating reports | Base forecasts | Summit forecasts |
| --- | ---: | ---: | ---: |
| Catalog | 12/598 | 413/413 configured | 16/16 configured |
| Epic priority areas | 0/10 | 10/10 | 6/10 |
| Ikon priority areas | 2/10 | 10/10 | 6/10 |
| Indy priority areas | 3/10 | 10/10 | 2/10 |
| All priority areas | 5/30 | 30/30 | 14/30 |

The [priority method](2026-12-09-ski-status-live-data-improvement-plan.md#what-is-available) selects ten large US or Canadian downhill areas per family.
Use the same areas and local reporting windows for later comparisons.

## Verification

Lint and type checks passed. The dependency audit reported zero vulnerabilities.
The full suite passed 4,161 Vitest tests in 277 files, 18 temperature tests and 23 terrain tests.
The [ski coverage command](../../projects/ski-status/readme.md#local-checks) ran 533 tests in 34 files.

| Measure | [Previous review](2026-12-15-ski-status-engineering.md) | Candidate |
| --- | ---: | ---: |
| Statements | 74.77% | 74.86% |
| Branches | 73.59% | 73.70% |
| Functions | 77.66% | 77.73% |
| Lines | 76.34% | 76.42% |

Chromium passed 101 ski tests. WebKit passed 21 selected tests. Both read the real Heavenly terrain archive.
Site search passed 34 checks. WebKit skipped two forced-color checks. Chromium passed both.
All 22 local release validator tests passed. Hosted preview validation still requires a release job.
The isolated production build started with an empty asset directory. It used the public HTTPS mirror.
All 605 runtime paths, file sizes and SHA-256 checksums matched the staged inventory.

Chromium and WebKit ran the production bundle at 320 and 390 pixels with touch emulation.
The checks used local snapshots, a test basemap and an HTTP 403 road response.
They covered official conditions, DriveBC, closing details, map movement, area search, comparison, sort, pass selection and sharing across widths.
Chromium found no automated accessibility violations on the catalog, California and White Pass screens.
A physical phone check remains open.

### Linux WebKit follow-up

The [first pull request run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49630630683) found a 50-pixel offset at 320 pixels.
The wider fallback font moved the view buttons below the status buttons.
The toolbar now reserves a column for each group. The two status labels can wrap inside their buttons.
The browser test increases letter spacing at 320, 390 and 640 pixels.
It checks alignment, label width and a minimum 44-pixel target for each of the five controls.

The [first dry run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49630548143) verified commit `914344b`.
Its archive matched GitHub's SHA-256. The collector accepted all 20 resort summaries and all 429 forecasts.
Repeat the dry run on the new head before sign-off.

## Recovery baseline

At 19:37 UTC, [production](https://www.rsmb.tv/deployment.json) reported `e97a43b499a6ef5dffe6f6c5723608b09da911d7`, job 450.
[Preview](https://release-preview.d38ki8k4lanh8s.amplifyapp.com/deployment.json) reported `d143ef103fe405e26602ecf6a8a5f5553a2c84c4`, job 29.
The [public conditions manifest](https://data.rsmb.tv/ski-status/manifest.json) still used catalog `bec40598dc6d88dbd0298a2a8ee37ee30b1d57b635e5aba800c25de4f54dc0ac`.
The driving manifest returned HTTP 403. Repeat these checks immediately before release.
