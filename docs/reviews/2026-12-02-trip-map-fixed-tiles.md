# Trip map stop selection and basemap checks

The [day-map browser tests](../../tests/trips/day-maps.spec.ts) use the synthetic Homebound day and fixed CARTO tiles.

- Click, touch, and keyboard cases each run with normal motion and reduced motion.
- The route goes east from Shared camp and west from Home. The test checks marker position and route direction after each selection.
- **Show whole day** clears the selection and restores the original route bounds and both stop markers.
- Each style paints a distinct tile color. The test checks that color, the blue route, and both stop markers in one frame.
- The map keeps its canvas through the full basemap cycle. The fixture rejects unexpected CARTO tile paths.

The [reset control test](../../src/test/tripRouteMap.test.tsx) starts with the camera in motion.
The reset control stays hidden until a later camera movement.
The test checks that removing the control also removes its movement listener.

## Verification

The focused run passed 19 cases on macOS with desktop Chromium, mobile Chromium, and mobile WebKit.
The full day-map run passed 95 cases. Desktop Chromium skipped four touch-only cases.
The full unit run passed 3,618 Vitest cases and 18 Python cases.
Lint and TypeScript checks passed.

```bash
PLAYWRIGHT_WEBKIT=1 npm run test:trips:browser -- day-maps.spec.ts \
  --grep 'selecting a stop|cycling through all three' --workers=2
PLAYWRIGHT_WEBKIT=1 npm run test:trips:browser -- day-maps.spec.ts --workers=2
```

The focused V8 runs used the same source and Node.js 26.14.0.
The runs used `src/test/tripRouteMap.test.tsx`, with 78 cases before and 79 after.
Branch coverage for `tripMapControls.ts` rose from 71.42% to 85.71%.
Branch coverage across `TripRouteMap.tsx` and `tripMapControls.ts` rose from 96.36% to 96.69%.
