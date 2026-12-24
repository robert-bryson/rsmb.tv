# Ski-status bundle sizes and Vite source maps

The [season and map review](2026-12-18-ski-status-season-and-map-review.md) reported two build warnings.
The ski page exceeded 1,400 kB. Vite also reported a deprecated CSS source map option.

## JavaScript size

The table compares the production build at `2974918` with the revised build.
It covers the ski page and its catalog. It excludes shared libraries, the map renderer and source maps.
Vite reports the compressed size in decimal kilobytes.

| File | Minified bytes | Gzip size |
| --- | ---: | ---: |
| Previous ski page, including the catalog | 2,141,578 | 450.97 kB |
| Revised ski page | 797,208 | 155.78 kB |
| Separate catalog | 1,239,388 | 274.14 kB |
| **Revised page and catalog** | **2,036,596** | **429.92 kB** |

The initial page and catalog require 104,982 fewer bytes before compression.
Each file stays below the original 1,400 kB limit.
The browser can reuse the catalog when only the page code changes.
Other pages do not load the catalog at startup.

Resort details load the chart and snow history on demand.
The data panel uses the same snow history file.
If the chart download fails, the user can still open the recorded season dates.

## Source maps

[Vite](../../vite.config.ts) uses `dev.sourcemap.css` for development and hidden source maps for production.
Tailwind 4.3.5 reads the old CSS flag in both modes.
The [adapter](../../scripts/tailwind-source-maps.ts) converts the active setting for Tailwind only.
Remove the adapter when the Tailwind plugin supports both settings.

## Verification

Run the [production build test](../../scripts/__tests__/productionBuild.test.ts) from the repository root.

```bash
npx vitest run scripts/__tests__/productionBuild.test.ts
```

The test checks file sizes and follows static imports to detect early downloads.
It checks the original CSS sources in development and the original TypeScript line for a production error.
Chromium and WebKit tests blocked the chart download.
Both browsers kept the season history available. They restored keyboard focus when the user closed the details panel.
