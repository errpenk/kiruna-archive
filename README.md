# Kiruna Archive

A geographic archive with Map, Time, Gallery, Discourse, and Chat views. Chat can use a [configurable AI provider](docs/AI.md) to answer questions with relevant archive records. Static and offline sessions can still search the archive.

## Choose a deployment

| Edition | Start | Includes |
| --- | --- | --- |
| Lite | Build with `npm ci && npm run build` and serve `public/` with static routing | Archive views and local search from generated JSON data |
| Standard | `docker compose up -d --build --wait` | Node.js, SQLite catalogue, saved studies and optional AI chat |
| Research | `docker compose --profile research up -d --build --wait` | Standard plus local Python analysis for CSV and Excel |

Open the [research workspace](http://127.0.0.1:3000/workspace) in either Docker edition. [Research guide](docs/RESEARCH.md) covers examples, limits, storage, privacy and rollback.

## Start with Docker Compose

With Docker running, open a terminal in this repository and run:

```sh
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

Run `npm run dev` for the Express site with Vite watching the six view scripts and the Vue workspace. After editing a numbered fragment under `src/js/`, wait for the rebuild and refresh the browser. Restart the dev command after changing server code, HTML, JSON or the list of fragments. The default port is 3000. Use `PORT=3001 npm run dev` on macOS or Linux to run alongside Docker.

- `npm run typecheck` checks the TypeScript modules without writing files.
- `npm run build:code` compiles the server, checks Vue components and builds the browser scripts with Vite.
- `npm run build` also validates the archive and generates HTML, data scripts and the search index. The existing `npm run build:js` command still works.

Edit `server.ts`, `server/*.ts`, `lib/*.mts` and `src/workspace/` for the typed modules. TypeScript emits ignored JS files next to their sources so existing runtime imports keep working. The original UI fragments and shared browser search still use JavaScript. Some fragments span function boundaries, so Vite loads each view in numeric filename order. Keep the existing script URLs and callbacks used by the templates.

### Loading and previews

Time and its embedded Outside Map start on first use. Production builds minify the six view scripts and combine adjacent local stylesheets in their original order. Run the build again after changing CSS. The Express server negotiates Brotli or gzip for compressible site assets.

Gallery tiles use small WebP previews. Opening an image still loads the original JPG. Static builds generate previews in `public/previews/` using Sharp. Compose creates them on demand inside the container. Keep Sharp’s optional platform packages when installing dependencies. Generated previews and `public/css/generated/` are ignored build output.

## Maintain data

**Edit `data/*.json`, not generated JavaScript.** Read [Data maintenance](docs/DATA.md) for field definitions, examples, image naming, validation, and safe updates.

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
| `src/js/` | Ordered fragments for six browser entries built with Vite |
| `public/js/` | Shared browser utilities and independent components |
| `public/css/` | Existing component and device-specific styles |
| `lib/` | Typed records, data validation, normalization and route adapter |
| `server/`, `server.ts` | TypeScript API, SQLite storage, retrieval, chat and worker integration |
| `src/workspace/`, `workspace.html` | Vue 3 and TypeScript workspace |
| `research/` | Optional FastAPI service, keyword lists and tests |
| `scripts/` | Builds and maintenance commands |
| `tests/` | Data-write safety, route, chat, API, and UI regressions |

`npm run build:js` generates browser data, JavaScript bundles, page statistics, and the offline chat index. `public/index.html`, `public/js/generated/`, and legacy data compatibility scripts are ignored build output. Build before serving `public/` directly. `npm start` and `npm test` build automatically.

## Chat behavior

Chat searches page text/statistics, all Inside/Outside records, and Discourse chart/table data. Browser and server share the search and excerpt logic in `public/js/archive-search.js`. Source cards locate and highlight the matching event, document, section, or chart.

Queries support keywords, years, common word forms, and limited Chinese/Italian topic mappings. With a configured same-origin API, the browser sends the question and recent conversation to the server. The server retrieves relevant records and includes them in the model request. Supported Ark and OpenAI models can also search the web. Replies retain links to the matching archive records. The legacy `/api/archive-answer` endpoint still returns excerpts only.

If the API is missing, offline, or fails, the browser labels and displays original-language archive excerpts when possible. A reply without locatable archive sources offers a Google search for the original question. Google opens only after consent. Already-loaded local chat works offline. Cold offline loading of the entire site, CDN resources and map tiles is outside this feature.

## URLs and deployment

See [URL conventions](docs/URLS.md) for canonical paths, stable IDs, base paths, and compatibility behavior.

### GitHub Pages

Push reviewed source changes, then run **Publish GitHub Pages** from GitHub Actions. The workflow installs locked dependencies, runs tests, and builds `dist/` with direct-entry pages for supported routes. Generated assets do not need to be committed.

### Netlify

The included `netlify.toml` runs `npm run netlify:prepare` and publishes `public/`. Static archive chat works without environment variables. To enable the optional backend proxy, set `NETLIFY_RAILWAY_API_ORIGIN` to the public API origin, such as `https://your-api.up.railway.app`.

### Railway / Express

Deploy the repository with `npm start`. Set `WORKSPACE_ENABLED=false` on public deployments and provide writable local storage for SQLite. Set the optional [AI environment variables](docs/AI.md) to enable model answers. The backend loads the same validated JSON and needs a restart/redeploy after data changes.

Chat endpoints include `GET /api/health`, `POST /api/chat`, `POST /api/archive-answer`, and `POST /api/weak-web-search`. Questions must be non-empty strings up to 4,000 characters; invalid inputs and unknown API routes return JSON errors.

## Review notes

See [Maintenance review](docs/REVIEW.md) for the concrete problems fixed, checks performed, and remaining limitations. Historical image catalogues in `event_data/` and the diagram in `diagram/` remain reference material; they are not editable application data sources.
