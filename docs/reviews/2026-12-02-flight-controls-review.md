# Flight texture retry and keyboard investigation

Two intermittent Chromium failures prompted this review. [November 4 findings](2026-11-04-flight-duration-test-review.md#intermittent-controls-failures)

## Texture retry

The loading overlay disappeared when the image preload finished.
The canvas could receive wheel input before the renderer restored the camera and attached its listeners.
A diagnostic test held the renderer's texture callback and scrolled once after preload.
The URL altitude stayed at `1` in three Chromium runs.

The overlay now covers the globe until the renderer restores the camera.
It shows percent complete only during preload.
The renderer has 30 seconds after preload to report readiness.
If it stalls, the existing renderer error panel offers **Try Again**.
The retry keeps the linked year and camera.
A direct gesture can update the URL as soon as the camera accepts input.

The browser fixture uses fixed flights and airports.
It completes preload while the renderer's texture request is still on hold.
It checks that the overlay blocks pointer input until the renderer is ready.
The first wheel gesture must report the linked camera coordinates and an altitude increase. [Browser test](../../tests/e2e/flights-controls.spec.ts)

## Verification

Both new unit tests failed before the fixes and passed after them.
They cover startup timeout, retry, a late callback from the stalled renderer, and input during camera restoration.
The focused unit run grew from 72 to 74 cases.
V8 branch coverage across the map, globe, and overlay rose from 192 of 266 branches to 207 of 279.
That is an increase from 72.18% to 74.19%.
The retry and keyboard browser cases passed three repetitions each in Chromium and WebKit.
The broader browser run passed 71 cases across Chromium and WebKit.
WebKit skipped the Chromium-only layout shift check.
The full unit run passed 3,620 Vitest cases and 18 Python cases.
Lint and TypeScript checks passed.
The browser runs used the local flight data.

## Keyboard shortcuts

The November 4 run received `color=frequency` after key `1`.
The original keyboard test passed 12 focused repetitions and its case in the current Chromium smoke run.
Three additional Chromium runs each completed ten color shortcut cycles with 4× CPU throttling.
The November 4 revision passed its full suite and 18 focused keyboard runs with its pinned Chromium.
The keyboard test now names each color shortcut in its trace for future failures.
To close the keyboard failure, capture the failed trace and reproduce the failure reliably.
Use the trace to confirm the cause. Add a regression that fails before the fix and passes after it.
