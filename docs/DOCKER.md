# Run Kiruna Archive with Docker Compose

Install Docker Desktop or Docker Engine with Docker Compose v2. Start Docker and open a terminal in the folder containing `compose.yaml`. The first build downloads a Node.js image and the locked npm dependencies. No local Node.js installation, database or API key is required.

```sh
docker compose up -d --build --wait
```

Open [the archive](http://127.0.0.1:3000/) and try searching for “Kiruna Church” in Chat. With AI disabled, Chat returns matching excerpts. Map tiles and some browser assets still require internet access.

This setup listens on the local computer only. It has no login or quota controls. Keep the local binding for the trial, especially if you enable a paid API key.

## Catalogue imports

Open [Workplace](http://127.0.0.1:3000/workplace) to [import CSV or XLSX](RESEARCH.md#import-into-the-catalogue) in either edition. Compose stores the archive, Discourse aggregates and confirmed imports in SQLite in the archive-db volume. Keep the loopback binding and preserve the volume when upgrading. Removing the volume deletes the database, including imports.

## Optional sentiment analysis

For the Research edition, run `docker compose --profile research up -d --build --wait`. Open the [Workplace](http://127.0.0.1:3000/workplace) and choose **Sentiment analysis**. This adds an internal Python container with no published port. Use `docker compose --profile research stop research` to return to Standard. The catalogue remains available. Running the Standard start command alone leaves a previously started worker running.

SQLite lives in the `archive-db` volume. A new database uses the mounted JSON once. Each restart reads SQLite. The Research build downloads a pinned translation model (about 496 MB) and allows up to 2 GiB for its private worker. Analysis runs offline. Download results as JSON and CSV before leaving the workspace. Analysis results are never written to the volume. Older study tables are left untouched. See [Research guide](RESEARCH.md) before sharing access or removing any volumes.

## Configure a copy

If you don't already have a `.env` file, copy `.env.example` to `.env` next to `compose.yaml`. Change only the settings you need. For example, to keep your files outside the repository and preview the site on port 8080, first copy the three original directories to the locations below. Then edit `.env`:

```dotenv
ARCHIVE_PORT=8080
ARCHIVE_DATA_DIR=../my-archive/data
ARCHIVE_IMAGES_DIR=../my-archive/images
ARCHIVE_VIDEOS_DIR=../my-archive/videos
```

Use existing directories. Relative paths start at the folder containing `compose.yaml`. Each directory replaces its entire default folder. Start with copies to preserve image naming, branding and the intro video.

| Default folder | Contents |
| --- | --- |
| `data/` | `inside.json`, `outside.json` and `discourse.json` following the [data format](DATA.md) |
| `public/images/` | `inside/`, `outside/`, `brand/` and shared images |
| `public/videos/` | `kiruna-mobile-intro.mov` |

Docker mounts these folders read-only. Edit files on the host. The site serves the media and includes archive content in browser files, so only include material intended for visitors. The image excludes the default data, media and `.env`. Use Compose to supply the mounts when running it.

See [Choose the chat provider](AI.md) for Ark, OpenAI, Gemini, DeepSeek, local Ollama and compatible servers. Keep `.env` private.

## Apply changes

| Change | Command |
| --- | --- |
| Port, folder paths or AI settings in `.env` | `docker compose up -d --wait` |
| JSON records for a new installation | Start with a new Compose project name and unused host port to initialize a separate volume. Existing databases retain their records. |
| Image or video contents at the same path | Refresh the browser |
| Application code or dependencies | `docker compose up -d --build --wait` |

After changing the port, open the new address, for example [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The internal port stays at 3000. The image build compiles TypeScript and bundles the view scripts with Vite. Each startup generates HTML, browser data and the search index from SQLite.

### Image previews

The first request for a gallery thumbnail creates a WebP copy up to 512 pixels on its longest side. Originals stay in the mounted image folder. Previews are cached inside the container and refreshed when the original file modification time changes. If you replace an image with a file that has the same timestamp, update its modification time and reload the page.

## Check or stop the service

Run `docker compose ps` to check health and `docker compose logs --tail=50 archive` to inspect startup errors. If startup fails after a data edit, run `docker compose run --rm --no-deps archive npm run data:validate`, correct the reported files and run the start command again.

Run `docker compose --profile research down` before switching to a version without Compose. It removes the container and its network. Your files stay on the host. If you previously used the local Node.js setup, run `npm start` to resume it. The Docker-specific folder and port settings only apply to Compose.
