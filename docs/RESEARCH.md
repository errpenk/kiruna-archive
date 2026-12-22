# Kiruna Workplace

## Import into the catalogue

In **Catalogue**, choose **Example** to import two sample records immediately, one for each map. Choose **Import** or drop CSV and XLSX files into the catalogue. The maximum batch is 2 MiB and 2,000 data rows. Use a named header row, UTF-8 CSV with commas, tabs or semicolons, or the first worksheet in an XLSX file. Open **Match columns** to adjust the detected fields. It opens automatically if Name or Year is missing.

| Column | Accepted values |
| --- | --- |
| Name | Required, up to 240 characters |
| Year | Required, 1800–2199 |
| Latitude and Longitude | Decimal degrees, −90 to 90 and −180 to 180 respectively. Provide both for Inside Map or leave both blank for Outside Map. Zero is valid. |
| Description | Optional, up to 5,000 characters |
| Source | Optional attribution or URL, up to 500 characters |

Check the preview and correct any flagged rows before confirming. **Reset import** clears the selection, filters and all temporary imports in this tab. Records saved in SQLite remain available. Repeated records with the same name, year, coordinates, description and source are skipped. The catalogue lists only your imports. Open a row to locate it, edit it to change its map or use the trash button to delete it. These changes apply to both maps, Time and local Chat search. Previously displayed replies stay in the current conversation. Reload other browsers to see changes. Discourse statistics and the original JSON files stay intact.

**Public site.** The browser reads the spreadsheet and keeps imported rows in this tab's session storage. They survive a refresh. Use the same tab for the maps and Chat. With temporary records present, Chat sends only your current question to the server for an AI answer based on public archive records and supplementary web search. Your temporary records and history stay in the tab. Matching Workplace cards appear alongside the answer. Closing the tab ends the session. Keep your original files if you need to import them again. If storage is unavailable or full, try a smaller batch or remove unused records.

**Self-hosted installation.** Only installations with persistent imports enabled save confirmed records. The server validates the selected fields, file name and row number and stores them in SQLite. Compose uses the `archive-db` volume and Node uses `storage/archive.sqlite`. These installations have separate storage by default. Everyone with access to that instance can read its maps and search data, so keep it private. Set `WORKPLACE_IMPORTS=false` to use temporary imports and hide existing saved records without deleting them. This is the default behavior on the public site.

## Start locally

Use Docker Compose from the project directory. Keep the default loopback binding.

```sh
docker compose --profile research up -d --build --wait
```

