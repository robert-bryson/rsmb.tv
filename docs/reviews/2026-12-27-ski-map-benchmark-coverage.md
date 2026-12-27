# Ski map benchmark coverage and CPU worker startup

December 27, 2026 UTC · `feature/ski-status`

## Branch coverage

Vitest measured the same three scripts with V8 before and after the changes.
The suite grew from 18 to 41 tests. Run `npm run test:ski-map-coverage` to check the 80% limit for each file.

| Script | Before | After |
| --- | ---: | ---: |
| `ski-map-fixtures.ts` | 22/23 (95.65%) | 24/25 (96%) |
| `ski-map-load.ts` | 48/52 (92.30%) | 58/58 (100%) |
| `ski-map-load-worker.ts` | 14/33 (42.42%) | 41/47 (87.23%) |
| Total | 84/108 (77.77%) | 123/130 (94.61%) |

The tests use real HTTP requests, child processes and worker threads.
They also call the thread and process functions directly. V8 coverage in the test process misses code that runs only in a child.

## Missing CPU work

The [CPU load check](2026-12-27-ski-status-document-arrival.md#limits-of-these-measurements) rejected four runs.
All ten normal threads reported work. None of the six background threads reported work before the measurement.
The same failure occurred without a browser when both groups started together.

The runner now waits for the background group to report work before it starts the normal group.
Both groups use the original deadline. The wait counts toward the five-second document arrival limit.

Each run used ten bundled pages in WebKit 27.2 on a 12-core M4 Pro with a busy runner.
The arrival time starts at the runner. Map readiness starts at each page's navigation.

| Start order | Valid runs | Slowest document arrival | Slowest map readiness |
| --- | ---: | ---: | ---: |
| Both groups together | 0/4 | 116 ms | 1,339 ms |
| Background first | 4/4 | 722 ms | 1,416 ms |

Worker startup took 111 to 614 ms in the four valid runs.
Each thread completed at least one block of work. The amount of CPU time varied.
The first four runs had incomplete load, so these figures cannot establish a change in rendering speed.
The test did not record Game Mode status.

Use the [benchmark instructions](../../projects/ski-status/readme.md#reproduce-a-wait-before-the-first-request) to check the host settings.

```bash
SKI_MAP_WEBKIT_STRESS=1 SKI_MAP_CPU_WORKERS=16 SKI_MAP_RUNNER_LOAD=1 SKI_MAP_CPU_POLICY=shared npm run test:ski-map-performance -- --project=webkit --repeat-each=4
```
