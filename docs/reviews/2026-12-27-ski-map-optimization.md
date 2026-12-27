# MapLibre loading and the first ski map frame

December 27, 2026 UTC · `feature/ski-status` · WebKit 27.2 · 12-core M4 Pro

**The ten-page test still missed the five-second limit in Game Mode.**
MapLibre arrived earlier. The page took longer to mount, and several maps had no ready frame at teardown.
With Game Mode off, the median time to a usable frame improved by 76.5 ms across 40 pages per build.

## Changes under test

- `before` used commit `161e41e5`.
- `order` preloaded the catalog on the two ski map documents. It queued the renderer first on map navigation
  and put MapLibre first in the renderer imports. It also kept the default GeoJSON source intact when reports changed.
- `after` added one change to `order`. A microtask starts the map after React setup.
  The app can now start WebGL and the worker before the next animation frame.
  Cleanup cancels a pending start. The loading notice still waits for a rendered frame with the resort source loaded.

## Game Mode

The table shows page medians in milliseconds. The times start at navigation.
The last column gives the number of pages with a ready mark when the test collected its evidence.
Each row represents ten cold mobile pages.

| Start UTC | Build | Catalog | MapLibre | Mount | Canvas | Ready marks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 21:00:24 | Before | 11,031.5 | 12,940 | 14,459.5 | 15,084 | 2 |
| 21:16:43 | Order | 9,420 | 9,969.5 | 15,425.5 | 15,952.5 | 1 |
| 21:17:49 | Order | 7,076 | 8,166 | 14,532 | 14,996 | 10 |
| 21:18:36 | Before | 11,942.5 | 12,894 | 12,948.5 | 13,001 | 10 |

Across the two runs per build, median MapLibre completion fell from 12,911.5 to 9,748 ms.
Only one of the 20 pages with the new import order finished the MapLibre download within five seconds.
Median mount time rose from 13,321.5 to 14,967 ms.
All 40 document requests reached the server within five seconds. All 40 maps missed the readiness limit.
Even the two runs with complete frame data varied sharply.
The median wait from canvas to ready was 6,238 ms at 21:17:49 and 572 ms at 21:18:36.
The data do not establish an improvement in time to a usable map in Game Mode.

The system log confirmed Game Mode from 21:00:12 to 21:00:52, 21:16:29 to 21:17:11,
21:17:38 to 21:18:18 and 21:18:25 to 21:18:54 UTC.
The Mac locked before the final canvas change could be verified in Game Mode.
The four runs starting at 21:20:24 through 21:21:03 lack an activation event.
The data file labels them `unconfirmed` and excludes them from both comparisons.

## Game Mode off with shared CPU load

Both builds used the same load. All 40 pages per build passed both limits and opened Layers.
Times are in milliseconds. The first four columns of timings show medians.

| Build | MapLibre | Mount to canvas | Ready | Layers visible | Slowest ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before | 695 | 38 | 1,222 | 1,835 | 1,509 |
| After | 460.5 | 21 | 1,145.5 | 1,667 | 1,245 |

The median wait from canvas to ready grew from 482 to 523.5 ms. The gain came earlier in startup.
Separate browser tests paused the clock to check canvas creation and advanced a report past midnight.
The default markers needed zero source updates. A switch to status colors needed one.

## Game Mode off with all threads at normal priority

With `SKI_MAP_CPU_POLICY=saturate`, all 16 threads ran at normal priority.
The test alternated the build order in three groups of four runs. All 60 pages per build passed.

| Build | Median MapLibre | Median mount to canvas | Median ready | Median Layers visible | Slowest ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before | 698 | 25 | 1,167.5 | 1,703.5 | 1,402 |
| After | 523.5 | 16 | 1,145.5 | 1,729.5 | 1,811 |

The first four runs showed a 39.5 ms increase in median ready time. Across all twelve runs,
the median fell by 22 ms and the slowest page took 409 ms longer. The effect on readiness was small and variable.

## Reproduction

Follow the [local setup](../../projects/ski-status/readme.md#reproduce-a-wait-before-the-first-request).
Run this command for each build. Check the Game Mode log during each run.

```bash
SKI_MAP_WEBKIT_STRESS=1 SKI_MAP_CPU_WORKERS=16 SKI_MAP_RUNNER_LOAD=1 SKI_MAP_CPU_POLICY=shared npm run test:ski-map-performance -- --project=webkit --repeat-each=2
```

The comparison used Node.js 24.22.3 and npm 12.2.3.
It kept a separate local preview open for each build to exclude build time.
It used the same Vite mode, local fixtures and Playwright performance test as the command.
Each run used ten 390 × 844 touch pages at device scale 2 and a busy test runner.
The shared policy used ten normal load threads and six background threads.
All 16 threads did work. The load limit stayed at 12.5 seconds.
The server measures document arrival from runner start. The browser measures readiness from navigation start.
The pages share a host and browser, so the ten times in a run are correlated.

The [page measurements](2026-12-27-ski-map-optimization.csv) include failures.
A blank timing means the browser supplied no mark. An unfinished check was still pending at teardown.
`loadCpu` sums CPU time divided by elapsed time for each load process. It excludes the runner and browser.
The load processes used 1.38 to 1.54 CPUs in the four Game Mode runs above and 5.09 to 7.08 CPUs in the controls.

## Other experiments

- `vite-order` changed the preload list in Vite. Import order achieves the same priority without matching hashed filenames.
- `warm-worker` started a worker while the page loaded. The timing probe also accepted downloads before mount.
  The median worker download finished before mount.
  Seven pages recorded a frame. All ten missed the limit.
- `warm-trace` added resource timing collection at teardown. The median request for the ski page script
  started at 8,909 ms, although the browser queued it at 3,071 ms.
- `full-preload-trace` requested all static ski page imports from the document. MapLibre finished at a median
  of 13,833.5 ms. The final build preloads only the catalog from the document.
