# Ski-status engineering review

December 15, 2026

**Keep production on hold.** The changes correct report timestamps, resort matching and map controls.
The [release checklist](../../projects/ski-status/TODO.md#release-checks) tracks the remaining checks for this revision.

The working tree was clean at the start of this review.
I compared `01c5539` and `45eab71` on `feature/ski-status` with `origin/main` at `a8e6083`.
The findings below describe the starting code. The results include the local corrections.
They supersede the asset and catalog findings in the [previous review](2026-12-15-ski-status-candidate.md).

## Standards

| Finding | Cause and correction |
| --- | --- |
| Inconsistent base location | Each sector could replace the previous base. The [importer](../../projects/ski-status/scripts/build-resort-terrain.py) now groups stations and lifts by resort. It counts shared features once. |
| Incorrect source times | A comparison of the entire report refreshed unrelated observations. The [collector](../../projects/ski-status/scripts/conditions-publication.ts) now compares summary and terrain evidence separately. |
| Incorrect home area status | A missing resort rule hid the Indy Add-On home exclusion. The [pass rules](../../src/features/ski-status/passRules.ts) now apply that exclusion within the pass season. |
| Incorrect difficulty labels | Fourteen records described trail length as terrain area. The catalog and details now identify length. The percentages did not change. |
| CSV permissions | Seasonal text inherited the export permissions of the original field. The [exporter](../../src/features/ski-status/skiCsv.ts) omits the replacement values and their credits. |
| Inconsistent research records | Seventeen work labels and three outcomes did not follow the checkpoint format. Corrected the labels and kept the scope of the three findings in the details. |
| Long instructions and descriptions | Split 12 long descriptions in the batch history. Updated the guide and removed the completed mirror task from the checklist. |
| Duplicate provider selection | Separate tests of object fields selected the provider and the request. Each [report source](../../projects/ski-status/scripts/conditions-report-sources.ts) now pairs the provider with its request. |
| Repeated catalog filtering | The page searched the full catalog twice for a pass product. Both paths now use the same initial matches. |
| Inconsistent seasonal access | The pass record excluded Eagle Point, but the downhill filter still included it. The catalog now records the operator's 2026/27 closure. |
| Inconsistent road links | Only areas with live providers kept links after a panel failure. The fallback now uses the selected route when its catalog is available. |

The [batch log](../../projects/ski-status/research/data-quality-log.md#batch-129--2026-12-15--seasonal-access-lift-bases-and-difficulty-labels) lists the 16 affected resorts.
The [source records](../../projects/ski-status/research/data-quality-log.jsonl) include the check dates and the snapshot path.
The [Crans-Montana factsheet](https://www.crans-montana.ch/fr/?idcmt=Factsheet_002b23a95835cf8087750641ac31d27d) identifies 12%, 75% and 9% of the trail distance.
The display leaves the remaining 4% unassigned.
[Ski Oregon](https://www.skioregon.org/ski-areas/cat-ski-mt-bailey/) describes the Mount Bailey percentages by runs. That record kept its original basis.

## Spec

| Reproduction | Result after correction |
| --- | --- |
| Change a single lift while the operator summary stays the same. Then reverse the change. | Only the changed source gets a new retrieval time. Identical polls reuse the snapshot. |
| Fail the report check on an empty California phone map. | The count announces the failure in both **Map** and **Results**. |
| Open **Getting there** for Snowriver at 320 pixels. | The control was about 46 pixels under the heading. Scrolling now uses the measured heading height. |
| Block the driving module at White Pass. | The official road link stays available. Whistler also keeps its agency link. |
| Select White Pass as the Indy Add-On home area. | The product excludes the home area. Unverified access remains distinct for other partners. |
| Select conventional downhill for 2026/27. | Eagle Point and Snowstar stay out of results. Both remain searchable without the skiing filter. |
| Open a driving card and **Layers**. Focus the map region. Press Escape twice. | The first press closes the card. The second closes **Layers**. Focus returns to the layer control. |
| Open the second comparison page. Filter to Canada. | The table starts at areas 1–50 of 80. A pass change also resets the page. |
| Search the site for ski status and a failed check. | The preview omits transient errors and incomplete sentences. The search still matches the words. Authored reports retain their text. |

The first full Chromium run exposed a separate double-click failure at Whaleback.
The single-click timer moved the canvas between the second press and release.
A 190 ms input delay reproduced the failure twice with one worker.
The map now cancels the timer on the second press. The repeated gesture and keyboard tests passed twice in each browser.
One parallel run also exceeded the map loading timeout. The final run used three Chromium workers and kept the original timeout.

## Verification

| Check | Result |
| --- | --- |
| Static checks | ESLint and TypeScript passed. |
| Full suite | 4,150 Vitest tests in 277 files, 18 temperature tests and 23 terrain tests passed. |
| Ski browsers | Chromium passed all 97 tests. WebKit passed all 18 selected tests. Both read the full Heavenly terrain archive. |
| Site search | 34 production browser tests passed. WebKit skipped two forced-color tests. Chromium passed both. |
| Production build | An isolated copy used the public HTTPS mirror with an empty local asset directory. All 605 paths, byte counts and SHA-256 checksums matched. |

The [ski coverage command](../../projects/ski-status/readme.md#local-checks) used the same filters and 34 files for each run.
It ran 512 tests before the changes and 522 after them.
Vitest does not count the browser interactions that exercise the map renderer.

| Measure | Before | After |
| --- | ---: | ---: |
| Statements | 73.87% | 74.77% |
| Branches | 72.80% | 73.59% |
| Functions | 76.38% | 77.66% |
| Lines | 75.55% | 76.34% |

## Data and release evidence

The December 13 OpenSkiData snapshot matched the source checksum and metadata.
Reversing the order of 595 sectors gave identical results for all 412 bases.
Only the inferred base at Shiga Kogen changed from the previous catalog. All 187 verified entrances stayed in place.

A local collection at 18:56 UTC accepted 20 of 21 resort summaries, 12 terrain inventories and seven station readings.
The collector rejected Red Lodge because the snow post and report dates disagreed.
Only 12 of 598 areas had a current operating status. A missing report does not establish a closure.
The local verifier checked the snapshot hashes and found 413 current base forecasts and 16 current summit forecasts.
The catalog revision was `bc7d894b1435e6516fc822835da8ce7608364e0c90e483dae211b11a6b3a3a4c`.

The [previous hosted dry run](https://github.com/robert-bryson/rsmb.tv/actions/runs/49613555923) covered `45eab71` only.
The mirror received 20 icons and one terrain archive for that revision. All 585 earlier objects remained unchanged.
Three archive ranges returned HTTP 206 and matched the requested bytes.
The new build used the same 17,493,015 bytes. It did not publish a site or feed.
The archive copy remains in local staging. The physical phone check and hosted checks still apply.

**Standards** had 11 findings. The most serious was the order-dependent base location. **Spec** had nine findings. The most serious was false report freshness.
