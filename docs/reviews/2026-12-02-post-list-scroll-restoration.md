# Delayed post list scroll restoration

A short list could prevent the browser from reaching the saved scroll position on return to Posts.
The scroll handler stopped watching for layout changes after three seconds.
With the list delayed for 3.5 seconds, browser Back left the page at the top in Chromium and WebKit.

The review found three more failures in Chromium and WebKit.

- An article return link could use a different encoding for the same filter and lose the saved position.
- A newer visit to the same list URL could replace the position saved when the article opened.
- A complete but shorter list could jump after a later layout change.

WebKit also jumped after a resize when late results had fit inside the viewport without changing the body height.

The article now keeps the browser history key for the Posts visit that opened it.
The return link uses this key first and uses the list URL if the key is unavailable.
After three seconds, the handler waits only if the saved position is out of reach and the results have not rendered.
The handler watches the content area as well as the body to detect when the results render.
When the results render, the browser scrolls as far as the layout permits.
Pointer, wheel, touch, or keyboard input cancels restoration.
If the reader leaves before the results appear without cancelling the wait, the handler keeps the saved position.

## Verification

The [browser tests](../../tests/e2e/post-search.spec.ts) use a production build with fixed posts.
They hold the list for 3.5 seconds of browser time.
They compare the exact scroll position after browser Back, the article return link, and repeated history navigation.
Other cases check short lists, results that fit inside the viewport, repeated URLs, and keyboard cancellation.

The full unit suite passed 3,617 Vitest cases and 18 Python cases.
All seven scroll cases passed in Chromium and WebKit.
Lint and TypeScript checks passed.

The focused coverage runs use the same source and V8 coverage provider.
The runs use `ScrollToTop.test.tsx` and `routing.test.tsx`, with 17 cases before and 22 cases after.
Branch coverage for `ScrollToTop.tsx` rose from 71.01% to 94.20%.
Line coverage rose from 95.77% to 100%.

The full post search run passed 56 cases. WebKit skipped two forced-color cases.
Eight site-search cases failed in WebKit. The same cases failed on the unchanged `25ffdc6` revision.
