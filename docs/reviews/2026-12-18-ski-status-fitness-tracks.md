# Personal ski tracks on the ski-status map

December 18, 2026 · Feasibility study · [Map guide](../../projects/ski-status/readme.md) · [Visited areas](../../projects/ski-status/readme.md#visited-areas) · [Research backlog](../../projects/ski-status/TODO.md#research)

**A skier can use an existing tracker account without creating another password.**
Keep the public map open to everyone. Put **My tracks** in the map controls. Let the skier open a file or connect a provider, choose a ski day and see their own line over the runs and lifts.
The important design choice is what the site remembers after that day.

| What the skier wants | Best first approach | What the site needs |
| --- | --- | --- |
| “Show me yesterday at Heavenly.” | Open a Slopes GPX or Garmin FIT file on this device. Offer a provider picker for people who already sync. | Files need no server account. A provider connection needs a server-side authorization exchange and a private session. |
| “Show my weekends here, including trips from years ago.” | Keep selected recordings on the device by choice. Offer Ride with GPS trip history for skiers who use it. | Backups for local history. Explicit consent, source tracking and deletion support for connected history. |
| “Have my next trip appear automatically.” | Pilot Ride with GPS. Consider Garmin for watch users who want new activities delivered directly. | A private service, provider credentials, change notifications and recovery when updates are missed. |
| “Which mountains and runs have I skied?” | Save confirmed visits under stable ski-area IDs. Suggest named runs only after testing with labeled recordings. | Independent visit records, careful duplicate handling and a better trail dataset for matching. |

**Start with files and test the connection experience in parallel.** [Ride with GPS](https://ridewithgps.com/api/v1/doc/endpoints/sync) explicitly supports a synchronized library.
Strava can reach people who record in [Slopes](https://slopes.helpscoutdocs.com/article/42-connect-to-strava) or [Garmin Connect](https://support.strava.com/en-us/articles/15401903-garmin-and-strava), but its [API Policy](https://www.strava.com/legal/api_policy) constrains long-term history and analytics.
Use a synthetic activity to design the Strava view. Resolve the policy questions below before trying it with real accounts.
Neither connection needs to delay the [first ski-status release](../../projects/ski-status/TODO.md#release-checks).

[How login works](#how-statshunters-makes-sign-in-feel-optional) · [StatsHunters and the seven-day rule](#statshunters-and-the-seven-day-rule) · [Strava](#strava) · [Ride with GPS](#ride-with-gps) · [Other trackers](#other-trackers) · [Integration design](#how-this-fits-rsmbtv) · [Map measurements](#what-the-terrain-can-tell-us) · [Pilot](#what-to-test-first)

## How StatsHunters makes sign-in feel optional

StatsHunters has an account behind the experience. Its [registration page](https://www.statshunters.com/register) tells existing Strava users to reconnect and add email login through settings if they want it.
Its [FAQ](https://www.statshunters.com/faq) describes read access by default. We can adopt the sign-in experience independently of its [approach to activity history](#statshunters-and-the-seven-day-rule).

Two other projects help explain the product choices.

- [Wandrer](https://news.wandrer.earth/2025/01/23/wandrer-ridewithgps.html) described its Ride with GPS rollout in 2025. Limits on keeping raw Strava tracks and refetching them slowed reprocessing after map updates. Its proposed one-minute duplicate check also illustrates why a second connection changes the data model.
- [Slopes Explore](https://blog.getslopes.com/introducing-slopes-explore-a-new-way-to-read-the-mountain/) shows a personal heatmap that resolves into tracks when zoomed in. Skiers can hide lift rides. This is a useful goal for eligible recordings, especially because frequent chairlift use can dominate a density map.

### What happens when someone clicks Connect

1. **Ask only when needed.** Show which activities the provider may send, what will be kept, how to remove it and whether sync continues after sign-out. Opening a file needs no live device location permission.
2. **Redirect to the provider.** The skier signs in there, possibly using an existing session, and approves access. The site never handles their tracker password. The provider returns a short-lived code to a registered callback.
3. **Exchange the code privately.** The server validates the pending request and uses the client secret to exchange the code. Read the authorized athlete or user ID from the provider response and check the actual permissions. Create a fresh site session. Send the browser an opaque session cookie, keeping provider tokens on the server. [Strava OAuth](https://developers.strava.com/docs/authentication/) · [Ride with GPS OAuth](https://ridewithgps.com/api/v1/doc/getting_started/authentication)
4. **Return to the same map.** Restore the public view and open a private activity picker. Show recent snow activities first, offer older dates and let the skier choose a recording. A denied or incomplete grant leaves the ordinary map usable.
5. **Recognize a return visit.** OAuth grants access to resources. The site decides how to use the verified account ID for its own session. A temporary session can expire and reconnect without saving a profile. With permitted persistent sync, look up the pair `(provider, provider_user_id)` after a fresh authorization on a second device. The skier sees the same connected history without another password. Local files stay on their original device.

For the pilot, keep each provider separate. If linked accounts become useful, require a live session and explicit proof of both connections before linking. Never infer a match from a name or email. Require each provider's authorization to view its private activity data. If the skier loses their only tracker login, they also lose that recovery path. Offer a separate sign-in method only if independent recovery becomes important.

## StatsHunters and the seven-day rule

**I found no public evidence that StatsHunters has a retention exception.** Its browser code explains how it reuses activities. I could not verify how long its servers keep Strava data, how often they refresh it or whether Strava agreed to special terms. There is too little evidence to judge compliance.

### What we can verify

| Step | Evidence | Limit of that evidence |
| --- | --- | --- |
| Strava sends activities to StatsHunters | The [import FAQ](https://www.statshunters.com/faq-2-not-all-my-activities-are-imported-or-they-are-incorrect) describes a gradual import, notifications for new activities and manual reloads for missed edits. The [sync display](https://www.statshunters.com/settings) lists server processing for tiles, statistics and badges. | No disclosed schedule for refetching old activities from Strava. |
| StatsHunters sends activities to the browser | The [public web client](https://www.statshunters.com/js/app.js?id=ef360f88937bc721d239) uses IndexedDB for a per-user activity cache. On one signed-in loading path it compares a local `last_cache_bust` value with a server-supplied value. A match tries the local copy. A mismatch or failed local read loads activity pages from StatsHunters. Track lines can load separately. | This comparison has no seven-day timer. A reload from StatsHunters tells us nothing about when its servers last contacted Strava. |
| The map and totals are calculated | The [precision FAQ](https://www.statshunters.com/faq-14-how-to-update-activity-precision-for-tiles/heatmap) says StatsHunters saves a simplified line and can fetch more GPS detail. The client's `totalStats` sums distance and elevation across filtered activities. | Some numbers can be calculated at viewing time. The site does not say how long it keeps the lines or visited tiles. |
| A user disconnects | The [live FAQ](https://www.statshunters.com/faq-11-how-can-i-delete-my-statshunters-account) says existing data remains after Strava revocation. The deletion message in the web client says the account is removed automatically. | The notices conflict. Neither establishes what the server actually removes or when. [Policy §§2.5 and 7.4](https://www.strava.com/legal/api_policy) address revocation separately from cache expiry. |

I checked the public pages and client on December 18, 2026 without signing in or calling private endpoints. The client build had SHA-256 prefix `ad31610e5f89716c`. The linked build may change.

### What Strava reportedly told the developer

The [September and November 2024 agreement comparison](https://www.diffchecker.com/QgHQWDNf/) shows that **the seven-day limit and broad analytics restrictions were already there**. In its [November 2024 explanation](https://press.strava.com/articles/updates-to-stravas-api-agreement), Strava focused on unexpected exposure to other people through feeds or heatmaps. It explicitly reassured developers of tools that help people understand their own performance.

On November 21 a [reader on DC Rainmaker](https://www.dcrainmaker.com/2024/11/stravas-changes-to-kill-off-apps.html/comment-page-2#comment-4532124) quoted a reply attributed to Strava support. A [December 12 forum post](https://www.podrozerowerowe.info/index.php?topic=22220.75) attributes it to StatsHunters creator Stan Ansems and includes Strava's invitation to submit specific features for review. The key line was **“No action is currently required.”** Both accounts point to one [club discussion](https://www.strava.com/clubs/334054/posts/33575213) behind a login. I could not verify the original comment or what Strava reviewed. Neither account describes approval to store tracks or tiles indefinitely.

The [June 2026 policy](https://www.strava.com/legal/api_policy) now explicitly covers outputs derived from Strava data in §5.4 and persistent indexes in §5.5. The grandfathering language in §3.3 concerns subscriptions. [Extended Access](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428) offers higher limits, support and eligibility for partner APIs. Neither provision grants a general retention exemption. [Agreement §14.7](https://www.strava.com/legal/api) requires an authorized written waiver. Continued operation alone cannot establish one.

### Can we reproduce the map under the public terms?

| Proposed design | Assessment |
| --- | --- |
| Open a ski day from 2019 today | The [activity list](https://developers.strava.com/docs/reference/#api-Activities-getLoggedInAthleteActivities) accepts historical date ranges. The seven days concern how long the fetched copy stays in a transient cache. The date of the outing does not start that clock. |
| Re-download every week or keep everything in the browser | A new fetch can support a fresh view. A scheduled refresh does not resolve §§5.5 and 5.7 if the product maintains a permanent, queryable geographic history. The policy gives no browser-storage exception. |
| Show a private heatmap, discarding it when the tab closes | This avoids a lasting map. §§5.4 and 5.7 raise a separate question about analysis and geographic aggregation even during the session. Strava's 2024 explanation supports asking about personal use. The current text gives no express exemption for this calculation. |
| Delete GPS points and save only tiles, run IDs or a resort and date | Those records still come from Strava when inferred from its tracks. A searchable season history is precisely the kind of reuse to clarify under §5.5. An independently entered visit has a different source. |

**The closest comparison is Wandrer.** [Wandrer reported](https://news.wandrer.earth/2024/12/09/strava-wandrer-changes.html) that Strava required it to hide road-level completion from other people even after matching GPS to OpenStreetMap and omitting the raw trace. Achievements could still appear. [VeloViewer reported](https://blog.veloviewer.com/update-on-strava-api-use-and-the-implications-for-veloviewer/) a different outcome for its sharing feature, with renewed consent. Those decisions concerned sharing. Separately, [Wandrer says](https://news.wandrer.earth/2025/01/23/wandrer-ridewithgps.html) it had to fetch raw GPS again to recompute matches. This is a real example of deleting the source points and still having restrictions on the result.

For ski-status, keep a private, on-demand trace as the proposed pilot. One trace is a design choice. Strava does not specify a one-track limit. Keep durable history on the independent file or Ride with GPS path while seeking [answers for each Strava feature](#what-the-site-could-offer-under-the-published-rules).

## Strava

### What the API can return

- Register one application. Link the [official Connect with Strava button](https://developers.strava.com/guidelines/) to `GET /oauth/authorize` and exchange the code at `POST /oauth/token`. Request `activity:read` for Everyone and Followers activities and activity webhooks. Offer `activity:read_all` as an additional opt-in for Only You. Check returned scopes and the authorized athlete ID even after success. Avoid write, private profile, gear and route permissions. [Authorization and token lifecycle](https://developers.strava.com/docs/authentication/)
- Call [`GET /athlete/activities`](https://developers.strava.com/docs/reference/#api-Activities-getLoggedInAthleteActivities) with epoch `after` and `before` bounds. Filter on the server by [`sport_type`](https://developers.strava.com/docs/reference/#api-models-SportType) for `AlpineSki`, `Snowboard`, `NordicSki` and `BackcountrySki`. Keep snowshoeing optional. Discard unrelated results. The time filter can return other sports too.
- Decode the selected activity's `map.summary_polyline` for a preview when present. [Activity detail](https://developers.strava.com/docs/reference/#api-Activities-getActivityById) can provide a more detailed line. [Activity streams](https://developers.strava.com/docs/reference/#api-Streams-getActivityStreams) can return ordered coordinates with `keys=latlng&key_by_type=true`. Time and altitude are additional streams. Request only what the approved view needs. A simplified line has no per-point clock. If GPS is missing, show **No track available**.
- Use string identifiers where available, including `id_str`. Hidden start times can appear as `00:00:01`. Do not treat that as a precise start. The [changelog](https://developers.strava.com/docs/changelog/) documents both behaviors.

**Hidden map endpoints may be visible.** The OAuth reference describes privacy-zone exclusions for ordinary activity read. [Strava's user-facing guidance](https://support.strava.com/en-us/articles/15401779-app-authorization-settings) warns that even ordinary read can include hidden portions.
Warn before connecting, test both scopes with deliberately masked activities and protect every point. Never assume the first or last coordinate is safe to share.

### What the site could offer under the published rules

The [API Agreement](https://www.strava.com/legal/api) incorporates the [API Policy](https://www.strava.com/legal/api_policy), effective June 1, 2026.
The following is a conservative design reading. Only Strava can confirm this particular use.

| Decision | Basis and consequence |
| --- | --- |
| Limit the pilot to one selected trace, visible only to its owner during an active session. | §§2.3 and 6.1. Despite a capacity proviso in §6.1, §2.3 states the owner restriction without that qualifier. No shared links, group views, public tracks or anonymous aggregate layer. |
| Seek written guidance before combining sources or showing several Strava tracks together. | §§5.2–5.7 restrict competing products, analytics, combining customer data, geographic aggregation, AI use and persistent indexes, including derived data. [Strava already offers winter heatmaps](https://support.strava.com/en-us/articles/15402028-personal-heatmaps). Keep Strava outside the visit ledger, season totals, trail matching, cross-provider deduplication and heatmaps unless explicitly permitted. |
| Fetch on demand. Keep responses in working memory only for the pilot. | §§5.5 and 6.2–6.4 allow at most seven days of transient caching. An older activity can still be fetched on demand. Evict known unavailable resources immediately. Reflect deleted activities promptly and within 48 hours. A rolling refresh is no basis for a permanent archive. |
| Stop access and purge on disconnect. | §§2.5 and 7.4 require prompt deletion on request, revocation or account deletion, ordinarily within 30 days at the outside. Provide written confirmation. Resolve delivery after external revocation when no contact address exists. The shorter activity and cache deadlines still apply. |
| Prepare a real consent, support and privacy flow. | §§2, 6.5, 7–9 cover user access, support and Strava links, privacy disclosures including usage monitoring, processing partners, security and terms. §8.3 sets a 24-hour outer limit for notifying Strava of a relevant breach after discovery. Review before accepting real users. |

**Questions for Strava under Agreement §2.2** · [Developer contact](mailto:developers@strava.com)

1. Can an athlete view their own selected line over public ski terrain in an app that separately supports files and Ride with GPS? Does support for another tracker trigger §5.2 even in separate views?
2. Can the athlete overlay several uncombined tracks in one private session? Under §§5.4 and 5.7, can the app also compute and show an owner-only heatmap or visited trails if it discards all results when the view closes?
3. Under §§5.5 and 6.2, may we keep only a matched ski-area ID and date across seasons after deleting every coordinate and activity ID? Would that require separate written terms? How would we handle upstream edits and deletions?
4. Which identifiers and authorization records may be kept for reconnecting and revocation? How should deletion confirmation reach someone who revoked externally without providing email?

### Access, sync and scale

The [developer FAQ](https://communityhub.strava.com/developers-knowledge-base-14/strava-api-faq-12906) and [getting started guide](https://developers.strava.com/docs/getting-started/) require a Strava subscription to create a Standard app. The FAQ lists no additional Standard API fee. New apps start with the developer alone.

| Stage | Athlete capacity | Non-upload requests per app |
| --- | ---: | --- |
| New app | 1 | 100 per 15 minutes and 1,000 per day |
| Dashboard upgrade without review | 10 | 200 per 15 minutes and 2,000 per day |
| Reviewed Standard app | Up to 9,999 | Check the granted limits. Higher limits and capacity require review. |
| Extended access | Generally 10,000 or more | Individually approved |

Reviewers ask for screenshots of the connect button and every display of Strava data. Approval is discretionary. Budget against both overall and read headers, slow down on HTTP 429 and reserve room for active users. [Rate limits and review](https://developers.strava.com/docs/rate-limits/)

**Example workload.** Suppose a chosen period contains 1,200 activities across all sports, 60 of them skiing. At 200 per page, six full pages plus the terminal empty page cost seven reads. One detailed stream request brings that to eight. Fetching all 60 would cost 67 per person, or 670 reads for ten skiers, spanning at least four upgraded quota windows. Real pages can be short. [Pagination rules](https://developers.strava.com/docs/) · This is request arithmetic, excluding retries and authentication.

Use six-hour access tokens. If continuity is approved, serialize refreshes per connection and atomically replace the prior refresh token with the latest one. Use bearer headers and [`POST /oauth/revoke`](https://developers.strava.com/docs/authentication/) on disconnect.
Keep the API host configurable. The [changelog](https://developers.strava.com/docs/changelog/) gives January 4, 2027 for `api-v3.strava.com`. The [migration announcement](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428) gives a June 1, 2027 deadline but spells the host differently. Verify before switching.

[Strava requires deauthorization webhooks](https://developers.strava.com/docs/getting-started/). One [subscription](https://developers.strava.com/docs/webhooks/) serves the app. Verify the subscription challenge, acknowledge events with HTTP 200 within two seconds and handle repeats. The docs describe up to three delivery attempts. Treat each event as a signal to invalidate or check the owner's current access. Only some edits produce events. With ordinary read, changing to Only You can generate a delete. Expire stale views even when no event arrives.

Use **View on Strava** for activity links and follow the [brand rules](https://developers.strava.com/guidelines/). Policy §4.4 also requires [Garmin credit](https://developer.garmin.com/downloads/brand/Garmin-Developer-API-Brand-Guidelines.pdf) for Garmin-sourced data, including the model when available. Put the credit by the activity heading.

## Ride with GPS

**Best first connection for a season map, provided the skier already records or syncs there.**
The [September 11, 2026 API terms](https://ridewithgps.com/api/v1/doc/getting_started/terms) allow individual, community and commercial projects with a registered client. There is no required paid plan, prior approval, fixed request limit or connected-user cap. Traffic can still be throttled. User authorization governs how data is collected, stored, used and deleted.

**The consent tradeoff matters.** [OAuth](https://ridewithgps.com/api/v1/doc/getting_started/authentication) describes a read-and-modify grant. Its example returns a bearer token, `scope: user` and `user_id`. It shows no narrower read grant, expiry or refresh flow. Confirm these and the return of OAuth `state` with the provider before relying on them. Explain the actual permission before redirecting. Restrict the app to an allowlist of read endpoints plus authorization and revocation. If the user declines, keep file import available.

### First visit

1. Redirect to `/oauth/authorize`, exchange the grant at `POST /oauth/token.json` on the server and verify the account with [`/api/v1/users/current.json`](https://ridewithgps.com/api/v1/doc/endpoints/users).
2. Page through [`GET /api/v1/trips.json`](https://ridewithgps.com/api/v1/doc/endpoints/trips) for recorded trips. Skip planned routes, stationary sessions and other people's pins. Pages accept 20–200 items. Use the trip's date, time zone, bounding box and activity type to narrow candidates before fetching lines. The documented list filters omit sport and date. Only return needed fields to the browser.
3. Use [trip activity types](https://ridewithgps.com/api/v1/doc/reference/activity_types) `snow:alpine_skiing`, `snow:cross_country_skiing` and `snow:snowboarding`. Offer `snow:generic` and unknowns for manual review. Keep snowshoeing separate. FIT sport and sub-sport can help identify touring. Check what devices actually send.
4. Fetch `/api/v1/trips/{id}/polyline.json` for a simplified preview. Decode `polyline.data` at precision 5 when present. For the selected day, use `/api/v1/trips/{id}.json` and [track points](https://ridewithgps.com/api/v1/doc/reference/track_points). Here `x` is longitude, `y` latitude, `e` elevation in meters and `t` epoch seconds. Respect excluded points. Discard sensor fields such as heart rate. The [trip reference](https://ridewithgps.com/api/v1/doc/endpoints/trips) warns owners can receive points inside privacy zones.

For example, 1,200 trips at a full 200 per page would take six list requests using the pagination metadata, plus one detail request for a selected day if we skip the optional preview. List responses include bounds, so we can avoid a geometry call per activity. For a one-time view, revoke the grant and clear the session on exit or expiry. Handle external revocation even during a short session.

### If the skier opts into ongoing sync

- Configure **Sync trips** and **Revoked authorizations**. Use the [sync endpoint](https://ridewithgps.com/api/v1/doc/endpoints/sync) with `assets=trips`. Its documented full-library baseline is `since=1970-01-01`. The feed contains changes and IDs. Use list metadata to narrow detail requests and reconcile changes during the initial import. A change time differs from the date someone skied.
- Apply only owned trip creates, updates and deletes. Ignore collection additions and removals. Save `meta.rwgps_datetime` only after all changes are safely applied. Repeating a batch must give the same result. Refresh the cursor on webhook delivery, on reconnect and periodically to catch missed updates.
- Verify [webhooks](https://ridewithgps.com/api/v1/doc/getting_started/webhooks) using HMAC-SHA256 over the raw body with the **API secret**, which differs from the OAuth secret. Accept batches, queue work durably and return HTTP 200 within **one second**. There are no delivery retries. Keep the receiver small and monitor missed events. A cursor repairs trip changes, but a revoked token cannot fetch that feed. Check grant health independently and fail closed.
- When the provider reports `authorization/deleted`, stop jobs and delete that connection's data. An in-app disconnect should call `POST /oauth/revoke.json` and perform the same cleanup directly. Revoking our own token sends no callback. [Revocation behavior](https://ridewithgps.com/api/v1/doc/getting_started/webhooks)

Verify the broad grant, callback protection, token lifetime, handling of redacted coordinates and rights for long-lived derived visits with [Ride with GPS](mailto:developers@ridewithgps.com). A useful pilot would include a native activity and a watch import. [Garmin Connect sync](https://support.ridewithgps.com/hc/en-us/articles/12212873378075-Garmin-Connect) offers future activities and an optional preceding 30 days. Test whether skiing, lift segments and sport labels survive that path before recommending it to a Garmin owner.

## Other trackers

| Source | How a skier could get a line onto this map | Where it fits |
| --- | --- | --- |
| **Slopes** | Export a recording from the Logbook. [iOS](https://slopes.helpscoutdocs.com/article/13-can-i-export-my-data) offers GPX with lifts and runs, an all-day track or raw GPS. [Android](https://slopes.helpscoutdocs.com/article/89-can-i-export-my-data-android) also offers GPX. [Strava sync](https://slopes.helpscoutdocs.com/article/42-connect-to-strava) sends future recordings. | First ski-specific file test. Compare the three exports of one day. No public third-party read API was established in this review. A Strava copy inherits Strava API constraints when fetched there. |
| **Garmin Connect** | [Export original FIT or GPX](https://support.garmin.com/en-US/?faq=W1TvTPW8JZ6LfJSfK512Q8). [Personal access](https://developer.garmin.com/gc-developer-program/overview/) allows pulling one's own data. For users connecting to a site, [apply for business access](https://developer.garmin.com/gc-developer-program/enterprise/program-faq/) with OAuth 2.0. | Starter offers limited users, push delivery and no historical backfill. [Activity API](https://developer.garmin.com/gc-developer-program/enterprise/activity-api/) includes JSON and FIT. Historical requests need Enterprise. Confirm capacity, terms and pricing. Never ask users to paste personal keys. |
| **Polar Flow** | [AccessLink Dynamic API v4](https://www.polar.com/polar-api-v4/) offers OAuth `training_sessions:read` and `GET /v4/data/training-sessions/list`. Query up to 90 days without features, then one day at a time with `routes` and optionally `pause-times` or `laps`. | Promising smaller web pilot. Test oldest available history. The 90 days is a request window. The [v3 exercise feed](https://www.polar.com/accesslink-api/) instead documents the last 30 days of uploads after registration. |
| **Suunto** | [Workout GPX or FIT](https://www.suunto.com/Support/faq-articles/suunto-app/what-type-of-files-can-i-export-from-the-suunto-app/). The [partner API](https://apizone.suunto.com/faq) can expose GPS workouts and [webhooks](https://apizone.suunto.com/webhooks). | Organizations must apply and sign an agreement. The FAQ excludes personal use of that API. Start with files. |
| **COROS** | [Export FIT](https://support.coros.com/hc/en-us/articles/10517791736340-Activities). The [Partner API](https://support.coros.com/hc/en-us/articles/53181766856724-Partner-API-Access) provides OAuth, workout push and FIT details. | The program asks for a registered company and an established user base. Defer direct access. |
| **Apple Watch / Apple Health** | A native app can query [HealthKit workout routes](https://developer.apple.com/documentation/healthkit/hkworkoutroute) if recorded and authorized. For a web-only product, [HealthFit](https://apps.apple.com/us/app/healthfit/id1202650514) offers GPX and FIT export. | Support an individual workout file. Avoid asking for a complete health archive. Signing in with Apple alone cannot read HealthKit routes. |
| **Android Health Connect** | An Android app can request [exercise routes](https://developer.android.com/health-and-fitness/health-connect/features/exercise-routes). Other apps' routes require foreground handling even with ongoing access. | A native companion or file export. This device store offers a different integration from Google's cloud service. |
| **Fitbit / Pixel via Google Health** | [Google Health API](https://developers.google.com/health/about) replaced the Fitbit Web API, which shut down November 2, 2026. Check `hasGps` and use [`exportExerciseTcx?alt=media`](https://developers.google.com/health/data-types/workouts) with activity and location read permissions. | Viable web integration subject to restricted-scope review. Handle a missing location grant separately from a missing activity. |
| **Ski Tracks and Skiline** | [Ski Tracks backup](https://getslopes.com/import/skitracks) can go through Slopes on iOS. Test a GPX export before promising direct support for proprietary backups. [Skiline](https://help.skiline.cc/en/support/solutions/articles/29000051477-what-is-skiline-and-how-does-it-work-) reports pass-linked lift usage at participating resorts. | Ski Tracks is a file compatibility test. Lift scans could help check visits with permission but cannot reconstruct a GPS path down the hill. |

For a Strava user who wants to open a file, [Strava provides individual GPX, TCX and original exports](https://support.strava.com/en-us/articles/15401919-how-do-i-export-my-strava-data).
Prefer the original recording from the device or recording app. Keep a file deliberately selected by its owner separate from anything accessed through an API. Do not relabel API results as file imports or assume a user export grants redistribution rights.

## How this fits rsmb.tv

### Follow one skier through the map

A skier opens Heavenly in 3D, taps **My tracks**, then **Open recording**. They choose a GPX and see the local ski date, two separate plotted segments and an optional **Fit track** action. They can hide the trace to check a trail name, restore the mountain camera or remove the recording. With permission to retain a file, **Save on this device** and **Mark Heavenly visited** are separate choices. A skier can keep a visit without keeping precise coordinates.

Use the [three existing scales](2026-12-18-ski-status-map-views.md). For eligible history, show visited destinations at continental scale, ski days by area at regional scale and the chosen day's line in mountain view. Preserve the trip-planning date, pass filters, shortlist and comparison. A recording from last winter says nothing about today's lift operations.

### First version without a backend

The sibling [route2gpx project](https://github.com/robert-bryson/route2gpx) already does most of the file work. I inspected revision `259b409`. Its [importer](https://github.com/robert-bryson/route2gpx/blob/259b4091d7f64049c45657a46fae20086a7a24f2/gps-import.js) and [worker](https://github.com/robert-bryson/route2gpx/blob/259b4091d7f64049c45657a46fae20086a7a24f2/import-worker.js) support GPX, FIT, TCX, KML, GeoJSON and gzip.
Extract a tested reader with the [MIT notice](https://github.com/robert-bryson/route2gpx/blob/259b4091d7f64049c45657a46fae20086a7a24f2/LICENSE) and load it only on demand. Avoid feeding private uploads through the site's [public trip asset builder](../../scripts/prepare-trip-assets.js).

**Local check.** I bundled the sibling readers with the site's [local ski date helper](../../src/features/ski-status/localSkiDate.ts) and fed them synthetic four-point GPX and TCX examples. Both kept two segments, a missing elevation and a missing time. The first timestamp, December 19 at 00:01 UTC, landed on December 18 in [Heavenly's time zone](../../projects/ski-status/data/locations.json). Both measured **222 m** across the recorded segments. Flattening the pause invented a connection and raised the total to **1,720 m**. These checks exercised parsing and conversion, without a browser or a real tracker account.

Three changes are important for skiing.

1. **Keep the recording type.** A separate GPX plan with only `rte` points also parsed successfully. The [XML reader](https://github.com/robert-bryson/route2gpx/blob/259b4091d7f64049c45657a46fae20086a7a24f2/xml-import.js) accepts routes and tracks, and TCX courses and activities. Carry that distinction through. Treat ambiguous files as view-only until confirmed. Extend the [FIT reader](https://github.com/robert-bryson/route2gpx/blob/259b4091d7f64049c45657a46fae20086a7a24f2/parsers.js) to preserve session sport, laps and timer events alongside position records. [Garmin FIT activity structure](https://developer.garmin.com/fit/articles/file-types/activity.html)
2. **Keep gaps and missing values.** Validate ranges, split discontinuities, preserve [GPX segments](https://www.topografix.com/gpx/1/1/) and skip invalid stretches. Never fabricate times or fill a gap with a lift ride. The [sibling point format](https://github.com/robert-bryson/route2gpx/blob/259b4091d7f64049c45657a46fae20086a7a24f2/track-data.js) uses latitude first. Convert exactly once to [GeoJSON longitude first](https://www.rfc-editor.org/rfc/rfc7946.html#section-3.1.1). Store times separately from map properties.
3. **Bound work on a phone.** Parse in a cancellable worker with limits on bytes, expanded size, points and nesting. Accept individual recordings first. Test original device files and corrupted inputs before enabling ZIP or large batches. Six hours at one sample per second gives 21,600 points. Thirty such days give 648,000 points before rendering. Use simplified copies for display and full samples only where needed. [MapLibre performance guide](https://maplibre.org/maplibre-gl-js/docs/guides/large-data/)

In [SkiStatusMap](../../src/features/ski-status/SkiStatusMap.tsx), follow [the driving overlay's lifecycle](../../src/features/ski-status/drivingMapLayers.ts). Add one in-memory [GeoJSON source and line layers](https://maplibre.org/maplibre-gl-js/docs/examples/add-a-geojson-line/) with a contrasting outline. Use separate lines for breaks. Keep closures, selected features and labels legible. Restore visible tracks after a style reload. Remove layers before their source on clear, logout or revocation. Provide the same day selection, visibility and removal controls in a keyboard-accessible list.

### Where privacy can leak

**The camera is the easy detail to miss.** [SkiStatus.tsx](../../src/pages/SkiStatus.tsx) writes the camera into the URL after movement. Its `getShareUrl` copies search parameters and reads the current camera again. Even a URL with no activity ID could reveal a private starting point.

- Keep the last public view separate. While a private trace controls the camera, suppress URL and map-area writes, including through **Update area**, Back and Forward. Build shared links from the saved public view with an allowlist. Preview what will be shared. On exit, restore that view. Never include track-based filters or their results in [the public CSV](../../src/features/ski-status/skiCsv.ts).
- Keep coordinates, titles, file names, tokens and identifiers out of [analytics](../../src/utils/analytics.ts), error bodies and logs. Use a callback outside the SPA, redirect to a clean URL, and exclude query strings from request logging. Send `Cache-Control: private, no-store` on private responses.
- Local rendering can keep the file and line on-device. [Tile and imagery services](../../customHttp.yml) can still infer the area viewed from requests. Explain this before fitting a track. Avoid sending points to geocoders, remote matchers or analytics. Never promise a completely offline map.
- Default to memory. For explicitly saved files, use IndexedDB with a clear-device action and separate, optional backups. Explain shared-browser access and [possible eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Keep connected and especially revocable data out of permanent local backups.

### Smallest private service for connections

The [Amplify app](../../infra/main.tf) serves static pages and rewrites unknown paths to the SPA. The [conditions collector](../../infra/ski-collector.tf) and [data distribution](../../infra/temperature-data.tf) serve different purposes. Keep activity data out of their buckets, manifests, scheduled publication and public PMTiles.

One AWS design would add a dedicated API Gateway and Lambda service at a proposed `tracks.rsmb.tv`. Give it separate credentials, permissions and storage. Add only that origin to [`connect-src`](../../customHttp.yml). Allow credentialed requests from the exact production origin and isolate preview credentials. [API Gateway CORS](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-cors.html)

| Boundary | Proposed behavior |
| --- | --- |
| Connect and callback | Bind single-use `state` to the initiating browser and provider, use distinct registered callbacks and add PKCE with S256 where supported. Reject replay, provider mismatch and arbitrary return URLs. Verify equivalent protection before enabling a provider if `state` is unavailable. [OAuth security practice](https://www.rfc-editor.org/rfc/rfc9700.html) |
| Session and reads | Rotate an opaque host-only `Secure`, `HttpOnly`, `SameSite=Lax` cookie after authorization. Check origin and CSRF tokens for changes. Resolve the owner from the session on every request. A guessed activity ID must never be sufficient. [Session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) |
| Secrets and activity data | Keep client secrets in a server secret store and encrypt tokens per connection. [Vite client variables are public](https://vite.dev/guide/env-and-mode). For the picker, return just display metadata and the selected shape. Do not expose a generic provider proxy. Prefer no server geometry storage in the pilot. |
| Ongoing sync | Only for authorized sources. Keep connection ID, owner, source ID, grant, cursor and revision. Queue only an internal reference. Handle [duplicate queue deliveries](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) and check the current grant revision again before saving a result. |
| Sign out, disconnect and erase | Signing out ends this browser session. Disconnect stops sync, revokes access and removes source records, dependent matches and copies. Invalidate other sessions and old queued work. Purge explicitly, verify cleanup including backups, then confirm. [DynamoDB TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html) can lag by days. |

## What the terrain can tell us

**A line is straightforward to show. An accurate log of named trails needs more evidence.**
The [catalog](../../projects/ski-status/data/areas.json) contains 598 destinations. The [terrain index](../../projects/ski-status/data/resort-terrain.json) and [mountain summaries](../../projects/ski-status/data/resort-mountains.json) cover the same 585. The remaining 13 still need a way to record visits manually.

| Working tree measurement | Implication |
| --- | --- |
| 535 areas have lift paths, 512 have named downhill paths and 511 have both. | Use the existing paths to explore the idea. Keep manual visits and plain track viewing available everywhere. |
| The summaries contain 26,811 descent entries and 6,802 lift entries. Of those lifts, 411 have no name. | Entries are per area. They cannot be treated as counts of distinct physical trails or lifts. |
| Exactly 658 distinct descent paths and 344 lift paths appear under multiple area IDs, even comparing full point sequences. Cervino and Zermatt alone share 133 descent paths. | A track can fit several catalog entries perfectly. Ask which area was visited. Never award all matching resorts by default. |

The [terrain importer](../../projects/ski-status/scripts/build-resort-terrain.py) uses a convex hull to frame the camera and keeps only the longest eligible downhill section per qualifying name for motion. The outline is a camera aid. The [mountain network](../../src/features/ski-status/mountainNetwork.ts) omits many sections that appear in the tiles. For accurate matching, produce separate, versioned per-area linework during the terrain build, retaining source IDs, direction where known, elevations, owners, use and connections. Keep it independent of zoom, visible tiles, map filters and today's closures. Keep public terrain and private matches separate and honor [OpenSkiData licensing and attribution](https://www.openskidata.org/#license).

### How often is another line close by?

I sampled the existing named descents every 25 m, starting 12.5 m along each path. For each sample I checked the distance to the closest differently named descent and to the closest lift at that same area. The points were **exactly on the mapped lines**, before adding GPS drift.

| Search radius | Another named descent | Lift | Either, counting overlaps once |
| --- | ---: | ---: | ---: |
| 10 m | 7.19% | 4.77% | 11.45% |
| 20 m | 15.08% | 10.48% | **23.13%** |
| 30 m | 22.67% | 15.71% | 33.09% |

At 20 m that is 168,391 of 727,904 points. Heavenly had 751 of 3,333 (22.53%), Lake Louise 826 of 3,900 (21.18%) and Whistler Blackcomb 3,348 of 10,745 (31.16%).
These figures measure proximity. They do not estimate a GPS error rate, skier behavior or matching accuracy. Longer descents and terrain repeated under multiple areas contribute more samples. Only paths in the summaries were tested.

<details>
<summary>Reproduce the terrain check with Python 3 from the repository root</summary>

The December 18 input SHA-256 prefixes were `6ce9f0360970` for areas, `0e0cca9e7e73` for the terrain index and `54f16b98c28c` for mountain summaries.
The calculation uses a local approximation of meters per degree at the first outline vertex. Complex numbers represent planar x and y. The 60 m grid limits the number of nearby segments tested.

```python
from collections import Counter, defaultdict
from math import cos, radians, floor
import json

with open("projects/ski-status/data/resort-mountains.json") as f:
    mountains = json.load(f)

def sample(mountain):
    lon, lat = mountain["outline"][0]
    def xy(p):
        return complex(((p[0]-lon+180) % 360 - 180)*cos(radians(lat)), p[1]-lat)*111195

    grid, points = defaultdict(list), []
    for kind in ("runs", "lifts"):
        for line in mountain.get(kind, []):
            path = list(map(xy, line["path"]))
            offset = 12.5
            for a, b in zip(path, path[1:]):
                step = b - a
                if not step:
                    continue
                def cells(u, v):
                    return range(floor((min(u,v)-30)/60), floor((max(u,v)+30)/60)+1)
                for i in cells(a.real, b.real):
                    for j in cells(a.imag, b.imag):
                        grid[i,j].append((kind, line["name"], a, step))
                if kind == "runs":
                    while offset < abs(step):
                        points.append((line["name"], a + step*offset/abs(step)))
                        offset += 25
                    offset -= abs(step)
    counts = Counter(samples=len(points))
    for name, p in points:
        nearest = {"runs": float("inf"), "lifts": float("inf")}
        for kind, other, a, step in grid[floor(p.real/60),floor(p.imag/60)]:
            if kind == "runs" and name == other:
                continue
            t = min(1, max(0, ((p-a)/step).real))
            nearest[kind] = min(nearest[kind], abs(p-a-step*t))
        for radius in (10,20,30):
            for kind, distance in nearest.items():
                counts[kind,radius] += distance <= radius
            counts["either",radius] += min(nearest.values()) <= radius
    return counts

print(sum((sample(m) for m in mountains.values() if m.get("runs")), Counter()))

for kind in ("runs", "lifts"):
    owners = defaultdict(set)
    for area, mountain in mountains.items():
        for line in mountain.get(kind, []):
            path = tuple(map(tuple, line["path"]))
            owners[min(path, path[::-1])].add(area)
    print(kind, sum(len(ids) > 1 for ids in owners.values()))
```

</details>

### From a recording to a visit

Apply the following only to files and sources that allow this processing. Keep original observations distinct from estimates and user corrections.

| Question | How to answer | When to leave it open |
| --- | --- | --- |
| Which area? | Narrow candidates using track bounds, then compare multiple continuous sections with nearby terrain. Offer the leading options and **None of these**. | Adjacent or shared resorts, driving past a base, backcountry access, a single point or a gap in coverage. |
| How many days? | Count distinct confirmed local dates for ski days and distinct `(areaId, localDate)` pairs for resort-days. Two files at Heavenly count once that day. A second confirmed resort that day adds a resort-day. | Preserve undated visits. Ask for a date when the zone or time is uncertain. Never use the browser zone or the planning date as evidence. [Project terms](../../projects/ski-status/GLOSSARY.md) |
| How far? | Keep device totals with labels. Separately sum distance inside continuous valid sections. Distinguish elapsed time, moving time, downhill distance and vertical loss. | A track can include lifts, walks and transfers. Suppress downhill totals without reliable segmentation. [Slopes documents distance differences across exports](https://slopes.helpscoutdocs.com/article/261-why-am-i-seeing-inaccurate-data-in-strava-android). |
| Which trails? | Separate descents, uphill travel, stops and unknown intervals using time, smoothed height and speed where available. Score sequences by distance, heading, sustained overlap and connected transitions. Preserve alternatives and allow corrections. | Crossings, flat connectors, gaps and parallel trails. Count laps and unique named trails separately. A descent may cross several trails. Use a separate model for Nordic and touring. |
| Which lift and how long? | Look for sustained travel along a cable between terminals with compatible timing and elevation. Keep ride time separate from a possible wait at the base. | Some watches omit lift intervals entirely. A stop can mean lunch, gear adjustment or a queue. Never turn a gap into a measured wait. [Garmin recording differences](https://slopes.helpscoutdocs.com/article/221-missing-lifts-heart-rate-data-garmin-android) · [Example device manual](https://www8.garmin.com/manuals/webhelp/GUID-0F89E6A5-EC1C-4382-964E-27DC4B5FC932/EN-US/GUID-07980301-DD2C-4E42-A815-05B30D995356.html) |

**Guard against duplicates.** Upsert by owner, provider and activity ID. For files, use a local content digest for exact repeats. Across eligible imports, compare time overlap, duration and path similarity. Offer a merge choice for a watch and phone recording of the same day. Keep independent laps separate. Recompute summaries after edits or deletes and remove dependent visits when their only authorized evidence disappears. Preserve independently entered manual visits.

For an eventual personal heatmap, count distinct days crossing each small cell or trail section, once per day. This answers “where do I ski repeatedly?” without letting high sampling rates or a long stop dominate. Offer **Hide lifts** only where lift detection has been validated. Keep this layer private.

## What to test first

| Order | Test | Evidence needed to proceed |
| --- | --- | --- |
| 1 · Local overlay | One Slopes day in multiple GPX modes, a continuous Garmin FIT, a downhill-only recording, a route-only file, a missing-GPS record and a corrupted file. | Preserve gaps and local dates. Confirm 2D/3D alignment, style recovery, keyboard access and memory on a phone. A plan never creates a visit. No upload of track points. |
| 2 · Privacy | Fit a synthetic track beginning away from a resort. Copy the address and share link, use map-area search, change view, go Back, export CSV and inspect network requests. | A clean browser sees only the original public view. No private center, day, selection, activity details or visit-filtered subset appears. Review tile requests separately. |
| 3 · Ride with GPS pilot | Use a test account with known snow trips. Check actual grant, callback protection, history coverage, private zones, edits, missed webhooks, external revocation and reconnect. | Reconcile a missed event exactly once. With two test users, prove a copied ID cannot read someone else's recording. A delayed job cannot restore erased data. |
| 4 · Strava feasibility | Resolve policy questions in parallel. If confirmed, start with the developer's own account. Exercise partial consent, masked data, missing geometry, token rotation, privacy changes, HTTP 429 and deauthorization. | Confirm the allowed display and retention in writing before expanding features. Demonstrate deletion and prepare review screenshots before going beyond ten athletes. |
| 5 · Matching study | Collect consented, labeled days across dense, sparse, shared and Nordic terrain, including days with no lift samples. Reserve whole resorts and devices for evaluation. | Report precision, recall and abstentions separately for resort, trail and lift. For ride and wait estimates, compare independently observed times and report median and 90th percentile absolute errors plus the share of intervals measurable. Keep queue estimates out of the product until validated. |

This review used public documentation, local source and terrain data, and synthetic parser inputs. No user accounts were connected, no provider credentials were issued and no production changes were made. Real export behavior, approval decisions, phone performance and matching accuracy remain unverified.
