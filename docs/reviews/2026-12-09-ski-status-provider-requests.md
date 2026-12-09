# Ski-status provider request review

The collector uses separate request queues for Open Data Hub and Open-Meteo.
Each hostname can run four requests at a time.
The limit covers receipt of response headers and the response body.
If a request fails, the collector aborts the request before it gives the slot to the next request. [Collector](../../projects/ski-status/scripts/conditions-sources.ts)

The provider tests use a fixed clock for forecast data.
They check slot release after an HTTP error, a timeout, and a body read error.
They check that Open-Meteo can finish while Open Data Hub is stalled.
The publication test checks that a retained report keeps its original observation and retrieval times. [Tests](../../scripts/__tests__/syncSkiStatus.test.ts)

## Verification

The same three focused suites ran before and after the review.
They passed 70 tests before the review and 73 tests after it.
V8 measured coverage for `conditions-sources.ts` on Node.js 26.15.0.

| Coverage | Before review | After review |
| --- | ---: | ---: |
| Statements | 93.70% | 94.55% |
| Branches | 83.20% | 84.00% |
| Lines | 97.36% | 97.50% |

The live local refresh received reports and forecasts for all 14 areas.
It took 2.54 seconds.
Both snapshot checksums matched the file names in the manifest. [Local refresh procedure](../../projects/ski-status/readme.md#conditions-publication)
