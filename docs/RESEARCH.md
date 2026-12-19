# Kiruna research workspace

## Start locally

Use Docker Compose from the project directory. Keep the default loopback binding.

```sh
docker compose --profile research up -d --build --wait
```

Open [Research Workspace](http://127.0.0.1:3000/workspace) from the home page. If you have changed `ARCHIVE_PORT`, use that port instead.

1. In **Catalogue**, filter by collection, keywords and year. Open a record to see it on the map or timeline. Search matches a consecutive string anywhere in the indexed fields, ignoring case.
2. In **Text analysis**, try the five synthetic rows with **Try example data**. Alternatively choose a CSV or XLSX file. The server inspects the headings and row count first.
3. Select a text column. To keep aggregate results, tick **Save summary** and give the study a title before running it. Each saved run creates a new entry.
4. Choose **Run analysis**. Download row scores as CSV before changing the file, running again or leaving the page. Download summary counts as JSON. Row 1 is the header. Each CSV record counts once, including quoted multiline records.
5. **Reset analysis** clears the selected file, options and current results. Saved summaries remain available.
6. **Saved studies** lets you reopen, export and delete summaries. It works even when the analysis service is stopped.

## Files and methods

- Provide one named text column with one post, comment or description per row. Any column name works. IDs, titles and dates are optional. The selector offers columns with at least one cell containing a letter in any language. This check cannot tell whether a column holds useful prose, so choose the column you want to analyze.
- Use UTF-8 CSV with a comma, semicolon or tab separator, or the first worksheet in an XLSX workbook. Use unique, nonempty headers up to 160 characters. Export formulas as values if the workbook lacks cached values.
- Each file can contain up to 2 MiB, 2,000 data rows and 100 columns. Text cells in the selected column can contain up to 5,000 characters. XLSX archives may have up to 256 entries and 16 MiB of expanded data. Process one file at a time. Split files that exceed the 90-second worker timeout.
- To include translated text, first use the [Python toolkit](https://github.com/errpenk/KirunaMediaData_Analysis_Visualization#offline-translation-before-vader) with reviewed translations or an existing local model. Review the output and choose `text_for_vader` as the text column in Workspace. Workspace runs language detection again, so counts can differ from the Python results. Language totals describe the selected column. Keep the original file and `analysis_status` for provenance.
- The worker detects the language of each row using seeded langdetect. Only detected English receives VADER scores. Compound scores at or above 0.05 are positive. Scores at or below −0.05 are negative. The remaining scored rows are neutral. Non-English, blank and undetectable text is unscored. Language detection and sentiment can be unreliable for short, mixed or sarcastic posts.
- The relevance classifier adapts the Kiruna media analysis project's X/Post keyword lists and spam rules. It keeps all rows, including noise. Direct mentions, indirect matches and other items form separate groups. Topic counts apply independent keyword matches with word boundaries. One row can contribute to multiple topics. These counts do not represent a trained topic model.
- Frequent words are the top twelve token counts after removing URLs, short tokens and a small English stop list. Repeated words count again. Results are exploratory. Verify a sample against the source before drawing conclusions.

## Data flow and privacy

The Vue 3 workspace talks to the TypeScript API under `/api/workspace`. The API sends the file to the FastAPI container twice, once for inspection and once for analysis. The worker has no published host port and only joins the internal analysis network. No AI key is required. Chat provider settings are separate.

Uploads and per-row scores stay in memory during processing. A saved study contains its title, creation time, counts and frequent words. Those words may include personal names or other sensitive material. Use non-sensitive titles and column names because they appear in request URLs. The service has no user accounts. Anyone with workspace access can see and delete all saved studies. Use this on a trusted computer. For a public archive set `WORKSPACE_ENABLED=false`, or restrict access to both `/workspace` and `/api/workspace/*` with authentication. Production Node defaults to disabled. The local Compose configuration explicitly enables the workspace by default.

The archive still reads validated JSON from `data/`. Startup replaces the SQLite catalogue in a transaction and builds the chat index from that snapshot. Saved studies use a separate table. Edit the JSON and restart the archive to refresh records. The workspace never edits the original archive or the Discourse charts.

## Storage and switching versions

Compose stores SQLite in the project’s `archive-db` named volume. Keep the same Compose project name when upgrading. A different project folder may select another volume. Ordinary shutdown preserves the volume. **Avoid `down -v` if you want to keep studies.** Export important summaries before changing installations.

| Action | Command |
| --- | --- |
| Start Standard from a fresh checkout | `docker compose up -d --build --wait` |
| Turn off analysis while keeping the site running | `docker compose --profile research stop research` |
| Start or restore Research | `docker compose --profile research up -d --build --wait` |
| Stop both services | `docker compose --profile research down` |

For a local Git checkout with the previous branch available, stop both services, switch to `trial/research-platform` for the V4 interface and run `docker compose --profile research up -d --build --wait`. To return, stop that version, switch to `trial/vue3-typescript-site` and start Research again. For a downloaded ZIP, keep the old folder and start it after stopping this one.

## Development without Docker

Use Node.js 24 and Python 3.12. Run `npm ci` in the repository root. Start a Python virtual environment from the same directory.

```sh
python3.12 -m venv research/.venv
. research/.venv/bin/activate
pip install -r research/requirements.txt
cd research
python -m unittest -v
uvicorn app:app --host 127.0.0.1 --port 8000 --no-access-log
```

In another terminal at the repository root, run `RESEARCH_URL=http://127.0.0.1:8000 npm start`. These commands use a POSIX shell. Standalone Node stores the database in `storage/archive.sqlite` by default. Change `ARCHIVE_DB` to choose another writable path outside the web root. Omit `RESEARCH_URL` for Standard mode.

Run `npm test` for the Node and browser logic tests. With the Research container running, run `docker compose --profile research exec -T research python -m unittest -v` for the analysis tests.
