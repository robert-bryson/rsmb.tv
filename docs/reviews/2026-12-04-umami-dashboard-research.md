# Umami board review for rsmb.tv

The December 4, 2026 review examined the private **rsmb.tv Usage & Engagement** board.
The board uses the shared website property for `www.rsmb.tv`, `bookend.rsmb.tv`, `through-routes.rsmb.tv`, and `route2gpx.rsmb.tv`.
The date range and filters apply to all board components. [Umami board guide](https://docs.umami.is/docs/using-boards) · [Site analytics](../umami-analytics.md)

## Board layout

| Row | Components | Use |
| --- | --- | --- |
| 1 | Reading guide and three Goal cards | Count visitors who triggered `map-interacted`, `article-engaged`, or `project-link-click`. |
| 2 | Web Vitals guide, Map readiness outcomes, and Map startup errors by project | Open Performance for browser measurements. Group `map-ready` by `state`. Group `map-startup-error` by `feature`. |
| 3 | Top entry pages and Project clicks by project | Find where visits start. Group `project-link-click` occurrences by `project`. |
| 4 | Traffic by hostname and Recorded traffic over time | Compare activity by hostname. Find changes and spikes in recorded traffic. |

Use the Metrics table to group traffic by hostname, path, entry page, channel, referrer, or event.
Use Event properties to select one event and group its occurrences by a property.
The December review verified this component with Umami v3.5.1. [Board components](https://docs.umami.is/docs/design-a-board) · [Umami v3.5.1](https://github.com/umami-software/umami/releases/tag/v3.5.1) · [Event data](https://docs.umami.is/docs/event-data)

## Interpret goal data

1. Select **Last 30 days** for a rolling view.
2. Apply the saved **Main site** segment for portfolio and content goals.
3. Clear the segment to review traffic across all four hosts.
4. Select one hostname to examine one app.

The December review found that the **Main site** segment changed the total visitor count.
The counts for the three goals stayed the same.
The saved segment and date range persisted after a reload. [Filters](https://docs.umami.is/docs/filters) · [Segments](https://docs.umami.is/docs/segments)

- Read the goal count with the goal rate. The rate divides visitors who completed the goal by all visitors in the selected scope. An event count includes repeat occurrences. Leave the global **Event** filter clear when you compare goal rates. Anonymous visitor identifiers can change with the browser or network. The visitor identifier salt changes monthly by default. [Goals](https://docs.umami.is/docs/goals) · [Visitor identification](https://docs.umami.is/docs/metric-definitions#visitor-identification)
- Use the event contract to interpret the signal. `map-interacted` records the first deliberate use per map visit. `article-engaged` requires a visible story end and 30 seconds of page visibility. `project-link-click` records a link open. Use a funnel to measure conversion among visitors who reached a specific page. Verify an app event on its own hostname before you use it as a goal. [Event contract](../umami-analytics.md#event-contract) · [Funnels](https://docs.umami.is/docs/funnel)
- Review Bookend traffic with its crawler activity. Check dates, paths, referrers, and views per visit around a spike. Add an annotation for affected dates. The review found no verified active-reading event. Umami Cloud IP filters start at Pro and apply to future traffic from specified addresses or ranges. [Annotations](https://docs.umami.is/docs/annotations) · [IP filters](https://docs.umami.is/docs/cloud/ip-filters)

## Review performance

Open **Performance** for the shared website.
Select the 75th percentile (p75).
Check the sample count before you compare results.
Use p95 to inspect slower experiences. [Umami Performance](https://docs.umami.is/docs/performance)

| Metric | Measures | Good p75 target |
| --- | --- | --- |
| Largest Contentful Paint (LCP) | Loading time | At most 2.5 s |
| Interaction to Next Paint (INP) | Responsiveness | At most 200 ms |
| Cumulative Layout Shift (CLS) | Layout stability | At most 0.1 |

The targets follow the Core Web Vitals thresholds. [Core Web Vitals](https://web.dev/articles/vitals#core_web_vitals)

On December 4, the shared property and distinct page paths returned samples.
Exact hostname filters showed zero samples.
The Pages and Environment tables returned errors during the review.
Use a unique path, such as `/projects/flights/map` or `/books`, to inspect one page.
Check hostname and device coverage before you use those groups in a comparison. [Umami Performance](https://docs.umami.is/docs/performance)

The map cards count events.
A startup error can occur before the same map reports readiness. [Map event contract](../umami-analytics.md#event-contract)

## Review weekly

1. Select the last complete week for weekly decisions.
2. Compare four complete weeks with the preceding four weeks.
3. Use the same weekday boundaries and time zone for both periods.
4. Check landing pages and event properties when traffic increases and goal counts stay the same.
5. Test an established event when it disappears after a release.
6. Check **Realtime** for the test event.
7. Add annotations for releases, major publications, outages, and crawl spikes. [Compare](https://docs.umami.is/docs/compare) · [Time zone settings](https://docs.umami.is/docs/preferences) · [Annotations](https://docs.umami.is/docs/annotations)
