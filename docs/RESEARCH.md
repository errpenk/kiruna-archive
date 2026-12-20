# Kiruna research workspace

## Start locally

Use Docker Compose from the project directory. Keep the default loopback binding.

```sh
docker compose --profile research up -d --build --wait
```

Open [Research Workspace](http://127.0.0.1:3000/workspace) from the home page. If you have changed `ARCHIVE_PORT`, use that port instead.

1. In **Catalogue**, filter by collection, keywords and year. Open a record to see it on the map or timeline. Type in **Keywords** for matching titles, people and places. **Year** accepts a prefix such as `202` and shows an example title and count for each matching year. Both lists respect Collection and the other field. Click a suggestion or use the arrow keys and Enter to apply it. Escape dismisses the list. Press Enter without a selection to search the typed text or year prefix.
2. In **Text analysis**, try the five synthetic rows with **Try example data**. Alternatively choose a CSV or XLSX file. The server inspects the headings and row count first.
3. Select a text column and choose **Run analysis**. The report stays in the current page while you switch between Catalogue and Text analysis.
4. Download the summary as **JSON** and row scores as **CSV** before changing the file or column, running again, resetting, refreshing or leaving. The header counts as row 1. Each CSV record counts once, including quoted multiline records.
5. **Reset analysis** clears the selected file and results. The site has no study history.

## Files and methods

- Provide one named text column with one post, comment or description per row. Any column name works. IDs, titles and dates are optional. The selector offers columns with at least one cell containing a letter in any language. This check cannot tell whether a column holds useful prose, so choose the column you want to analyze.
- Use UTF-8 CSV with a comma, semicolon or tab separator, or the first worksheet in an XLSX workbook. Use unique, nonempty headers up to 160 characters. Export formulas as values if the workbook lacks cached values.
- Each file can contain up to 2 MiB, 2,000 data rows and 100 columns. Text cells in the selected column can contain up to 5,000 characters. XLSX archives may have up to 256 entries and 16 MiB of expanded data. Process one file at a time. Split files that exceed the 90-second worker timeout.
- To include translated text, first use the [Python toolkit](https://github.com/errpenk/KirunaMediaData_Analysis_Visualization#offline-translation-before-vader) with reviewed translations or an existing local model. Review the output and choose `text_for_vader` as the text column in Workspace. Workspace runs language detection again, so counts can differ from the Python results. Language totals describe the selected column. Keep the original file and `analysis_status` for provenance.
- The worker detects the language of each row using seeded langdetect. Only detected English receives VADER scores. Compound scores at or above 0.05 are positive. Scores at or below −0.05 are negative. The remaining scored rows are neutral. Non-English, blank and undetectable text is unscored. Language detection and sentiment can be unreliable for short, mixed or sarcastic posts.
- The relevance classifier adapts the Kiruna media analysis project's X/Post keyword lists and spam rules. It keeps all rows, including noise. Direct mentions, indirect matches and other items form separate groups. Topic counts apply independent keyword matches with word boundaries. One row can contribute to multiple topics. These counts do not represent a trained topic model.
- Frequent words are the top twelve token counts after removing URLs, short tokens and a small English stop list. Repeated words count again. Results are exploratory. Verify a sample against the source before drawing conclusions.

## Data flow and privacy

The browser sends the spreadsheet to the workspace server once for inspection and again for analysis. The TypeScript API passes the bytes to the private Python worker. Neither service saves the file or report to disk. The browser keeps the report in page memory and the API sends `Cache-Control: no-store`. Downloaded files remain on your device. Frequent words may contain names or other sensitive material.

The hosted workspace processes data on its server. For confidential data, use a local installation. No AI provider is involved. Keep the worker private, disable request body logging on any proxies and use HTTPS for public access. Set `WORKSPACE_ENABLED=false` to disable the page and API.

SQLite holds the archive catalogue. Upgrading leaves any old saved studies in their existing database, inaccessible to the new API. Export any old summaries you need before upgrading. Keep the original Compose volume if you need to access those records with an earlier version. The workspace never edits the archive data or Discourse charts.

## Run without Docker

Install Node.js 24 and Python 3.12. Run the following in the repository root.

```sh
npm ci
python3.12 -m venv research/.venv
research/.venv/bin/python -m pip install -r research/requirements.txt
npm run start:research
```

On Windows use `py -3.12` to create the environment and `research\.venv\Scripts\python.exe` to install dependencies. Open [Workspace](http://127.0.0.1:3000/workspace). This launcher binds both services to the local computer. Set `PORT` or `RESEARCH_PORT` to change the default ports of 3000 and 8000.

To run just Node, use `npm start`. Set `RESEARCH_URL` to an existing private Python worker to enable text analysis. Without a worker only Catalogue is available. The default catalogue file is `storage/archive.sqlite`.

Run `npm test` for the Node tests. To check a running installation use `node scripts/check-workspace.mjs http://127.0.0.1:3000`. Run the analysis tests with `docker compose --profile research exec -T research python -m unittest -v` or use the virtual environment from the research directory.
