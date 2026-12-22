# Kiruna Archive

Explore the relocation of Kiruna, Sweden, through maps, timelines, photographs and public discussions. Search the archive, follow a record back to its source or analyze a spreadsheet in Workplace. Chat supports [optional AI providers](docs/AI.md).

[Open the archive](https://kirunas.space/) · [Workplace](https://kirunas.space/workplace) · [GitHub Pages](https://errpenk.github.io/kiruna-archive/)

## Workplace

Use **Catalogue → Import** to open CSV and XLSX files on mobile or desktop. On the public site, imports stay in the current tab for the session. Only a [self-hosted Workplace](http://127.0.0.1:3000/workplace) with storage enabled saves records in SQLite. Only Name and Year are required. Rows with both coordinates appear on Inside Map and other rows without coordinates appear on Outside Map. Imports update local Chat and Time. See the [import guide](docs/RESEARCH.md#import-into-the-catalogue). Sentiment analysis uses the [Text Analysis Toolkit](https://github.com/errpenk/text-analysis-toolkit/tree/f3e76b7d18801df66c29e33fa253ce37e0c64275) package for offline translation and VADER scoring. The server downloads the model once during setup. Results are temporary.

## Choose a deployment

| Edition | Start | Includes |
| --- | --- | --- |
| Lite | Build with `npm ci && npm run build` and serve `public/` with static routing | Archive views and local search from generated JSON data |
| Standard | `docker compose up -d --build --wait` | Node.js, SQLite catalogue and optional AI chat |
| Research | `docker compose --profile research up -d --build --wait` | Standard plus local Python analysis for CSV and Excel |

Open [Workplace](http://127.0.0.1:3000/workplace) in either Docker edition. [Research guide](docs/RESEARCH.md) covers file limits, privacy and setup without Docker. Download results as JSON and CSV before leaving the page. Sentiment analysis does not save reports.

For [local analysis without Docker](docs/RESEARCH.md#run-without-docker), install the Python requirements in `research/.venv` and run `npm run start:research`.

## Start with Docker Compose

With Docker running, clone the repository and start the standard edition.

```sh
git clone https://github.com/errpenk/kiruna-archive.git
cd kiruna-archive
docker compose up -d --build --wait
```

Open [Kiruna Archive](http://127.0.0.1:3000/). The default setup is local to this computer and works without an API key. Stop it with `docker compose down`. See [Docker setup](docs/DOCKER.md) to change the port, use your own archive and media, or enable AI.

## Start locally with Node.js

Use Node.js 22.13+ (Node.js 24 recommended). Install development dependencies for local builds.

```sh
npm ci
npm test
npm start
```

Open `http://localhost:3000/`. No API key is required. To enable AI answers, copy `.env.example` to `.env` and follow [Choose the chat provider](docs/AI.md). Never commit `.env`.

### Development

Run `npm run dev` for the Express site with Vite watching the Vue components and TypeScript views. Refresh after a rebuild. Restart the dev command after changing server code, HTML or the list of entries. The default port is 3000. Use `PORT=3001 npm run dev` on macOS or Linux to run alongside Docker.

- `npm run typecheck` checks the TypeScript modules without writing files.
- `npm run build:code` compiles the server, checks Vue components and builds the browser scripts with Vite.
- `npm run build` also validates the archive and generates HTML, data scripts and the search index. The existing `npm run build:js` command still works.

The archive and Workplace use Vue 3 single-file components and TypeScript. Vite builds the six archive entries, shared Vue runtime and support modules. Existing HTML keeps the static text available to the chat index. Leaflet, Chart.js and the canvas controllers handle drawing, gestures and layout. All TypeScript projects use strict checking, including null checks. Site scripts also reject unused local variables and parameters. Use the helpers in `src/site/core/dom.ts` for required template elements and guard optional lookups before use. The Node build emits JavaScript next to the server and library sources.

The embedded Time and Outside documents load their own entry modules. Keep their IDs and cross-frame callbacks in sync with `src/site/browser.d.ts`. Scripts that set up global data, early page loading and routing must run in document order. Publish the HTML and all generated assets together. Serve over HTTP so that browsers can load the ES modules.

### Loading and previews

Time and its embedded Outside Map start on first use. Discourse loads its local Chart.js bundle, chart data renderers and lightbox on the first visit. Chat loads the local search index only when it needs archive excerpts. Keep the generated `assets/` directory and `archive-index.js` alongside the entry scripts when deploying. Production builds minify the six view scripts and combine adjacent local stylesheets in their original order. Run the build again after changing CSS. The Express server negotiates Brotli or gzip for compressible site assets.

Gallery tiles use small WebP previews. Opening an image still loads the original JPG. Static builds generate previews in `public/previews/` using Sharp. Compose creates them on demand inside the container. Keep Sharp’s optional platform packages when installing dependencies. Generated previews and `public/css/generated/` are ignored build output.

## Maintain data

**Node and Docker use SQLite as the primary archive.** A new database starts from `data/*.json`. Subsequent starts use that database, including existing imports. The commands below edit the seed for new installations and static builds. They leave initialized databases unchanged. Read [Data maintenance](docs/DATA.md) for field definitions, examples, image naming, validation, and safe updates.

The [SQLite schema diagram](diagram/inout_event_DB.png) shows how Inside and Outside records share `archive_records`. The `originals` view reads those records. The `catalogue` view also includes rows from `workplace_imports` when imports are enabled. Both views are temporary.

```sh
npm run data -- validate
npm run data -- list inside --query church
npm run data -- show outside 4
npm run data -- add inside --file /tmp/new-record.json
npm run data -- update outside 4 --file /tmp/changes.json
npm run data -- delete inside 122 --confirm
```

Use the actual ID printed by `add` when updating or deleting. IDs are permanent and are never reused by the maintenance commands. All help, validation messages, and maintenance documentation are in English.

| Source | Purpose |
| --- | --- |
| `data/inside.json` | Inside events/documents and their coordinates |
| `data/outside.json` | Outside documents and field metadata |
| `data/discourse.json` | Chart values, keywords, rankings, and topic tables |
| `src/index.html` | Main page template and authored narrative |
| `src/site/*.ts` | Map and home navigation, Time, Outside, Discourse, Gallery and Chat controllers |
| `src/site/components/` | Vue components for navigation, search, popups, gallery, chat, filters and comparisons |
| `src/site/support/` | Typed routing, gestures, intro and responsive layout |
| `src/site/core/` | Shared template lookups and calendar rendering |
| `src/site/archive/`, `src/site/timeline/` | Scroll effects and timeline positioning |
| `src/site/discourse/`, `src/site/chat/` | Charts, lightbox, chat API, guide and search index loading |
| `public/js/generated/` | Build output including data, view entries and shared runtime chunks |
| `public/css/` | Existing component and device-specific styles |
| `lib/` | Typed records, data validation, normalization and route adapter |
| `server/`, `server.ts` | TypeScript API, SQLite storage, retrieval, chat and worker integration |
| `src/workspace/`, `workspace.html` | Vue 3 and TypeScript workspace |
| `research/` | Optional FastAPI service, keyword lists and tests |
| `scripts/` | Builds and maintenance commands |
| `tests/` | Data-write safety, route, chat, API, and UI regressions |

`npm run build:js` generates browser data, JavaScript bundles, page statistics, and the offline chat index. `public/index.html`, `public/js/generated/`, and legacy data compatibility scripts are ignored build output. Build before serving `public/` directly. `npm start` and `npm test` build automatically.

## Chat behavior

Chat searches page text/statistics, all Inside/Outside records, and Discourse chart/table data. Browser and server share the search and excerpt logic in `lib/archive-search.mts`. Source cards locate and highlight the matching event, document, section, or chart.

Queries support keywords, years, common word forms, and limited Chinese/Italian topic mappings. With a configured same-origin API, the browser sends the question and recent conversation to the server. The server retrieves relevant records and includes them in the model request. If direct evidence is missing, the model receives related archive background and Chat offers Google after the answer. [Optional web search](docs/AI.md#archive-answers-and-google) is available to API clients. Replies retain links to the matching archive records. The legacy `/api/archive-answer` endpoint still returns excerpts only.

If the API is missing, offline, or fails, the browser labels and displays original-language archive excerpts when possible. A reply without locatable archive sources offers a Google search for the original question. Google opens only after consent. Already-loaded local chat works offline. Cold offline loading of the entire site, CDN resources and map tiles is outside this feature.

## URLs and deployment

See [URL conventions](docs/URLS.md) for canonical paths, stable IDs, base paths, and compatibility behavior.

### GitHub Pages

Push reviewed source changes, then run **Publish GitHub Pages** from GitHub Actions. The workflow installs locked dependencies, runs tests, and builds `dist/` with direct-entry pages for supported routes. Generated assets do not need to be committed. Set the repository variable `WORKSPACE_ORIGIN` to the HTTPS origin of a running workspace server to include the Workplace link. This repository uses `https://kirunas.space`. Leave it unset for a standalone archive.

### Netlify

The included `netlify.toml` runs `npm run netlify:prepare` and publishes `public/`. Static archive chat works without environment variables. To enable the optional backend proxy and link to hosted Workplace, set `NETLIFY_RAILWAY_API_ORIGIN` to the public API origin, such as `https://your-api.up.railway.app`.

### Railway / Express

Railway uses `docker/railway.Dockerfile` and starts Node 24 with a private Python worker. The health check at `/api/health` includes the Git revision when supplied by Railway. Set `WORKSPACE_ENABLED=false` to disable the workspace. Provide writable local storage for the SQLite catalogue. Set the optional [AI environment variables](docs/AI.md) to enable model answers. The backend loads the same validated JSON and needs a restart/redeploy after data changes.

Chat endpoints include `GET /api/health`, `POST /api/chat`, `POST /api/archive-answer`, and `POST /api/weak-web-search`. Questions must be non-empty strings up to 4,000 characters; invalid inputs and unknown API routes return JSON errors.

## Review notes

See [Maintenance review](docs/REVIEW.md) for the concrete problems fixed, checks performed, and remaining limitations. The historical image catalogues in `event_data/` are for reference only.
