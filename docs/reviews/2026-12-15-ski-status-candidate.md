# Ski-status candidate checks

December 15, 2026

**Keep production on hold.** The local candidate passed the checks below.
The [release checklist](../../projects/ski-status/TODO.md#release-checks) tracks the public mirror, phone check and hosted validation.

This review follows the [initial assessment](2026-12-15-ski-status-release-readiness.md).
The candidate combines the catalog batches, terrain fixture and fixes on `feature/ski-status`.
The comparison baseline was `origin/main` at `a8e6083`.

## What changed

| Area | Evidence |
| --- | --- |
| Search | A unique absent token tests the empty state. Draft exclusion still has its own check. WebKit now keeps the result link until the click completes. |
| Navigation | A second tap closes the Projects menu. The keyboard test checks link focus before Escape returns focus to the disclosure button. |
| Getting there | Both map and results keep the page header and **Close** visible. Only the resort panel scrolls. **Driving access** receives focus. |
| Layers | Escape from **Resort details** closes the panel and restores focus to **Layers**. An open driving card closes first. |
| Road links | Whistler keeps the DriveBC link during an HTTP 403 and a failed module download. |
| Discovery | California with zero current reports offers all 20 matches. White Pass links to the operator's pass listing without claiming verified Indy Base access. |
| Catalog | [Batch 128](../../projects/ski-status/research/data-quality-log.md#batch-128--2026-12-15--release-corrections) corrects Mont-Sainte-Anne, Snowstar and Kimberley Nordic Club. The [guide](../../projects/ski-status/readme.md#catalog) records coverage. |
| Terrain | The importer accepts both hexadecimal IDs and UUIDs. The tests update named trails only when source builds match. |

## Local verification

| Check | Result |
| --- | --- |
| Lint, type checks and production build | Passed with the staged ski assets. The build ran in an isolated copy. |
| Unit and Python tests | 4,138 Vitest tests passed in 277 files. All 18 temperature and 22 terrain tests passed. |
| Ski browser tests | Chromium passed 95 tests. WebKit passed 16 with one worker after a marker timeout under load. Both tested the real Heavenly archive. |
| Page recovery | 184 tests passed. The suite skipped two hosted analytics checks and four forced-color checks on WebKit. |
| Release validator and infrastructure | All 22 release validator tests and six Terraform tests passed. Terraform validation passed. |

Chromium and WebKit tested **Getting there** at 320, 390 and 1,366 pixels.
The production bundle also ran at 320 and 390 pixels with touch emulation, local snapshots, a test basemap and simulated road failure.
Both engines kept the page scroll position at zero. Chromium found no automated accessibility violations on the California and White Pass screens.
These checks used emulation. A physical phone check remains open.

## Conditions

The local collector started with an empty directory at 18:03 UTC.
Its catalog revision was `b7e70c318cc898c197a7baa61b03e25d4e25d0a0e873d070a7f5559ed3f15ab8`.

| Measure | Result |
| --- | ---: |
| Accepted resort summaries | 20 of 21 |
| Accepted terrain inventories | 12 of 12 |
| Areas with current operating reports | 12 of 598 |
| Fresh base forecasts | 413 of 413 |
| Fresh summit forecasts | 16 of 16 |

The collector rejected Red Lodge because the dates disagreed.
The outage test kept a valid lift inventory and a previous report. The poll check failed when both resort summaries failed.
The collector accepts an unchanged valid summary. Station and terrain responses do not count as summaries.

## Release assets and driving

All 604 icons and the 14,539,696-byte terrain archive matched their SHA-256 checksums.
A cold build opened hundreds of HTTPS connections and the local mirror reset a connection.
The build now requests up to 16 files at once. All 605 checksums passed with an empty asset root and a local HTTPS mirror.

Amplify had the HTTPS asset URL and PMTiles rewrite configured.
The public storage inventory lacked 20 icon paths and the new archive at the time of inspection.
The local staging copy preserves the verified files.

The driving prefix contained no objects. The scoped AWS role and GitHub role variable were absent.
The [driving rollout](../../projects/ski-status/TODO.md#hosted-data-feeds) remains separate from the catalog release.
