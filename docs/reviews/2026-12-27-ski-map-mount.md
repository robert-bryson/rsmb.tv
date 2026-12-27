# WebKit ski map mount and canvas timing in Game Mode

December 27, 2026 UTC · `feature/ski-status` · WebKit 27.2 · 12-core M4 Pro

**The map mounted about one second earlier in both paired runs. All ten pages in each run still missed five seconds.**
The first usable frame needs resort data. Even the earliest mount in all 16 Game Mode runs took 10,142 ms.

## What changed

The [previous comparison](2026-12-27-ski-map-optimization.md) left two questions open.
The page took longer to mount after the renderer moved ahead of it in the download queue.
The change to start the canvas before the next animation frame still needed a test in Game Mode.

- `current` is commit `6df62628`. It starts the map in a microtask after React setup.
- `frame` restores the wait for an animation frame in that commit.
- `preload` adds two hints to `current`. Both ski documents request the page and shared browsing code
  with the catalog. Compare still skips the renderer and MapLibre.
- `prepared` is the final build. It adds a check for a completed renderer import to `preload`.
  React can now mount the map with the page. Previously, even a completed import went through a placeholder
  and a second React update. A pending import still lets the page open. A failed import can retry.
- `layout` starts map setup in a layout effect on top of `prepared`. We rejected this change.

A separate one-page probe delayed each JavaScript and CSS request by 80 ms on a local proxy.
The baseline mounted at 596 and 565 ms. The final build mounted at 504 and 493 ms.
Starting the page download earlier saved about one request round in this probe.
The ten-page tests below used the regular local assets without the proxy.

## Two builds in the same Game Mode run

Each run opened five pages of each build. The second run reversed the page assignments.
This kept both builds under the same load as the host slowed down.
The table gives median times in milliseconds from each page's navigation start.
A script time marks the last byte received. It excludes subsequent execution.

| Start UTC | Build | Page script | MapLibre | Route | Map mount | Canvas | Ready marks |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 22:36:31 | Current | 8,883 | 4,941 | 12,327 | 13,178 | 13,700 | 5/5 |
| 22:36:31 | Prepared | 5,072 | 5,041 | 12,215 | 12,215 | 13,379 | 5/5 |
| 22:37:09 | Current | 10,856 | 6,556 | 13,539 | 14,396 | 15,013 | 2/5 |
| 22:37:09 | Prepared | 5,472 | 6,790 | 13,335 | 13,335 | 14,608 | 3/5 |

Mount advanced by 963 and 1,061 ms. The canvas appeared 321 and 405 ms earlier.
Across both runs, the median wait from route to map fell from 886.5 to 0 ms.
The median wait from mount to canvas rose from 581 to 1,243.5 ms.
An earlier map element accounts for only part of the time to a visible map.
Calculate each interval on the same page before taking the median.

## Ten pages of one build in Game Mode

These are the `full` runs. Each row combines all runs of that build.
Both ready time and the wait from canvas to ready use only frames recorded by cleanup. No page passed.

| Build | Pages | Mount | Canvas | Mount to canvas | Canvas to ready | Ready | Ready marks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Frame | 20 | 13,511.5 | 14,112 | 509 | 6,956.5 | 20,499 | 20/20 |
| Current | 30 | 12,235 | 12,669.5 | 439 | 7,172 | 19,668.5 | 20/30 |
| Prepared | 20 | 11,368.5 | 12,294.5 | 1,008.5 | 5,684 | 18,076 | 20/20 |

Median mount fell 7.1% from `current` to `prepared`. The median interval from the MapLibre download
to mount fell from 7,245 to 6,006 ms. On the ten pages per build with route measurements, the wait
from route to map fell from 448–1,041 ms to 0–2 ms. Time before the route appeared and time after
the canvas appeared still dominated startup. Missing frames and changes in host load prevent a reliable
estimate of the gain in time to a usable map.

On the final build the worker script finished within 292 ms of canvas attachment on all 20 pages.
Another 5,088–6,495 ms elapsed between the last byte of that script and the first usable frame.
The download timing cannot distinguish worker scheduling, tile processing and drawing.
Measure those steps separately before changing the worker count.

