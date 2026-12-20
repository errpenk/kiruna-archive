# URL conventions

`src/site/support/routes.ts` owns parsing and formatting. Server redirects and the GitHub Pages build reuse those rules through `lib/route-state.mts`. Build links from route state, rather than concatenating an event ID into a new URL pattern.

## Canonical routes

| View | Path |
| --- | --- |
| Home | `/` |
| Map | `/map` |
| Map event | `/map/event/8` |
| Map calendar/filter/detail | `/map?view=calendar&type=urban&details=1` |
| Inside Time overview | `/time/inside/overview` |
| Inside Time year | `/time/inside/year?year=2018&event=10` |
| Inside Time calendar blocks | `/time/inside/calendar1` through the final data-derived block |
| Outside Time overview | `/time/outside/overview?year=2004&event=4` |
| Outside cards | `/time/outside/cards?event=4` |
| Gallery | `/gallery` |
| Gallery record | `/gallery/inside/8` or `/gallery/outside/4` |
| Discourse | `/discourse/x/posts`, `/discourse/x/replies`, `/discourse/reddit/posts`, `/discourse/reddit/replies` |
| Discourse comparison | `/discourse/reddit/replies?compare=keywords` |
| Chat | `/chat` |
| Workplace | `/workplace` (legacy `/workspace` redirects here) on the application server, with an optional redirect from Pages |

The deployment base path is added automatically. GitHub Pages uses `/kiruna-archive/`; a root-hosted server uses `/`. Do not hard-code the GitHub project prefix into links or assets. Chat API paths resolve relative to the document base.

## Validation and compatibility

- Record IDs are positive safe integers. Zero, negative values, oversized numbers, and path fragments are rejected or normalized away.
- Supported filter values are explicit. Unknown parameters and default values are omitted from canonical URLs.
- Years must be within the archive range. Inside calendar blocks contain 35 years, starting at 1900; adding later data extends the final block count without changing existing block IDs.
- Legacy `/discourse`, `/time`, and `/time/inside` entry links normalize to their default views. `/time/inside/calendar?year=1970` normalizes to `/time/inside/calendar3`.
- The server redirects noncanonical supported routes with HTTP 308. Unknown API endpoints return JSON 404 responses; missing assets and unknown page paths are not served as JavaScript-shaped HTML.
- GitHub Pages receives generated `index.html` entry files for supported views and current record paths, so direct navigation can return HTTP 200 instead of depending on the 404 fallback. The host may first redirect a directory route to a trailing slash; the browser then restores the canonical path.
- `404.html` remains a compatibility fallback. Deleted records do not get newly generated entry pages. Never reuse their IDs.

## Build and preview GitHub Pages

```sh
npm run build:js
GITHUB_REPOSITORY=errpenk/kiruna-archive npm run build:pages
```

Set `WORKSPACE_ORIGIN` to the application server origin to include a workspace link and redirect. The output is `dist/`. `GITHUB_REPOSITORY` supplies the project prefix in GitHub Actions. Without it, a local build uses `/`, which can be previewed with:

```sh
npm run build:pages
python3 -m http.server 8080 --directory dist
```

`dist/`, generated JavaScript, and `public/index.html` are build output. They must not be edited or committed as data sources. Legacy `js/archive-data.js` and `js/outside-data.js` URLs remain generated compatibility assets for cached pages; current views load `js/generated/data.js`.
