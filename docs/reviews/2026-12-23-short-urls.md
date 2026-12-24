# Short URLs for projects and posts

See the [implementation review](2026-12-23-implementation-review.md) for the result.
Use the [current routing instructions](../site-metadata.md#short-link-rules) for new links.

**Proposal for December 23, 2026.** Use `https://rsmb.tv/<slug>` as the address to share.
The slug is the short name of a project or article.
Let the short link open the existing destination. This preserves bookmarks and subscriptions, and lets the destination change later.

## What a visitor would see

| Address to share | Final browser address | What opens |
| --- | --- | --- |
| `rsmb.tv/flights?year=2025&airport=STL` | `www.rsmb.tv/projects/flights/map?year=2025&airport=STL` | The filtered globe |
| `rsmb.tv/bookend` | `bookend.rsmb.tv/` | The independent app |
| `rsmb.tv/parc` | `www.rsmb.tv/projects/parc` | The command-line tool's page |
| `rsmb.tv/boise-2024` | `www.rsmb.tv/trips/boise-2024` | The published trip |
| `rsmb.tv/field-notes#gear` | `www.rsmb.tv/blog/field-notes#gear` | A hypothetical article at its Gear heading |

Keep `/projects/flights` and `/projects/bookend` for descriptions, screenshots and release notes.
Keep project cards linked to descriptions. Link **Open map** and **Live demo** directly to their destinations.
Use short addresses for **Share** and **Copy link**.

[Bookend](https://bookend.rsmb.tv/) already has its own hostname, certificate, CloudFront distribution, sign-in origin and media paths.
Its [infrastructure](https://github.com/robert-bryson/bookend/blob/main/infra/main.tf) and [Next.js configuration](https://github.com/robert-bryson/bookend/blob/main/next.config.ts) use that hostname.
A redirect keeps those settings intact. Hosting Bookend under a path would also require changes to its asset, API and sign-in paths.
Keep deep links such as `bookend.rsmb.tv/demo` on the app's host. Only the project entry needs a shortcut.

## What works today

I checked public HTTP responses and the [live sitemap](https://www.rsmb.tv/sitemap.xml) on December 23.
The [deployed revision](https://www.rsmb.tv/deployment.json) was `e97a43b4`. The checkout includes one additional project, ski-status.

* [CloudFront](../../infra/main.tf) sends the bare domain to `www.rsmb.tv` with HTTP 301. The Flights request retained both filter values.
* `/flights`, `/bookend` and `/boise-2024` then returned HTTP 200 with the homepage title and canonical URL.
  [React Router](../../src/App.tsx) matches its catch-all page for all three paths.
* All 12 live project destinations and four trip destinations returned HTTP 200.
  The [Pins map](https://www.rsmb.tv/projects/pins-of-inaccessibility/map) and its overview returned homepage metadata.
  Their explicit `.html` files returned Pins metadata, including the [map HTML](https://www.rsmb.tv/projects/pins-of-inaccessibility/map.html).
  Check the deployed rewrites and cache before launch. The responses alone cannot identify the cause.
* None of the 13 project names conflict with the four published trip slugs or the current site and asset names.
  The live sitemap contained four trips and no ordinary articles. The local generated registry had only three published trips.
  Validate the actual import on every production build.

## How new links would work

Make the [project registry](../../src/content/projects.ts) the only place to choose a project destination.
Use `demoUrl` when present. Otherwise use `/projects/<slug>`.
Check the destination itself because the Maps category includes both local and independent apps.

| Rule | Projects in this checkout |
| --- | --- |
| Open the local map | `flights`, `adv-atlas`, `pins-of-inaccessibility`, `temperature-records`, `tornado-tracks`, `ski-status` |
| Redirect to the public app | `bookend`, `route2gpx`, `through-routes` |
| Open the project description | `aborg`, `anki-artisan`, `parc`, `status-dashboard` |

For a new app with its own domain, use its existing public HTTPS URL.
Only register projects intended for public use. A repository alone should never create a public route.
These shortcuts need no new DNS records or certificates. A new subdomain needs both from the team hosting that app.

For writing and trips, fill in the Sheet's `slug` column before publication.
The [importer](../../scripts/sync-blogs.js) currently derives a missing slug from the title. A later title edit can change that link.
Keep the slug fixed. Use the published row's `format` to select `/trips/<slug>` or `/blog/<slug>`.
Keep drafts on preview routes and exclude them from public shortcuts.

### Protect existing names

* Validate one shared set of names during the build. Use lowercase letters, digits and single hyphens.
* Reserve the first path segment of [site pages](../../src/content/sitePages.json), [legacy paths](../../src/content/siteAliases.json) and public assets.
  Include `index`, `404`, `assets` and `api`. This protects `/about`, `/posts`, `/projects`, `/blog`, `/trips` and data directories.
* Fail the build on a collision and identify both owners. For a post about Flights, use `building-flights` if `flights` already opens the globe.
* Keep previous names in a small alias or retirement list. Never assign an old link to unrelated content.
* Accept only known local pages or reviewed HTTPS destinations. Reject loops, credentials and targets supplied by request parameters.

## Implementation plan

### 1. Give projects HTTP redirects

Generate a small, sorted JSON file from the project registry for Terraform.
Commit it with project changes. Have CI compare it with a fresh export.
Apply Terraform when a project name or destination changes. A site build alone cannot update these redirects.
Keep it separate from `siteAliases.json`. The [HTML generator](../../scripts/trip-content-plugin.ts) expects every alias there to describe a local static page.

In [infra/main.tf](../../infra/main.tf), use the same file in two places.

1. Match project names in the CloudFront function before its general redirect to `www`.
   Send local links straight to the final `www` path and independent apps straight to their host.
2. Add exact Amplify Hosting redirects for the same paths on `www` and preview.
   Use relative destinations for local pages so a preview stays on its branch.
   Place the rules before the general application fallback.

Handle both `/flights` and `/flights/`. Start with 302 and a short cache lifetime while destinations can change.
Keep the existing 301 for other bare-domain paths. Reserve permanent redirects for settled moves.
Preserve repeated query values. Leave fragments out of redirect targets so browsers can carry them through.
[Amplify Hosting documents rule order and query forwarding](https://docs.aws.amazon.com/amplify/hosting/userguide/redirects.html).

### 2. Generate article shortcuts with the content

The Google import runs during the site build. Terraform cannot rely on the ignored `posts.json` in a clean checkout.
Use the [published registry](../../scripts/post-registry.ts) and the existing article HTML in the [Vite plugin](../../scripts/trip-content-plugin.ts).
Emit `<slug>.html` and `<slug>/index.html` with the article's own title, image, canonical URL and structured data.
Keep both existing collection variants.

Narrow the general Amplify rewrite to let single-segment slugs, with or without a trailing slash, reach native file lookup.
Preserve the explicit page rules, collection rules, asset exclusions and final missing-file handler.
Check [Amplify's clean URL behavior](https://docs.aws.amazon.com/amplify/hosting/userguide/redirect-rewrite-examples.html) on the hosted preview.

In [App.tsx](../../src/App.tsx), resolve only registered names after path normalization.
For a known article, replace the current history entry with its collection URL. Preserve query, fragment and router state.
This is an HTTP 200 with article metadata followed by browser navigation. It needs no Terraform change per post.
Unknown names must still show the missing page. Keep the existing `noindex` behavior.
The current `404-200` fallback can return HTTP 200 for these requests. Check the rendered page as well as the status.
Use the same lookup for local development, Vite preview and client navigation.
For local project links, use the same history replacement. For external apps, navigate to the registered HTTPS URL.

### 3. Make sharing consistent

Add a shared URL builder and call it after each map prepares its current view.
[Flights](../../src/features/flights/components/FlightsMap.tsx) currently copies `window.location.href`.
Keep filters, camera values and heading links. Shorten only the registered destination, so a map link cannot replace a description or trends link.
Add **Copy link** to [articles](../../src/pages/BlogPost.tsx) and trip reports. Keep preview links on the preview host.
Resolve local aliases in [prefetch](../../src/navigation/prefetchTargets.ts) and [analytics](../../src/utils/analytics.ts) to avoid duplicate loads and false 404 reports.

### 4. Keep one preferred URL per page

Use only the destination in search, the sitemap and canonical tags.
There is a separate hostname mismatch today. [Page metadata](../../src/utils/siteMetadata.ts), [sitemap](../../scripts/generate-sitemap.js) and [feeds](../../scripts/feedMetadata.js) use `rsmb.tv`, which redirects to `www`.
Keep `rsmb.tv` for sharing. Align preferred URLs with the serving host, `www.rsmb.tv`, in a separate change.
Update Open Graph URLs, structured data, `index.html`, `robots.txt` and feed links together.
[Google recommends consistent canonical signals](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
Freeze existing [RSS GUIDs](../../scripts/generate-rss.js) and [JSON Feed IDs](../../scripts/generate-json-feed.js) before changing link generation. Otherwise readers may see old articles as new.

## When to keep the short address visible

For a local app that should stay at `www.rsmb.tv/flights`, make `/flights` its real page and redirect the old map path to it.
Remove the opposite shortcut first to prevent a loop.
The [layout](../../src/components/Layout/Layout.tsx) detects full-screen maps by the `/map` suffix.
[Metadata](../../src/utils/pageMetadata.ts) assumes that the project slug follows `/projects/`.
Replace those assumptions with explicit project and layout fields before moving a map.
Update page loaders, navigation, prefetch, map measurements, search, sitemap and release tests together.
Keeping the exact bare hostname visible would also require serving the site on `rsmb.tv`.
That migration affects CloudFront, DNS, analytics and map access rules. Allow cached redirects to expire before reversing their direction.

## Release checks

1. Test names against projects, live content and fixtures for writing, trips, drafts, collisions and unknown paths.
2. Check the [Terraform rules](../../infra/tests/page-rewrites.tftest.hcl). The [CI workflow](../../.github/workflows/ci.yml) validates Terraform but does not apply it.
   Check proposed project names against published articles before applying redirects. CI uses fixtures for its site build.
3. Coordinate the hosting update with the [preview release](../release-validation.md). Amplify rules affect production and preview together.
   Activate project redirects only after their destinations work. Redeploy after rule changes to refresh cached responses.
4. Extend the [hosted checks](../../scripts/validate-release-preview.js) to inspect redirects and initial HTML before JavaScript.
   Compare title, canonical URL and social image with the destination. Include both Pins URLs.
5. Verify a filtered globe, article heading, Back, reload, trailing slash and unknown slug in a browser.
   Recheck both public hostnames after deployment. The preview does not exercise the bare-domain CloudFront function.
6. Add the author steps to [project discovery](../project-discovery.md), [blog publication](../blog-publishing.md) and [site metadata](../site-metadata.md).
