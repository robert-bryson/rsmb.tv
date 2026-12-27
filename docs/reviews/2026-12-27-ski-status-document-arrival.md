# WebKit delay before the first ski map request

December 27, 2026 UTC · `feature/ski-status`

This review follows the [map startup measurements](2026-12-26-ski-status-startup-measurements.md).
The runner starts the test. Each page has a separate navigation clock.
A delay before that clock starts can hide a slow request.

## Cause

The test used WebKit 27.2 on a 12-core M4 Pro.
Game Mode was active during the first comparison. The same wait occurred with
ten small HTML pages on loopback, with no Vite server, map code or network routes.

In one trace the driver wrote all ten navigation commands within 8 ms.
WebKit first replied at 5,530 ms. The driver event loop had a maximum gap of 35 ms.
The WebKit process was runnable at priority 4. Its CPU time did not advance
between 801 and 4,409 ms. The load workers ran at priority 31.
Warming the connection did not prevent the wait.

The load generator could occupy every CPU with work that took priority over WebKit.
The shared policy gave some load threads background priority.
The number of threads, calculation and 12.5-second cap stay the same.
The policy changes the competition for CPU time. It cannot control other applications.
See [Apple's Game Mode guide](https://support.apple.com/en-la/105118) and
the [reproduction commands](../../projects/ski-status/readme.md#reproduce-a-wait-before-the-first-request).

## Game Mode active

Each row shows ten cold pages. The load began at the runner start.
The first two rows use the local server's arrival time. The development rows use
the browser's time origin plus its document request start, relative to the runner.
The development test also kept the runner busy and checked **Layers**.
The CPU column divides total load process CPU time by elapsed time. It excludes the runner.

| Page | Normal / background threads | Average CPUs used | Median first request (ms) | Slowest (ms) | Requests over 5 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| HTML | 16 / 0 | 11.56 | 13,091 | 13,103 | 10 |
| HTML | 11 / 5 | 10.70 | 794 | 879 | 0 |
| Development | 16 / 0 | 10.75 | 12,889 | 12,890 | 10 |
| Development | 10 / 6 | 10.00 | 898 | 926 | 0 |

These comparisons used an external load generator. The integrated shared load
then put all ten requests at the development server in 1,131–1,510 ms.
The median server arrival was 1,406 ms. The browser reported 1,405 ms.

**All three development groups missed the map readiness limit on every page.**
With the external generator, median readiness from navigation went from
10,887 to 21,431 ms. From the runner start, it went from 23,714 to 22,079 ms.
An earlier request left more of the load interval during page startup.
The integrated run had a median of 10,896 ms from navigation to readiness.
The first request improved. These runs do not establish a consistent gain in rendering speed.

## Game Mode off

The integrated load ran ten pages per group. The table shows median server arrival
in milliseconds. The second pair reversed the order. All 80 maps met the readiness limit.

| Build | All 16 at normal priority | 10 normal and 6 background |
| --- | ---: | ---: |
| Development, first pair | 115 | 101 |
| Development, reverse order | 114.5 | 86 |
| Bundle | 99 | 103 |
| Development, final pair | 74 | 90 |

A separate control lowered only the test browser's scheduling priority.
Median server arrival fell from 2,367 to 1,000 ms with shared load.
Median readiness from navigation rose from 2,025 to 4,062 ms.
This control reproduced part of the wait. It did not reproduce the full Game Mode delay.

## Limits of these measurements

The original test gave each group 12.5 seconds from its own start.
A late group could continue after the other group stopped.
The test also accepted a sample with no measurable CPU time.
A thread count alone cannot confirm the load during navigation.

The [current test](../../projects/ski-status/readme.md#reproduce-a-wait-before-the-first-request) uses one deadline for all groups.
It records the number of threads that completed at least one calculation.
Keep these results separate from the earlier measurements.

## Failure checks

A test held a script request open after the document arrived.
Before the fix, Chromium and WebKit lost the arrival time while they waited for the script.
Both browsers now record the time before they wait for the page to load.

A separate Chromium test disconnected a load process after it started.
The test failed and identified the disconnected group.
The report kept both document arrival times and both map readiness times.

## Checks after the fixes

The development and bundle tests passed in Chromium 161 and WebKit 27.2.
At 03:35 UTC, the bundled WebKit test opened ten pages with the busy runner and shared load.
All 10 normal-priority threads and all six background threads reported work.
The server received the last document request after 150 ms.
The slowest map reached readiness 1,903 ms after its navigation started.
The test did not record the Game Mode state. This run cannot establish performance during Game Mode.
