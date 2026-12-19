# Maintenance review

## Scope and assumptions

The site is a curated archive with a static public frontend, an optional API, and local/repository-based data maintenance. The expected load is ordinary archive browsing and a small number of maintainers. This review traced data through Map, Time, Gallery, Discourse, Chat, builds, routes, and publication. It checked the source fragments, HTML entry points, stylesheet dependencies, API boundaries, tests, and existing data references.

The work prioritizes correct shared data and predictable maintenance. It retains the existing frontend and its device-specific map/timeline controls. It does not introduce a framework migration, database, admin login, or a new dependency.

## Fixed problems

| Problem and concrete effect | Change |
| --- | --- |
| Outside records used eight positional array entries, parsed differently by search, Gallery, the Outside view, and the server. Reordering a column could silently put an actor or ID into the wrong field. | Named JSON records, one validated normalization layer, and a shared generated browser payload. Active readers no longer decode raw tuples. |
| Event data and presentation code shared editable JavaScript files; the server executed those files to obtain data. | Three editable JSON files under `data/`. The chat index reads validated data directly. Compatibility JavaScript files are generated output only. |
| IDs could be reused after deleting the highest record, breaking the meaning of saved links and image names. | Per-collection `nextId`; maintenance commands allocate monotonically and reject ID changes. |
| Manual writes had no common validation or concurrency protection. Invalid dates, duplicate IDs, or a partial overwrite could damage the archive. | Full-collection validation, an exclusive file lock, and atomic replacement. Rejected edits leave the original JSON unchanged. |
| The comparison panel said X Replies were 33.7% positive, while its source chart contained 139 positive replies out of 733 (19.0%). It also labeled Reddit reply-count engagement as likes. | Comparisons use chart values directly, compute percentages, and label engagement units. Main-page sample totals and percentages are built from the same data. |
| The homepage claimed there were 12 archive events while the shared collection contained 34 records. Outside density years were fixed to 2004–2025. | Counts and year ranges follow the records; later Inside dates extend the timeline's upper bound while existing calendar blocks keep their IDs. |
| Editable titles, descriptions, tags, field names, and keyword text could be interpreted as HTML in several renderers, including hidden calendar and Outside-card views. | Shared HTML escaping at data text/attribute sinks. References are restricted to HTTP(S) URLs without credentials; unsupported web result schemes are filtered out. |
| URL parsing accepted zero/oversized IDs and formatting could emit an arbitrary value directly into a path. API-relative paths ignored the deployment prefix. | Positive safe-integer IDs, explicit route/filter values, canonical formatting, and API paths resolved against the document base. |
| GitHub Pages relied on a 404 fallback for direct route access. Unknown server API/asset paths could return the main HTML document. | Generated direct-entry HTML for supported views and current record paths; server canonical redirects, JSON API 404s, and real missing-path responses. |
| The AI prompt path called `needsFreshWebContext` without importing it. Historical 2024–2029 queries were also treated as current merely because of their year. | Correct import and a tested prompt-construction path; freshness depends on explicit wording rather than a hard-coded moving year range. |
| Browser and server duplicated weak-web query generation, relevance scoring, and news parsing. A partial server search failure retried both providers, wasting requests. | One server retrieval path, independent provider results via `Promise.allSettled`, and a small client adapter. The browser's third-party RSS conversion fallback was removed. DuckDuckGo targets are no longer decoded twice. |
| A disabled phone-only compose mode left unreachable JavaScript and stylesheet selectors. Temporary chat history also called an empty persistence function. | Removed the unreachable mode, 29 inactive selectors, no-op persistence calls, and unused helpers. Existing tablet/phone viewport handling remains. |
| Gallery category colors depended on an unexported `window.CC`, so every category fell back to the same tile color. | Use the Gallery's own category palette directly. |
| `.env.example` put an endpoint URL in the API-key field. | Empty optional key with an English explanation. |
| An isolated intro preview and a duplicate, unused SQL catalogue looked like additional active sources. | Removed those files. Original text catalogues and the diagram remain clearly labeled historical references. |

## Maintenance structure

- `lib/archive-data.mts` owns validation, date/record normalization, safe writes, derived charts, and computed page statistics.
- `scripts/data.mjs` provides English help and commands for Inside/Outside CRUD and full-dataset validation.
- `data/discourse.json` uses named word/count and sentiment fields. Presentation code retains styling; data values live in JSON.
- `src/index.html` is the main page template. Generated public HTML, scripts, and Pages output are ignored by Git.
- Browser, server, and Pages build share route rules rather than maintaining three URL patterns.
- The build checks each generated JavaScript bundle before publication.

The V3 build uses TypeScript, Node type definitions and Vite as development dependencies. Production JavaScript was reduced overall; record values were moved into JSON rather than deleted.

## Validation performed

- Automated tests cover invalid data and URLs, duplicate IDs, bad dates, atomic write failure, locking, CRUD, permanent IDs, dynamic ranges, API input errors, canonical routes, source locators, the consent-based external search flow, model prompt construction, and escaped map text.
- Migration comparison verified every original Inside/Outside record ID, title, description, date, location, and coordinate against the pre-migration data.
- Chromium and WebKit checks cover direct-entry routes for Map, Time, Gallery, Discourse, and Chat; computed Discourse values; source-card navigation; and existing external-search consent behavior.
- Browser tests with markup-like titles, descriptions, tags, and keywords check that these remain inert text, including embedded views.
- A browser replay of pre-migration cached HTML checks that current bundles still initialize Chat and Discourse through the generated legacy data URLs.
- The GitHub Pages build generates direct-entry pages with the project base path. The Netlify static/proxy build paths remain tested.

## Limits and retained decisions

- Archive historical accuracy and the underlying social datasets were not independently re-researched. Distinct cohorts or periods are not forced to have identical totals. Authored narrative needs human review when the research data changes.
- Real paid AI/provider calls and every third-party search-engine response were not tested. Local model input construction and fallback contracts are tested.
- Browser/device emulation and viewport regressions are checked; physical iPad/phone hardware calibration was not repeated. The existing map/timeline interaction parameters and most responsive presentation rules are retained.
- CLI writes are protected against other CLI writes. Editors modifying JSON manually at the same time must coordinate; Git review remains the recovery and collaboration mechanism.
- New Discourse chart slots still require matching markup and rendering configuration. No admin interface or general chart designer was requested.
- Cold offline loading of the complete website, CDN assets, and external map tiles is outside the archive-chat fallback. Consent-based Google search requires internet access.
- Legacy data-script URLs remain generated compatibility assets for cached pages. Historical catalogues and images retain their permanent identities.