## Canvas check

Two more runs mixed four builds. Each build had five pages across the two runs.
The median wait from mount to canvas fell from 514 ms with `frame` to 426 ms with `current`.
This small sample supports keeping the microtask. The absolute canvas times were close at 13,943 and 13,941 ms.

The `layout` experiment shortened the median interval from mount to canvas from 720 to 531 ms
compared with `prepared` in those runs. In development, React Strict Mode created, removed and recreated
the map. The first-frame test could follow the discarded map. A test that counts canvases caught the duplicate
in both attempts. With the normal effect restored, both startup tests passed ten times each in WebKit.

## Game Mode off

The table includes the `full` runs only. All pages passed both limits and opened Layers.
The shared policy showed a 27 ms increase in median mount time. Both policies showed a small drop in median ready time.

| CPU policy | Build | Pages | Mount | Canvas | Ready | Layers visible | Slowest ready |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Shared | Current | 40 | 608.5 | 628.5 | 1,195.5 | 1,768 | 1,277 |
| Shared | Prepared | 40 | 635.5 | 662.5 | 1,142 | 1,604.5 | 1,274 |
| Saturate | Current | 20 | 879 | 912 | 1,417.5 | 2,277 | 1,637 |
| Saturate | Prepared | 20 | 777 | 798.5 | 1,391.5 | 1,936 | 1,633 |

## Reproduction and data

Follow the [local setup](../../projects/ski-status/readme.md#reproduce-a-wait-before-the-first-request).
Run the same command on each build. Use `saturate` for the all-normal-priority control.

```bash
SKI_MAP_WEBKIT_STRESS=1 SKI_MAP_CPU_WORKERS=16 SKI_MAP_RUNNER_LOAD=1 SKI_MAP_CPU_POLICY=shared npm run test:ski-map-performance -- --project=webkit --repeat-each=2
```

The tests used Node.js 24.22.3, npm 12.2.3, the Vite `trip-test` bundle and the local benchmark fixtures.
Separate previews kept build time outside the measurements. Each run used ten fresh mobile contexts
at 390 × 844, device scale 2, with a busy runner. The shared load used ten normal and six background threads.
All 16 threads did work. The 12.5-second load limit stayed in place. The server checked document arrival
within five seconds of runner start. The browser checked the first usable frame within five seconds of navigation.
All 160 Game Mode document requests arrived within 3,049 ms. All 180 control pages passed.

The macOS system log confirmed Game Mode during these UTC intervals, rounded to seconds.
The test used a separate full-screen window to activate Game Mode. WebKit ran headless.

| Start | End | Start | End |
| --- | --- | --- | --- |
| 22:25:15 | 22:26:42 | 22:36:22 | 22:37:39 |
| 22:29:56 | 22:31:20 | 22:38:45 | 22:40:02 |
| 22:32:50 | 22:34:05 | 22:41:15 | 22:42:26 |
| 22:34:39 | 22:35:50 | 22:42:33 | 22:43:50 |

The [per-page data](2026-12-27-ski-map-mount.csv) cover all 34 runs, including failed experiments.
Group by `startedAt`. Pages within each run share a host and browser. Their times are correlated.
The load processes used 1.45–1.96 CPUs in Game Mode and 4.40–7.32 CPUs in the controls.
`loadCpu` sums CPU time divided by elapsed time for each load process. It excludes the browser and runner.
These tests cannot isolate the effect of Game Mode.

- `initial` contains the first two control runs. `full` uses one build per run.
- `paired` and `paired-layout` used a temporary preview with one set of hashed assets.
  A request header selected the document for each context. Odd pages started on `current` and even pages
  on `prepared` or `layout`. The assignments switched for the second run. The browser used native requests.
- `canvas` used the same preview method with four builds. The second run swapped `frame` with `current`
  and `layout` with `prepared`. The file lists each assignment.
- `status` applies to the run. `check` applies to the page. An unfinished check was still pending at teardown.
  A blank timing means no measurement. The page script, renderer script and route measurements began at 22:34:48 UTC.
  A late ready mark can exist even if the page check timed out.
