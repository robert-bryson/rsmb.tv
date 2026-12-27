# Ten WebKit ski maps in Game Mode

December 27, 2026 UTC · `feature/ski-status` · WebKit 27.2 · 12-core M4 Pro

**All ten maps missed the five-second limit in Game Mode with shared CPU load.**
All 20 maps met the limit in two runs after Game Mode stopped.
The report now preserves more evidence on a timeout. The map code and time limits did not change.

## Reproduction

Use the [benchmark setup](../../projects/ski-status/readme.md#reproduce-a-wait-before-the-first-request).
Run each command separately. Keep the full-screen game open for the entire test.
Check the Game Mode log against the start and end of each run.
Repeat the first command after you exit the game.

```bash
SKI_MAP_WEBKIT_STRESS=1 SKI_MAP_CPU_WORKERS=16 SKI_MAP_RUNNER_LOAD=1 SKI_MAP_CPU_POLICY=shared npm run test:ski-map-performance -- --project=webkit
SKI_MAP_WEBKIT_STRESS=1 SKI_MAP_CPU_WORKERS=16 SKI_MAP_RUNNER_LOAD=1 SKI_MAP_CPU_POLICY=saturate npm run test:ski-map-performance -- --project=webkit
```

The first run built the bundle with Game Mode active. The build took 33 seconds.
Game Mode stopped before cleanup finished. The next run started with Game Mode off.
The comparison below excludes that pair. It used one local preview of a fresh build with the same configuration.
Each run opened ten cold mobile contexts. The runner stayed busy during navigation and input.
All 16 load threads did work. Both policies used the [same 12.5-second limit](2026-12-27-ski-map-benchmark-coverage.md).

A temporary full-screen test game activated [macOS Game Mode](https://support.apple.com/en-us/105118).
The system log showed Game Mode on from 19:09:44 to 19:10:24 and from 19:11:08 to 19:12:13 UTC.
The game had little work to do. A different game or host can give different results.

## Results

The table shows the slowest recorded time in milliseconds for each group of ten pages.
Document arrival starts at the runner. Script completion and map readiness start at each page's navigation.
See the [page measurements](2026-12-27-ski-map-game-mode.csv). A blank field means no measurement was available at cleanup.

| Start UTC | Game Mode | CPU policy | Document arrival | MapLibre script end | Map ready | Result |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 19:09:56 | On | Shared | 1,605 | 11,517 | 21,865 | Timeout |
| 19:11:22 | On | Saturate | 2,641 | Missing | Missing | Timeout |
| 19:12:25 | Off | Shared | 158 | 735 | 1,174 | Pass |
| 19:12:29 | Off | Shared | 158 | 694 | 1,266 | Pass |

The [earlier wait before the first request](2026-12-27-ski-status-document-arrival.md) did not recur in these four runs.
With Game Mode and shared load, MapLibre finished downloading between 11,090 and 11,517 ms on all ten pages.
The interval from canvas attachment to map readiness ranged from 3,866 to 7,364 ms.
Both script delivery and rendering contributed to the delay.

The shared run used 10 normal and six background threads.
The two groups used about 1.66 CPUs in total, compared with 6.34 and 6.43 in the two control runs.
These estimates add the two ratios of CPU time to elapsed time. They exclude the runner and browser.
The longest gap in the runner event loop was 2,582 ms, compared with 474 and 296 ms.
The thread count alone cannot measure how much CPU time the host gave each process.

## Diagnostic checks

- In an earlier run, the runner, WebKit and both load processes all had scheduling priority 4.
  The configured groups did not guarantee different priorities during Game Mode.
- Ten small local HTML pages removed the ski app and map renderer.
  With the same load, the slowest page reached its first animation callback at 589 ms in Game Mode and 46 ms outside it.
  The runner took 8.52 seconds and 0.46 seconds respectively to finish the checks.
- With Game Mode on, removing the extra threads and busy runner still left ten failed readiness checks.
  Only eight pages recorded a mount before cleanup. The median of those eight times was 6,448 ms.
- A temporary server compressed the scripts once before the run. The catalog arrived earlier.
  Nine pages recorded readiness, with a median of 25,755 ms. One had no ready mark. The experiment did not justify a server change.

## Failure evidence

In an early run, Playwright captured ten failure screenshots before fixture cleanup. The timing report was missing.
Another timeout produced an empty failure list while page checks were pending.
The benchmark now stops the load and saves the report before it requests screenshots.
It records each finished failure and identifies unfinished checks.

The shared run recorded seven failed readiness checks, three pending checks and ten screenshots.
The saturated run recorded ten pending checks and two screenshots. Both reports retained the CPU samples and all document arrival times.
The saturated run had no ready marks at collection. It cannot establish a final rendering time.
