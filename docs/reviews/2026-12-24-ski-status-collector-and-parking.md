# Ski-status conditions, search and parking evidence

December 24, 2026 · Branch `feature/ski-status` · Base `050ea6fa`

This review covers the uncommitted collector changes and the six parking batches from 367 through 372.
It also covers the search index, the map and the offline reports that use those records.
The findings describe the original failures. Each entry explains the correction.

## Standards

### Required corrections

1. **49° North could report skiing during a wind hold.**
   The [report rules](../../projects/ski-status/readme.md#report-and-forecast-rules) require evidence of both lift service and open terrain.
   A report with Sunrise Quad, 55 open trails and a hold on all lifts returned `limited`.
   The [parser](../../projects/ski-status/scripts/operator-snow-source.ts) now checks the notes and the seven known lift names.
   The [merge function](../../src/features/ski-status/conditions.ts) also had to stop restoring the old open count.
   A conflicting note now removes the count and retains the snow measurements. A later opening can restore service.
2. **A shortened coordinate could reverse the longitude.**
   The [data checks](../../projects/ski-status/.agents/skills/ski-status-data-quality/SKILL.md#validate-and-checkpoint) require comparison with the source.
   At Whitecap, an excerpt without the final W could validate +90.39059° instead of −90.39059°.
   That error would change the distance from 344.6 m to 13,860,975.3 m. The saved longitude was correct.
   The [coordinate check](../../projects/ski-status/scripts/visitor_winter_parking.py) compares both complete numbers, signs, axes and hemispheres with the archive.
3. **The report accepted unchecked links.**
   The [evidence rules](../../projects/ski-status/research/visitor-facilities/README.md#check-the-evidence) require HTTPS without credentials.
   The [report generator](../../projects/ski-status/scripts/visitor_parking_report.py) omitted `contact` and `operatorSource` from its checks.
   It now checks both fields, rejects unrelated contact details and verifies the host of the archived WordPress contact page.
   The [viewer](../../projects/ski-status/scripts/visitor_parking_report.html) also checks external links and clears the previous contact when the selection changes.
4. **The archive location depended on the tool.**
   The [local asset instructions](../../projects/ski-status/readme.md#local-assets) allow another asset directory.
   The [generator](../../projects/ski-status/scripts/visitor_facilities.py), archive audit and reports now share the exported `SKI_ASSETS_ROOT` value.
   The default local directory still works.
5. **Six snapshot paths depended on the original computer.**
   The [snapshot instructions](../../projects/ski-status/.agents/skills/ski-status-data-quality/SKILL.md#save-each-batch-snapshot) require relative paths.
   The [batch log](../../projects/ski-status/research/data-quality-log.jsonl) now records repository-relative paths for all six local snapshots.
6. **Image descriptions repeated captions.**
   The [writing rules](../README.md#writing-rules) distinguish visible content from interpretation.
   The viewer now uses separate descriptions for the nine ground photos and twelve winter photo records.
7. **Instructions combined several actions.**
   The [writing rules](../README.md#writing-rules) limit each instruction to one action and 20 words.
   The [replay steps](../../projects/ski-status/research/visitor-facilities/README.md#refresh-the-inventory), batch notes and operator drafts now use shorter sentences.

### Engineering improvements

8. **An empty photo list could pass verification.**
   The winter review now requires a photo, credit, description, caption and timing information.
   It rejects duplicates and invalid camera coordinates. The [archive audit](../../projects/ski-status/scripts/visitor_catalog_archive.py) reads dates from the original photos.
9. **The generator and viewer kept separate lists of review stages.**
   They now use one ordered sequence. The viewer checks the entire winter CSV row against the batch and the saved marker.
   Changing a camera count to zero can no longer hide a location from the photo filter.
10. **Several tests repeated their setup.**
    The [Python tests](../../projects/ski-status/tests/test_visitor_facilities.py) now share checks for order, totals, positions and open cases.
    The [browser tests](../../tests/e2e/ski-status.spec.ts) share a parking selection helper. Each site retains its own evidence assertions.

## Spec

1. **A delayed morning report could reverse an afternoon withdrawal at Great Glen.**
   The [operating rules](../../projects/ski-status/readme.md#direct-operating-reports) say “Compare source times before accepting a delayed bulletin or its distances.”
   A late 8 km report could replace an afternoon report with 0% open.
   The [publisher](../../projects/ski-status/scripts/conditions-publication.ts) now preserves the later decision and the matching distances.
   The private journal records the period. A published time can establish the period if the journal is missing.
   The public v1 format stays unchanged. With only a date and no saved period, the collector still uses receipt order.
2. **An operating list alone could confirm a held lift.**
   The [report rules](../../projects/ski-status/readme.md#report-and-forecast-rules) say “An open trail and a scheduled or held lift do not confirm skiing.”
   The [regression tests](../../scripts/__tests__/priorityConditions.test.ts) cover conflicting notes, an unrelated chair, a delayed report and a later reopening.
3. **Three runs could not be found by name.**
   The [search instructions](../../projects/ski-status/readme.md#find-an-area) say “Unnamed lifts and trail sections have descriptive, numbered labels.”
   Search removed every character from `*` and `(`. This defect existed before the parking changes.
   The [directory](../../scripts/ski-feature-directory.ts) now gives these runs numbered labels.
   Zao and Pontedilegno retain their original segments. Kvitfjell remains a listing without a mapped position.
4. **A photo could cite an unrelated page.**
   The [evidence instructions](../../projects/ski-status/research/visitor-facilities/README.md#check-the-evidence) require the generator to stop on changed sources.
   A valid HTTPS link alone could pass. Each photo now links to its archived image source or an archived guide for that case.
   The [Silverton record](../../projects/ski-status/research/visitor-facilities/parking-onsite/README.md#position-checks) uses the image source.
   The publisher's article returned HTTP 429 and remains an online reference.

## Verification

The production build passed with Node 26.15.0, npm 12.2.3 and IPv4 first in the DNS results.
Earlier attempts timed out during the trip photo checks. The final run kept all publication checks enabled.
TypeScript and ESLint passed for the changes.

| Test suite | Passed |
| --- | ---: |
| Vitest across 317 files | 4,999 |
| Python for ski status | 109 |
| Python for temperature records | 18 |
| Selected map, search and conditions tests in Chromium and WebKit | 68 |

The same 20 test files ran before and after the corrections. The test count rose from 310 to 324.
The coverage figures apply only to `conditions-report-sources.ts`, `operator-snow-source.ts` and `source-inventory.ts`.

| Metric | Before | After |
| --- | ---: | ---: |
| Statements | 62.23% | 63.07% |
| Branches | 72.20% | 73.64% |
| Functions | 66.30% | 66.84% |
| Lines | 63.33% | 64.31% |

The generator reproduced the [current inventory](../../projects/ski-status/research/visitor-facilities/parking-onsite/current.csv) and passed separate checks for groups 1, 9 and 35.
The archive audit checked 2,102 catalog files. It verified five distinct photo positions and dates from the original camera metadata.
Chromium and WebKit loaded 494 archived views in five reports. Some locations appear in more than one report.

The [source inventory](../../projects/ski-status/readme.md#daily-coverage) lists 441 personal and 132 hosted areas.
Hosted collection skips Garnet Hill after repeated access denials. Personal collection and the official link remain available.
These counts describe the configuration. They do not guarantee a current operating report.

The directory contains 598 ski areas and 46,301 feature records. All 2,185 visitor pins have search entries.
Of 628 parking pins, [five remain approximate](../../projects/ski-status/research/visitor-facilities/parking-onsite/followups.csv).
Camera offsets and distances to drawn edges do not measure absolute position error.
The [operator questions](../../projects/ski-status/research/visitor-facilities/parking-onsite/questions.md) remain unsent.

Standards had ten findings, led by the false report of lift service. Spec had four, led by the delayed bulletin that restored skiing.