Open [Workplace](http://127.0.0.1:3000/workplace) from the home page. If you have changed `ARCHIVE_PORT`, use that port instead.

1. In **Catalogue**, filter by collection, keywords and year. Open a record to see it on the map or timeline. Type in **Keywords** for matching titles, people and places. **Year** accepts a prefix such as `202` and shows an example title and count for each matching year. Both lists respect Collection and the other field. Click a suggestion or use the arrow keys and Enter to apply it. Escape dismisses the list. Press Enter without a selection to search the typed text or year prefix.
2. In **Sentiment analysis**, try the five synthetic rows with **Example**. Alternatively, use **Import** to select a CSV or XLSX file. The server inspects the headings and row count first. Open **Original data** to view all columns in the browser before or after analysis without uploading the file again.
3. Select a text column and choose **Run analysis**. The report stays in the current page while you switch between Catalogue and Sentiment analysis.
4. Download the summary as **JSON** and row scores as **CSV** before changing the file or column, running again, resetting, refreshing or leaving. The header counts as row 1. Each CSV record counts once, including quoted multiline records.
5. **Reset analysis** clears the selected file and results. The site has no study history.

## Files and methods

- Provide one named text column with one post, comment or description per row. Any column name works. IDs, titles and dates are optional. The selector offers columns with at least one cell containing a letter in any language. This check cannot tell whether a column holds useful prose, so choose the column you want to analyze.
- Use UTF-8 CSV with a comma, semicolon or tab separator, or the first worksheet in an XLSX workbook. Use unique, nonempty headers up to 160 characters. Export formulas as values if the workbook lacks cached values.
- Each file can contain up to 2 MiB, 2,000 data rows and 100 columns. Text cells in the selected column can contain up to 5,000 characters. XLSX archives may have up to 256 entries and 16 MiB of expanded data. Process one file at a time. Long translations run in batches. The proxy times out after 90 seconds of inactivity.
- The worker uses [Text Analysis Toolkit 1.0.1](https://github.com/errpenk/text-analysis-toolkit/tree/f3e76b7d18801df66c29e33fa253ce37e0c64275) for language detection, offline translation and VADER scoring. The installer pins the Git commit and verifies the source archive checksum. English rows go directly to VADER. Other supported languages use [M2M100 418M](https://huggingface.co/jncraton/m2m100_418M-ct2-int8/tree/7c1b2620a4e58dacecbd8bf89cfd6da7eb9eb7b0) locally through CTranslate2 and SentencePiece. A translation must differ from its source and be detected as English. Empty, unknown, unsupported, failed and unverified inputs remain unscored. The status column explains each outcome.
- The worker translates identical text once per file and counts each row. Language, topics and relevance describe the source. Compound scores at or above 0.05 are positive. Scores at or below −0.05 are negative. Other scored rows are neutral. Short or mixed-language texts may be misidentified. Check names and tone against the originals. The score CSV includes translations and joins the original column in the browser when the local preview matches the row count. The JSON summary contains counts.
- The relevance classifier adapts the Kiruna media analysis project's X/Post keyword lists and spam rules. It keeps all rows, including noise. Direct mentions, indirect matches and other items form separate groups. Topic counts apply independent keyword matches with word boundaries. One row can contribute to multiple topics. These counts do not represent a trained topic model.
- Frequent words are the top twelve token counts after removing URLs, short tokens and a small English stop list. Repeated words count again. Results are exploratory. Verify a sample against the source before drawing conclusions.

## Sentiment analysis and privacy

The browser sends the spreadsheet to the Workplace server once for inspection and again for analysis. The TypeScript API passes the bytes to the private Python worker. For Sentiment analysis, neither service saves the file or report to disk. The browser keeps the report in page memory and the API sends `Cache-Control: no-store`. Downloaded files remain on your device. Frequent words may contain names or other sensitive material.

The hosted workspace processes data on its server. For confidential data, use a local installation. Translation runs on the Workplace server without external translation or chat APIs. Keep the worker private, disable request body logging on any proxies and use HTTPS for public access. Set `WORKSPACE_ENABLED=false` to disable the page and API.

SQLite holds the archive catalogue. Upgrading leaves any old saved studies in their existing database, inaccessible to the new API. Export any old summaries you need before upgrading. Keep the original Compose volume if you need to access those records with an earlier version. Sentiment analysis never writes to the catalogue or Discourse charts.

## Run without Docker

Install Node.js 24 and Python 3.12. Run the following in the repository root.

```sh
npm ci
python3.12 -m venv research/.venv
research/.venv/bin/python -m pip install -r research/requirements.txt
npm run start:research
```

The first Research start downloads about 496 MB of model files into `research/.venv/m2m100` and checks their SHA-256 digests. Subsequent starts can run offline. Run `research/.venv/bin/python -m text_analysis_toolkit.prepare_model research/.venv/m2m100` to prepare the files separately before running Python tests.

On Windows use `py -3.12` to create the environment and `research\.venv\Scripts\python.exe` to install dependencies. Open [Workplace](http://127.0.0.1:3000/workplace). This launcher binds both services to the local computer. Set `PORT` or `RESEARCH_PORT` to change the default ports of 3000 and 8000.

To run just Node, use `npm start`. Set `RESEARCH_URL` to an existing private Python worker to enable sentiment analysis. Without a worker Catalogue and file imports are available without sentiment analysis. The default catalogue file is `storage/archive.sqlite`.

Run `npm test` for the Node tests. To check a running installation use `node scripts/check-workspace.mjs http://127.0.0.1:3000`. Run the analysis tests with `docker compose --profile research exec -T research python -m unittest -v` or use the virtual environment from the research directory.
