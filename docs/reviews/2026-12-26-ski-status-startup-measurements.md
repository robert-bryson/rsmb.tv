# Ski map startup measurements

December 26, 2026 · `feature/ski-status`

Use the [startup checks](../../projects/ski-status/readme.md#mobile-map-startup) to repeat these tests.
The limit is 5,000 ms from each page's navigation start to map readiness.
The earlier **Layers** results include the time for the runner to confirm visibility.
Keep those results separate from the later measurements in the browser.

See the [document arrival review](2026-12-27-ski-status-document-arrival.md) for the later WebKit tests.

## Final local checks

The final checks ran from 01:33 to 01:35 UTC on December 27.
Each WebKit group opened ten pages. Each Chromium group opened two pages with a 4× CPU slowdown.

| Browser and view | Build | Pages within limit | Slowest page |
| --- | --- | ---: | ---: |
| WebKit 27.2 globe | Development | 30 of 30 | 2,981 ms |
| WebKit 27.2 globe | Bundle | 20 of 20 | 2,742 ms |
| Chromium 161 resort | Development | 4 of 4 | 3,613 ms |
| Chromium 161 globe | Bundle | 4 of 4 | 1,509 ms |

All six earlier WebKit groups on a busy host had failures.
In the first development group, no map mounted before the limit.
In the first bundled group, all worker downloads finished within 2,844 ms. Seven pages still missed the limit.
Host load changed between runs. These results do not establish a consistent speed improvement.

## Chromium resort view

On December 26, 2026, a local comparison used Chromium 161 on an Apple M4 Pro.
It opened The Summit at Snoqualmie six times in pairs with the same Vite server and local terrain archive.

| Time from navigation | Default globe transition | Earlier transition |
| --- | ---: | ---: |
| Median | 5,058 ms | 2,824 ms |
| Slowest | 5,954 ms | 3,239 ms |
| Pages over five seconds | 6 of 12 | 0 of 12 |

A second check alternated the projections for eight pages each.
The median time to the first frame with a queryable selected resort marker fell from 2,731 ms to 2,040 ms.

Two pages took 5,282 and 5,373 ms on December 26, 2026. Both attached the canvas at about
2,810 ms. That run had no graphics trace. In a separate reproduction, Chromium waited
up to 730 ms for one WebGL readback. This operation copies pixels from the graphics buffer.
React could leave **Loading map…** on screen for several frames after the resort data loaded.

The map now updates the notice on the first rendered frame with a loaded resort source.
It still waits for the basemap before it reports `ready`. The browser test checks the notice
when it can first query the selected resort marker. Vite also omits the redundant source map
for the generated visitor directory. This reduced the development response from 6.53 to 1.27 MB.

The comparison below used Chromium 161 on an M4 Pro with a 4× CPU slowdown and six
background CPU workers. The macOS log showed Game Mode was on during the comparison.
Each run opened two pages with a fresh Vite cache and local terrain. We ran each version
four times and alternated which version went first. The baseline was `3e910da3`. Host load varied.

| Measure | Before | After |
| --- | ---: | ---: |
| Median wait from canvas attachment to ready | 2,621 ms | 1,026 ms |
| Median wait from navigation to ready | 6,450 ms | 3,468 ms |
| Pages over five seconds | 8 of 8 | 0 of 8 |

In a separate run of the six-repeat check, all 12 pages met the limit. The slowest took 3,282 ms.
These timings measure the page state. The graphics process can still delay presentation or input.

## WebKit globe view

On December 26, 2026, a local comparison used WebKit 27.2 on an Apple M4 Pro.
Each run used the same local icons and terrain archive. The initial phone view requested
3 resort logos instead of 598. The globe no longer loads the visitor directory for a closed parking card.
Directions and the official parking link remain available if that directory fails to load.

| Measure across three groups of ten pages | Before | After |
| --- | ---: | ---: |
| Median time to ready | 4,710 ms | 3,033 ms |
| Slowest time to ready | 5,552 ms | 3,346 ms |
| Pages ready after five seconds | 9 of 30 | 0 of 30 |
| Playwright readiness timeouts | 22 of 30 | 0 of 30 |
| Median time from navigation to confirmation that Layers opened | 8,448 ms | 3,549 ms |

A second run of the updated map had no timeouts in 30 pages. Its median time to ready
was 2,024 ms. Local CPU load affects these results.

To measure the app change separately, a local check alternated two Vite builds in test mode.
Each build used three groups of ten cold WebKit pages and the same background fixture.
Both builds met the five-second limit. Median time to ready changed from 1.28 s to 1.32 s.
The main improvement was the first interaction. Median time from navigation until the
**Layers** panel appeared in the page fell from 2.78 s to 1.68 s.
In a separate single-page check, WebKit recorded 639 resources before the change and 43 after it.
Decoded resource size fell from 10.22 MB to 6.09 MB, measured 2.3 s after map readiness.

## Bundled mobile globe

The logo requests ran after the map was ready. Removing most of them helped the first interaction.
The browser still waited for the ski page and its catalog before it requested MapLibre.
Map navigation now starts both downloads together. React could also keep a loading screen
visible after a download finished. The ski page and renderer now display as soon as each is ready.
The page must mount before navigation can move keyboard focus. Link prefetch and direct visits
to Compare still skip the renderer.
The build validates and joins the static catalog once. The app still validates live reports.
The catalog chunk grew from 1.24 MB to 1.28 MB before compression. With gzip at level 6,
it decreased from 276 kB to 272 kB.

On December 26, 2026, a separate comparison used Chromium 161 and WebKit 27.2 on an Apple M4 Pro.
Each of eight pairs opened one page of commit `2c3d2b6a` and one updated page at the same time.
The launch order alternated. The table shows median times from navigation with local assets.

| Milestone | Chromium before | Chromium after | WebKit before | WebKit after |
| --- | ---: | ---: | ---: | ---: |
| MapLibre request | 471 ms | 103 ms | 191 ms | 51 ms |
| Canvas attached | 856 ms | 536 ms | 371 ms | 225 ms |
| Map ready | 2,574 ms | 1,486 ms | 553 ms | 374 ms |
| First queryable resort marker (six separate pairs) | 1,765 ms | 899 ms | 537 ms | 388 ms |

The updated map was ready first in all eight pairs in each browser.
All pages met the five-second budget. The marker check queried the rendered layer after each
frame for a point visible at the current zoom. It does not measure pixels on a phone screen.

Ten simultaneous WebKit pages can still exceed the budget. Six groups opened five pages of
each build together to share the same host load. The updated median was lower in all six groups.
Across those groups, the median fell from 2.56 s to 1.78 s. Five of 30 pages per build exceeded
five seconds, all in the busiest group.

A separate check alternated three groups of ten pages per build. Host load varied sharply.
Group medians for the updated build ranged from 2.33 s to 14.65 s. The overall median fell from
15.18 s to 12.75 s. Both builds exceeded five seconds on 20 of 30 pages. These stress tests
measure competition for one computer's resources. Use the paired runs for a direct comparison.

The optional ten-page WebKit test on the Vite development server also missed its budget under
load. All 30 updated pages took more than five seconds (median 15.08 s). A separate check ran
five pages of each revision together for three rounds. The median fell from 16.11 s to 12.91 s.
Each revision missed the budget on all 15 pages. The two-page bundled check passed
four repetitions per browser. The slowest of its 16 pages took 3.37 s.

## WebKit worker count

At widths below 64 rem, a map that starts below zoom 7 requests one MapLibre worker.
WebKit previously started three on the test Mac. The map keeps its initial workers when you zoom in.
Wider screens and initial zoom levels of 7 or more use the configured worker count.
The app restores that setting after map construction, even if construction fails.

The app creates column controls only in Compare. Your column settings persist when you return to Compare.
Vite also serves the validated catalog in development. Each page skips five raw data imports and their validation.

On December 26, 2026, a local comparison used WebKit 27.2 on an Apple M4 Pro.
Groups of ten pages alternated between commit `6781f596` and the update. The launch order
reversed after each pair. Both versions used the same local assets and background style.
The table shows medians from navigation and the slowest page, in milliseconds.
Each CPU worker ran a separate calculation during the check.

| Load | Pages per version | Ready before | Ready after | Slowest before | Slowest after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development, 6 CPU workers | 40 | 3,025 | 2,695 | 3,661 | 3,224 |
| Bundle, 6 CPU workers | 40 | 1,684 | 1,544 | 1,988 | 2,012 |
| Development, 6 CPU workers and Vitest | 40 | 3,184 | 2,922 | 3,939 | 3,472 |
| Development, 9 CPU workers and Vitest | 20 | 3,242 | 3,069 | 3,692 | 3,362 |

In the bundle, the median wait from canvas attachment to readiness fell from 686 to 483 ms.
The median time until **Layers** opened fell from 2,089 to 1,964 ms.
Both versions passed every group in the table. In two earlier development runs with six
CPU workers, all 20 pages of the original version took 14–18 seconds. The same version
then passed 20 of 20 pages before the fix. Host load varied. These results show a shorter
typical wait but do not establish the cause of the worst stalls.

For the final check, Vite started with an empty cache. All 30 updated pages met the limit
with six CPU workers. Median readiness was 2,646 ms. The slowest page took 3,285 ms.

## Test runner delays

WebKit paused every request when the test installed a Playwright route. Even requests that
did not match the route waited for the driver. In development, ten pages made more than
2,000 requests. The MapLibre worker also waited for the driver to acknowledge its startup.
The local test server supplies the style, an empty archive index and any missing icons.
Only benchmark pages send the `x-ski-map-benchmark: 1` header. The server restricts these
pages to local resources. Other tests can still simulate network and style failures.
A separate process handles the WebKit protocol. The app and the five-second limit stay the same.

On December 26, 2026, the comparison used WebKit 27.2 on an M4 Pro. Each version ran twice
with six additional CPU workers and `SKI_MAP_RUNNER_LOAD=1`. The order reversed for the second
pair. Both versions used the same app files. Times are medians from navigation.

| Check | Ready before | Ready after | Pages over 5 s before | Pages over 5 s after | Layers before | Layers after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development | 17,915 ms | 2,687 ms | 20 of 20 | 0 of 20 | 23,370 ms | 4,379 ms |
| Bundle | 5,152 ms | 1,625 ms | 15 of 20 | 0 of 20 | 10,338 ms | 3,075 ms |

With six CPU workers and no extra work in the runner, all 30 development pages per
version passed. Median readiness changed from 2,680 ms to 2,387 ms.
A separate trace measured the time from the worker script download to the first worker message.
With a busy runner, the median fell from 7,797 ms to 161 ms after the driver moved to a separate process.

Check the host as well. The earlier 14–18 second stalls coincided with macOS Game Mode.
It [gives a game priority for CPU and GPU resources](https://support.apple.com/en-la/105118).
A separate ten-page check bypassed request interception and used no added CPU load.
Median readiness in development was 17.06 s while Game Mode was active and 2.73 s after
it ended. The same bundle took 11.15 s and 1.60 s. These are observations on one host.
In a separate run with runner load and six CPU workers, the runner recorded a 1.72 s delay
during a system load spike. All ten pages missed the limit in that group. The next 20 passed.
All 30 passed on a repeat of that run. The slowest page took 2,827 ms.

With a fresh Vite cache, the final three groups also passed. The slowest of 30 pages took
3,175 ms. The runner load alone reproduced the problem without the six CPU workers.
In one group per version, median readiness changed from 11,894 ms to 2,380 ms.

## Globe setup and camera imports

On December 26, 2026, all ten development pages missed the limit on WebKit 27.2
at commit `3eb8e2ce`. The canvas appeared at 5,856–8,023 ms. The longest delay in
the test runner was 18 ms. In a separate trace, the median time to mount the map
was 6,514 ms. WebGL context creation took 22 ms. The median time to readiness
was 8,270 ms. A repeat with the same code took 2,354 ms. Host load varied.

A worker trace across ten pages showed 10 peak source loads and 30 empty selection
tile requests before readiness. The update removed both groups. The worker still
received all 30 resort tile requests.

For each build, two groups each opened five original and five updated pages.
The order reversed for the second group. The table shows medians for ten pages per version.
The request counts include scripts and links that started before the map mounted.

| Check | Requests before | Requests after | Ready before | Ready after |
| --- | ---: | ---: | ---: | ---: |
| Development | 225 | 215 | 2,917 ms | 2,965 ms |
| Bundle | 31 | 29 | 1,542 ms | 1,960 ms |

All pages in the paired runs met the limit. Fewer requests did not give faster
startup in these runs. A separate trial started the worker at `DOMContentLoaded`.
Under heavy load, all 20 pages of each version missed the limit. The app keeps
the normal worker lifecycle.

In the standard test, the first 20 updated development pages passed. Game Mode
started about one second into the third group. The canvas appeared within 2,002 ms
on every page, but nine pages missed the limit. In two subsequent bundled groups,
14 pages were late and five had no readiness measurement. Other workloads varied.
Repeat on an idle host before you attribute a delay to a code change.

## Deferred data checks

The phone globe can open before the skier needs the pass rules, season calendar or resort links.
The app validates those inputs on first use and keeps the results. A link with active filters
still applies them on entry. The map skips the saved sort until Results or a comparison needs it.
It draws the operating status icons only when the map uses them.

On the Playwright server, the median size of decoded resources fell from 10.14 MB to 7.32 MB per page.
This includes the page scripts and the MapLibre worker.

On December 26, 2026, a comparison used WebKit 27.2 on an M4 Pro and commit `3e910da3` as the baseline.
Both versions excluded the separate change to the loading notice in `50d068e7`.
The table shows median times from navigation in milliseconds. The limit stayed at 5,000 ms.

| Test | Pages per version | Canvas before | Canvas after | Ready before | Ready after | Late before | Late after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Game Mode, development | 10 | 9,660 | 8,793 | 16,453 | 13,764 | 10 | 10 |
| Game Mode, bundle | 10 | 4,148 | 4,512 | 9,297 | 9,216 | 10 | 10 |
| 16 CPU workers, development | 20 | 2,942 | 2,670 | 3,838 | 3,420 | 0 | 0 |
| 16 CPU workers, bundle | 20 | 1,417 | 1,594 | 2,099 | 2,264 | 0 | 0 |

In two initial development runs during Game Mode, all 20 baseline pages failed before the canvas appeared.
The longest delay in the runner was 40 ms. A separate trace measured when the maps became ready.
It opened five cold pages of each version together and reversed the order for the second group.
The trace did not open **Layers**. The Game Mode rows show those trace results. Other workloads varied.

The CPU check used the normal ten-page test, including **Layers**, with `SKI_MAP_RUNNER_LOAD=1`.
Sixteen additional CPU workers started at navigation. Each run stopped them at exit or after 12.5 seconds.
The order was baseline, update, update, baseline. Game Mode changed during this check.

The repeat below reversed the order. Game Mode was active throughout. Each column shows the median
time to readiness for ten cold pages in milliseconds. The last two columns count all pages over budget
or without a readiness measurement.

| 16 CPU workers | Update 1 | Baseline 1 | Baseline 2 | Update 2 | Baseline misses | Update misses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bundle | 10,440 | 9,562 | 9,300 | 2,426 | 20 of 20 | 10 of 20 |
| Development | 25,240 | 13,418 | 14,443 | 3,358 | 20 of 20 | 10 of 20 |

In the first updated development group, one page had no readiness measurement. The median uses the other nine.
The median time to `DOMContentLoaded` alone was 14,198 ms across all ten. The longest runner delay was 216 ms.
The same build passed all ten pages in the last group. Host load can dominate these results.
Development startup improved in the paired trace. The bundle showed no consistent gain.

The final check included the loading notice change in `50d068e7`. Game Mode was active at both navigation starts.
With the same 16 CPU workers and runner load, all ten development pages and all ten bundled pages passed.
Median readiness was 2,218 ms in development and 2,284 ms in the bundle. The slowest pages took 2,565 ms and 2,291 ms.
This check had no simultaneous baseline. It does not establish a speedup or rule out further stalls.

## Document requests and article routes

On December 26, 2026, the ten-page WebKit test reproduced a long delay at commit `3eb8e2ce`.
Game Mode was active. The runner was busy and 16 CPU workers started at navigation.
Vite received the first document request 129 ms after the runner started and finished it in 5 ms.
It finished a module request at 3,086 ms and received no more requests until 11,937 ms.
Median `DOMContentLoaded` was 12,087 ms. All ten maps missed the limit. The next run of the
same build had a median of 534 ms to `DOMContentLoaded` and all ten passed.

Also check for a delay **before** navigation. In a separate baseline run, the median wait
from the runner start to the browser time origin was 13,016 ms. The ten start times were
only 4 ms apart. The longest runner delay was 135 ms. The app cannot run during that wait.
The timing data alone cannot identify which process the operating system held up.

The app now uses a small list of article routes for short links, prefetch and analytics.
The home page shows the introduction and selected projects immediately. It loads the
recent articles, trip summaries and thumbnails separately. An earlier trial deferred
the whole home page. That delayed the heading by about 300 ms and added three script
requests to the bundled map. The final version avoids both costs.

For the Playwright server only, Vite also minifies the dependencies in its browser cache.
It still serves the app in development mode. The production build does not use this setting.

The table compares WebKit 27.2 on an M4 Pro during Game Mode. Each test opened five cold
pages of each version together, then reversed the order. Four groups gave 20 pages per version.
Sixteen CPU workers ran from the start of each group until exit or 12.5 seconds.
The trace did not open **Layers**. Times are medians in milliseconds from navigation.
The resource totals are median decoded bytes before `DOMContentLoaded`. They exclude the HTML.

| Test | Bytes before | Bytes after | DOMContentLoaded before | DOMContentLoaded after | Pages over 5 s before / after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Development, app change only | 1,763,742 | 1,735,166 | 3,210 | 3,208 | 5 / 5 |
| Development, app and dependency changes | 1,763,742 | 981,018 | 2,215 | 2,161 | 5 / 5 |
| Bundle | 496,594 | 488,167 | 351 | 467 | 0 / 0 |

The last column counts late `DOMContentLoaded` events. Compare versions within a row.
Host load changed between tests. In the last development group, WebKit waited
12,025–12,550 ms from navigation to the document request. The baseline server finished
each HTML response in 1–2 ms. Median `DOMContentLoaded` was 13,859 ms before and 13,905 ms
after. From the end of the HTML response to that event, the median fell from 1,557 to
1,361 ms. Smaller downloads cannot prevent a wait before the request.

The development trace with both changes stopped after `DOMContentLoaded`. The other two
traces continued to map readiness. In development, 15 of 20 pages per version missed
the five-second limit. Median readiness was 17,590 ms before and 17,862 ms after.
In the bundle, 10 of 20 pages per version missed the limit. The medians were 5,064 and
5,541 ms. These results show fewer bytes at startup and no consistent gain in readiness.

The standard test ran each version separately with ten pages, the runner load,
the same 16 CPU workers and the **Layers** check. The development run tested the
update first. The bundle run tested the baseline first. Each cell shows a median in ms.

| Build | Wait before navigation | DOMContentLoaded | Ready |
| --- | ---: | ---: | ---: |
| Development before | 12,804 | 3,144 | No marks |
| Development after | 13,196 | 1,798 | 13,458 |
| Bundle before | 12,900 | 516 | 6,786 |
| Bundle after | 12,809 | 396 | 6,422 |

All 40 pages missed the limit or had no readiness mark. The separate tests showed
shorter document times on the update. The paired tests did not show the same gain.
Keep the host load and the time before navigation in view when you compare runs.

After macOS reported that Game Mode was off, a paired development trace repeated
the same 16-worker load with the final settings. All 40 pages met the limit.
Across 20 pages per version, median `DOMContentLoaded` fell from 552 to 489 ms and
median readiness fell from 2,514 to 2,413 ms. Other host activity also changed.
The comparison cannot isolate the effect of Game Mode.

Without the extra CPU workers, the updated version passed the standard Chromium and
WebKit checks in both builds. Two more ten-page WebKit groups passed in the bundle.
Median readiness in those groups was 1,538 ms. The slowest page took 1,727 ms.
