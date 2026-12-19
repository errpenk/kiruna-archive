# Run Kiruna Archive with Docker Compose

Install Docker Desktop or Docker Engine with Docker Compose v2. Start Docker and open a terminal in the folder containing `compose.yaml`. The first build downloads a Node.js image and the locked npm dependencies. No local Node.js installation, database or API key is required.

```sh
docker compose up -d --build --wait
```

Open [the archive](http://127.0.0.1:3000/) and try searching for “Kiruna Church” in Chat. Without an Ark key, Chat returns matching excerpts. Map tiles and some browser assets still require internet access.

This setup listens on the local computer only. It has no login or quota controls. Keep the local binding for the trial, especially if you enable a paid API key.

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

To enable AI answers, set `ARK_API_KEY` and `ARK_MODEL` in `.env`. For an endpoint ID, leave `ARK_MODEL=` empty and set `ARK_ENDPOINT_ID`. A non-empty model takes precedence. Set `ARK_BASE_URL` only for a trusted Ark endpoint. AI requests send the question, recent conversation and matching excerpts to the provider. Keep `.env` private.

## Apply changes

| Change | Command |
| --- | --- |
| Port, folder paths or Ark settings in `.env` | `docker compose up -d --wait` |
| JSON records in the mounted folder | `docker compose restart archive` |
| Image or video contents at the same path | Refresh the browser |
| Application code or dependencies | `docker compose up -d --build --wait` |

After changing the port, open the new address, for example [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The internal port stays at 3000. Each startup validates the data and rebuilds the browser files and search index.

## Check or stop the service

Run `docker compose ps` to check health and `docker compose logs --tail=50 archive` to inspect startup errors. If startup fails after a data edit, run `docker compose run --rm --no-deps archive npm run data:validate`, correct the reported files and run the start command again.

Run `docker compose down` before switching to a version without Compose. It removes the container and its network. Your files stay on the host. If you previously used the local Node.js setup, run `npm start` to resume it. The Docker-specific folder and port settings only apply to Compose.
