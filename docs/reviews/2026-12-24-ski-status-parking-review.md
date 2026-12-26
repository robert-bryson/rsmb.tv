# Ski-status parking review

December 24, 2026 · Branch `feature/ski-status` · Base `ff882f89`

The review covers the pending parking data, generators, reports, map, shortlist, tests and instructions.
The last four snow reviews arrived during inspection. The findings below describe the failures observed before the final checks.

The change adds 368 parking pins and four road junctions across 324 changed area files.
The [current inventory](../../projects/ski-status/research/visitor-facilities/parking-snow/current.csv) has 2,185 pins and 2,676 searchable entries.
The [coverage table](../../projects/ski-status/research/visitor-facilities/parking-snow/areas.csv) lists 628 parking pins in 408 of 412 areas.

## Standards

### Required corrections

1. **Rebuild could discard evidence.** The initial generator stopped after the first winter review.
   A read-only replay rejected Kvitfjell. A write at that stage would have replaced newer records.
   The [generator](../../projects/ski-status/scripts/visitor_facilities.py) now applies both reviews in order.
   The final test removed the Kvitfjell parking entry in a temporary copy. Regeneration reproduced every area file and review table byte for byte.
2. **Historical checks used current positions.** The winter test compared today's pins with the earlier queue of 44 sites.
   The [review rules](../../projects/ski-status/research/visitor-facilities/README.md#review-history) preserve each stage.
   The [parking report](../../projects/ski-status/scripts/visitor_parking_report.py) and tests now restore the records for the selected stage.
3. **Archive checks were inconsistent.** Several loaders joined manifest paths directly. The viewer accepted HTTPS links with embedded credentials.
   The [evidence rules](../../projects/ski-status/research/visitor-facilities/README.md#check-the-evidence) require archive containment and public links.
   The shared loader rejects absolute paths, escaping symbolic links, duplicate keys and credentials.
   The viewer also validates links from the tables. All 53 new snapshot paths resolve from the repository root.
4. **Review text obscured the results.** Long lists joined file counts, test results and follow-up actions in one sentence.
   We split the new entries and fixed singular counts under the [writing rules](../README.md).
   Dated measurements remain in the [quality log](../../projects/ski-status/research/data-quality-log.md).

### Engineering judgments

5. **Repeated coordinate rules.** The report treated Esri Wayback tile rows as columns. This placed the overlays outside the image.
   The projection now uses the provider's axis order. The tests project each reviewed point into its archived frame.
6. **Duplicated setup.** Separate manifest comprehensions and nested module patches made new stages easy to omit.
   A shared index handles manifest checks. The [snapshot code](../../projects/ski-status/scripts/visitor_snapshots.py) restores pilot changes in reverse order.
   The test suite imports the actual stages in one isolated scope.
7. **Unexplained arithmetic.** The early tests derived counts with expressions such as `lots - 559`.
   The final [inventory tests](../../src/test/skiResortPlaces.test.ts) compare each area with its recorded counts and identify new winter outlines directly.

## Spec

The [map guide](../../projects/ski-status/readme.md#interpret-a-parking-pin) and the dated research reports define the expected behavior.

1. **Historical map results changed.** The [pilot](../../projects/ski-status/research/map-pilot/README.md) specifies 104 sites and 194 entries.
   A new Snowbird pin had no OpenStreetMap identifier. A later Sun Peaks correction failed the original anchor check.
   The [aerial review](../../projects/ski-status/research/visitor-facilities/aerial-review/README.md) displayed 41 pins and 11 polygons instead of 32 pins and two polygons.
   Restoring the original inventories fixed both reports. All five pilot output files match the archived results.
2. **Small parking outlines disappeared.** The map applied the resort overview limit of zoom 13 to individual lots without a trail network.
   The selected icon could cover the full outline at Steamboat Ski Touring Center and Snowstar.
   The [camera calculation](../../src/features/ski-status/mountainView.ts) now fits the boundary up to zoom 16 and preserves manual rotation and tilt.
   A hollow marker keeps the 44-pixel button operable.
3. **Source links disappeared.** Kvitfjell showed the Kartverket map without the corroborating aerial image.
   A newer review also hid distinct position sources at Scotts Cobble and Black River Chalet.
   The [place card](../../src/features/ski-status/SkiResortPlaces.tsx) shows the latest observation and retains the supporting links.
4. **Coverage labels were stale.** Earlier pages called their own tables current.
   The [review index](../../projects/ski-status/research/visitor-facilities/README.md) now distinguishes 534 mapped lot outlines, 57 partial outlines and eight approximate sites.
   The shortlist labels its seasonal access records separately.
5. **The final snow review was absent from the initial replay.** The final generator verifies all 15 sites across four batches.
   Seven gained partial outlines. Eight still need stronger evidence.
6. **The catalog reports failed at Pebble Creek.** The generator checked a later parking point against an earlier origin.
   The [catalog viewer](../../projects/ski-status/scripts/visitor_catalog_report.py) now restores the earlier point before checking the catalog, winter, entrance and arrival stages.
   All four reports build from the local archive.

### Additional regression checks

- The geometry checks reject crossing, overlapping and nested parking islands. A concave boundary can cross an island even when all vertices lie inside.
- Each garage approach has one return target. A restricted site can link to a day lot at another base.
- The mapped-lot filter includes four retained lots. The viewer hides filters with no matching entries.

## Verification

The production build, TypeScript and targeted ESLint checks passed.
Vitest passed 4,981 tests and skipped one. The ski-status and temperature suites passed 103 and 18 Python tests respectively.
Chromium and WebKit passed 42 map, search and shortlist checks.
Both browsers decoded all 428 archived parking views and exercised filters, navigation and marker controls at desktop and phone widths.

Coverage applies to `resortPlaces.ts` and `SkiResortPlaces.tsx` together.
The baseline used the existing 17 tests. The final run used 26 tests, including the [component tests](../../src/test/skiResortPlacesDetails.test.tsx).

| Metric | Before | After |
| --- | ---: | ---: |
| Statements | 62.62% | 84.28% |
| Branches | 54.62% | 82.13% |
| Functions | 59.64% | 81.66% |
| Lines | 58.57% | 86.39% |

These checks establish consistency with the archived evidence. They cannot verify today's road access, capacity or permission to park.
See the [eight open site checks](../../projects/ski-status/research/visitor-facilities/parking-snow/followups.csv) and the [four areas without pins](../../projects/ski-status/research/visitor-facilities/area-parking/README.md#four-areas-without-a-pin).

Standards had seven findings, led by the destructive replay risk. Spec had six, led by the broken historical map reports.
