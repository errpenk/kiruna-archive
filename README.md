# Kiruna Archive

A geographic archive with Map, Time, Gallery, Discourse, and Chat views. Chat uses Ark to answer questions with relevant archive records when configured. Static and offline sessions can still search the archive.

## Start with Docker Compose

With Docker running, open a terminal in this repository and run:

```sh
docker compose up -d --build --wait
```

Open [Kiruna Archive](http://127.0.0.1:3000/). The default setup is local to this computer and works without an API key. Stop it with `docker compose down`. See [Docker setup](docs/DOCKER.md) to change the port, use your own archive and media, or enable Ark.

## Start locally with Node.js

Requires Node.js 20 or newer.

```sh
npm ci
npm test
npm start
```

Open `http://localhost:3000/`. No API key is required. To enable AI answers, copy `.env.example` to `.env` and set `ARK_API_KEY` plus `ARK_MODEL` or `ARK_ENDPOINT_ID`. Never commit `.env`.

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
| `src/js/` | Ordered source fragments for the existing views |
| `public/js/` | Shared browser utilities and independent components |
| `public/css/` | Existing component and device-specific styles |
| `lib/` | Data validation/normalization and the server/build route adapter |
| `server/`, `server.js` | Optional API, retrieval, model answers, and server routes |
| `scripts/` | Builds and maintenance commands |
| `tests/` | Data-write safety, route, chat, API, and UI regressions |

`npm run build:js` generates browser data, JavaScript bundles, page statistics, and the offline chat index. `public/index.html`, `public/js/generated/`, and legacy data compatibility scripts are ignored build output. Build before serving `public/` directly. `npm start` and `npm test` build automatically.

## Chat behavior

Chat searches page text/statistics, all Inside/Outside records, and Discourse chart/table data. Browser and server share the search and excerpt logic in `public/js/archive-search.js`. Source cards locate and highlight the matching event, document, section, or chart.

Queries support keywords, years, common word forms, and limited Chinese/Italian topic mappings. With a configured same-origin API, the browser sends the question and recent conversation to the server. The server retrieves relevant records and includes them in the Ark request, even on a direct match. Web search is available to the model for missing or current information. Replies retain links to the matching archive records. The legacy `/api/archive-answer` endpoint still returns excerpts only.

If the API is missing, offline, or fails, the browser labels and displays original-language archive excerpts when possible. A reply without locatable archive sources offers a Google search for the original question. Google opens only after consent. Already-loaded local chat works offline. Cold offline loading of the entire site, CDN resources and map tiles is outside this feature.

## URLs and deployment

See [URL conventions](docs/URLS.md) for canonical paths, stable IDs, base paths, and compatibility behavior.

### GitHub Pages

Push reviewed source changes, then run **Publish GitHub Pages** from GitHub Actions. The workflow installs locked dependencies, runs tests, and builds `dist/` with direct-entry pages for supported routes. Generated assets do not need to be committed.

### Netlify

The included `netlify.toml` runs `npm run netlify:prepare` and publishes `public/`. Static archive chat works without environment variables. To enable the optional backend proxy, set `NETLIFY_RAILWAY_API_ORIGIN` to the public API origin, such as `https://your-api.up.railway.app`.

### Railway / Express

Deploy the repository with `npm start`. Set the optional Ark environment variables to enable model answers. The backend loads the same validated JSON and needs a restart/redeploy after data changes.

API endpoints: `GET /api/health`, `POST /api/chat`, `POST /api/archive-answer`, and `POST /api/weak-web-search`. Questions must be non-empty strings up to 4,000 characters; invalid inputs and unknown API routes return JSON errors.

## Review notes

See [Maintenance review](docs/REVIEW.md) for the concrete problems fixed, checks performed, and remaining limitations. Historical image catalogues in `event_data/` and the diagram in `diagram/` remain reference material; they are not editable application data sources.
