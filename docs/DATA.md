# Data maintenance

Node and Docker load the archive from SQLite. The files in `data/` seed new databases and supply static exports (including GitHub Pages). The following commands edit those files. Restarting an existing installation preserves its records, field settings and Discourse aggregates. Catalogue imports remain in a separate table in the same database.

On upgrade from the earlier SQLite layout, startup keeps existing archive records and imports and initializes missing metadata from the seed once. Back up the database before upgrading. With the server stopped, copy the storage directory including any WAL files. A running database can also be backed up with `sqlite3 storage/archive.sqlite ".backup 'archive-backup.sqlite'"`. Store backups outside the public directory and back up media separately. For a fresh Node installation with different seeds, set `ARCHIVE_DB` to a new file. Keep the original file to return to the previous archive.

## Files and ownership

| File | Edit here for |
| --- | --- |
| `data/inside.json` | Inside Map events and documents, their dates, coordinates, tags, stakeholders, and references |
| `data/outside.json` | Outside documents and the available field names/colors |
| `data/discourse.json` | Discourse chart values, keyword frequencies, rankings, and topic tables |
| `src/index.html` | Page text and layout; computed statistics use `{{archive.FIELD}}` placeholders |
| `public/timeline.html`, `public/outside-map.html` | Embedded view markup |
| `src/site/` | Rendering and interaction code, not editable archive records |

Each Inside/Outside file contains `records` and `nextId`. An ID is permanent: URLs, images, chat citations, and cross-view links use it. Deleting a record must not lower `nextId`. Never renumber records or reuse a deleted ID. The commands below enforce this.

## Install and inspect

Run commands from the repository root with Node.js 22.13+:

```sh
npm ci
npm run data -- validate
npm run data -- list inside
npm run data -- list outside --query "Vision 2099"
npm run data -- show inside 114
npm run data -- show outside 4
npm run data -- show discourse
```

`list` searches titles, descriptions, dates, tags, and other record fields. `show` prints the complete JSON record. `--help` lists the commands. All validation errors and command help are in English.

## Add an Inside record

Save the following as a separate input file, for example `/tmp/new-inside.json`. Replace the example content with checked archive information. Do not include an ID.

```json
{
  "kind": "event",
  "date": "2026-12-07",
  "title": "Example archive event",
  "description": "Replace this with a verified description.",
  "category": "urban",
  "era": "relocation",
  "featured": false,
  "latitude": 67.8558,
  "longitude": 20.2254,
  "location": "Kiruna",
  "tags": ["Urban Planning"],
  "stakeholders": ["Kiruna Municipality"],
  "sources": [
    {"title": "Kiruna Municipality", "url": "https://kiruna.se/"}
  ]
}
```

```sh
npm run data -- add inside --file /tmp/new-inside.json
```

The command assigns the next unused ID and prints it. `kind` is `event` or `document`. `category` is `mine`, `urban`, `infra`, `social`, or `env`. `era` is `industrial`, `growth`, or `relocation`. `emoji` is optional legacy metadata; current map markers use geometric shapes. Empty arrays are valid for tags, stakeholders, and sources; do not invent a reference URL.

Coordinates are explicit `latitude` and `longitude` fields. Dates use `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`; partial dates retain their original precision. Inside dates start at 1900. Later Inside dates extend the timeline's upper bound automatically. Invalid calendar dates, coordinates, duplicate IDs, unsafe reference URLs, and misspelled record fields fail validation.

## Add an Outside record

Save a separate input file, such as `/tmp/new-outside.json`:

```json
{
  "date": "2026-12",
  "title": "Example planning document",
  "actor": "Kiruna Municipality",
  "field": "Urban Planning",
  "label": "Report",
  "description": "Replace this with the document's verified description.",
  "hasImage": false
}
```

```sh
npm run data -- add outside --file /tmp/new-outside.json
```

`field` must match a key in `data/outside.json` → `fields`. To add a field, give it a name, a `b-...` CSS class, and a six-digit hex color, then validate. Dates use the same ISO formats as Inside records. The Outside year range follows the data; no JavaScript year list needs editing.

## Update a record

Create a partial JSON object containing only the fields to change:

```json
{
  "title": "Corrected document title",
  "description": "Corrected description with a verified source."
}
```

```sh
npm run data -- update outside 4 --file /tmp/changes.json
```

The ID stays unchanged. Object fields merge at the top level; arrays such as `tags` and `sources` are replaced as a whole. Unknown fields and invalid values are rejected before the data file is written.

## Delete a record

Inspect the record first. Then use its actual ID:

```sh
npm run data -- show outside 4
npm run data -- delete outside 4 --confirm
```

This removes that record from future builds. It does not delete its image or Git history, and its ID stays reserved. Old links to deleted records no longer identify content. Commit the change so it can be reviewed and reversed.

## Images

Maintain original JPGs only. Run `npm run build:js` after replacing images for a static deployment. The build prepares WebP previews from the current archive and removes previews for deleted records. The full-screen viewer uses the originals.

Use the record ID, padded to at least three digits:

- Inside: `public/images/inside/inside-<ID>.jpg`
- Outside: `public/images/outside/outside-<ID>.jpg`

For example, ID `4` uses `outside-004.jpg`; ID `122` uses `inside-122.jpg`. Retain image filenames when editing a title or date. The existing views can show placeholders if no image is present. `hasImage` records Outside image availability; adding a data record does not create an image.

## Discourse data

The initial Discourse aggregates come from `data/discourse.json`. The current snapshot counts each nonempty title or text once per row in four sheets of `Clean Data.xlsx`. Identical texts can appear on separate rows. Original capture sheets, repeated tabs and rows with flags alone do not add records.

| Cleaned sheet | Field | Platform file | Collected | English originals | Translations | Scored |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| X post data | Title/Description (D) | 341 | 153 | 148 | 5 | 153 |
| X reply data | Content (C) | 2,029 | 2,028 | 734 | 801 | 1,535 |
| raddit post data | Title (B), after the note and heading | 131 | 119 | 102 | 7 | 109 |
| raddit reply data | CONTENT (B) | 2,038 | 2,032 | 1,788 | 129 | 1,917 |
| Total | | 4,539 | 4,332 | 2,772 | 942 | 3,714 |

The paired post and reply files for each platform contain the same two data sheets. The importer checks both copies and matches the cleaned texts against the platform rows, preserving multiplicity. Facebook has 77 post records and 58 replies, 53 with text. Its post table contains dates and link labels, and the master workbook lacks a corresponding cleaned Facebook corpus. Facebook stays outside the four panels and their totals.

**Counting and scoring**

The [Python toolkit](https://github.com/errpenk/text-analysis-toolkit/tree/5f31b49f69404184a0ee6d46e4db877d302ce981) prepared the English inputs locally. The model was [M2M100 418M, CTranslate2 int8](https://huggingface.co/jncraton/m2m100_418M-ct2-int8/tree/7c1b2620a4e58dacecbd8bf89cfd6da7eb9eb7b0) with CTranslate2 4.9.4 and SentencePiece 0.2.3. Short, sarcastic and mixed-language posts can be misclassified or change tone in translation. Passing a language check does not establish translation accuracy.

- `coverage` counts all 4,332 rows. Screening removed 322 X replies and 10 Reddit replies flagged in `Delete_Recommend`, then 27 deletion notices. The separate X status field describes a different review step.
- Seeded language detection found 2,772 English originals, 1,192 candidates in other languages and 9 unknowns. VADER scored 942 additional records whose translations differed from the source and passed English detection. The other 259 candidates, including the unknowns, have no score. Repeated texts were translated once and counted per row.
- The same English input supplies the VADER compound score and word rankings. Positive scores start at 0.05 and negative scores at −0.05. Scores between those thresholds are neutral.
- `charts` supplies the three sentiment counts, engagement averages and the splits by year or classification. Sentiment percentages divide by the scored total. Engagement averages exclude missing observations. Undated replies stay in their own group. All Reddit titles contribute to the category breakdown.
- `keywords` and `words` rank word occurrences within scored texts. The importer skips URLs, handles and stop words. Review aggregate vocabulary before publication.
- Positive and negative keyword charts, sentiment tabs and Compare use illustrative phrases from `src/site/discourse/keyword-phrasing.ts`. VADER scores the full text. The labels illustrate possible framings and do not establish an author's view of a specific term. Counts and ranks always refer to the original words. Hover over a label to check its source word and count. Unmapped words, neutral groups and overall rankings keep their original labels.
- `tables` includes overlapping X tags and the original Reddit classifications. Reddit topic volume uses all 1,064 replies marked related. Within each topic, sentiment totals and average compound scores use only scored replies. Scores describe wording and do not establish support for relocation.

**Reddit reply topics in Chapter 5**

The public topic chart, volume chart, table and Chat excerpts reproduce the eight topic aggregates in [the Figure 44 snapshot](https://github.com/errpenk/kiruna-archive/blob/a447470d0071297a465fb1cdad360c23218c77ff/data/discourse.json). The archived Relocation row reports a mean compound score of −0.315 across 252 replies (25 positive, 82 neutral, 145 negative). The eight rows total 907 replies. Their polarity counts differ from the historical overall chart, so the two distributions cannot be reconciled from these aggregates alone.

The complete Reddit reply report in `lib/thesis-replies.mts` also includes the archived distribution (222 positive, 469 neutral, 216 negative), average likes and keyword counts. `discourseReport()` uses it for the public page, Compare and Chat in both editions. The archive-wide inventory, workbook and SQLite seed retain the underlying collection statistics. The other three reports use workbook data.

**Rebuild from the seven workbooks**

Keep the seven original workbooks in `$SHEETS` outside the repository. Set `$TOOLKIT` to the Python toolkit checkout and `$MODEL` to an existing local model directory. Use a Python environment with the toolkit dependencies, CTranslate2 and SentencePiece. Only the aggregate JSON belongs in the site. The intermediate CSVs contain private text and should stay on the local machine.

```sh
set -eu
umask 077
PRIVATE=$(mktemp -d)
docker compose --profile research build research
import_discourse() {
  docker compose --profile research run --rm --no-deps -T --user "$(id -u):$(id -g)" \
    -v "$SHEETS:/inputs:ro" -v "$PRIVATE:/private" research python build_discourse.py /inputs "$@"
}
import_discourse --export-candidates /private/source.csv
python "$TOOLKIT/VADER_sentiment_analysis_script.py" --input "$PRIVATE/source.csv" \
  --column source --model-dir "$MODEL" --output "$PRIVATE/translated.csv"
import_discourse --translations /private/translated.csv > data/discourse.json.tmp
mv data/discourse.json.tmp data/discourse.json
npm run data:validate
npm test
rm "$PRIVATE/source.csv" "$PRIVATE/translated.csv"
rmdir "$PRIVATE"
```

Omit both options to reproduce the original English-only baseline. The importer rejects incomplete or duplicate mappings and checks the language of accepted translations again. Viewing the saved Discourse charts needs no model files. The separate Workplace research worker includes its own translation model.

When changing the corpus, review the page descriptions in `src/index.html`, the snapshot assertions and the table above against the new workbook. Rebuild the static site or initialize a separate database from the revised corpus.

## Validate, preview, and publish

```sh
npm run data:validate
npm test
npm start
```

Open `http://localhost:3000/`. Check Map, Time, Gallery, Discourse, and Chat. A build regenerates the data payload, page statistics, and local chat index from the same JSON. Static-only preview is also available after building:

```sh
npm run build:js
python3 -m http.server 8080 --directory public
```

Review `git diff` before committing. Push reviewed changes to GitHub and run the **Publish GitHub Pages** workflow. That workflow runs tests and creates direct-entry route pages. A separately hosted API needs a restart/redeploy to read updated data.

## Write safety

Commands validate the complete collection, use an exclusive lock, and write through a temporary file followed by an atomic rename. A failed validation leaves the existing JSON unchanged. Concurrent edits fail clearly instead of overwriting one another. Keep the data files under Git for review and recovery.

If a process is killed, a `.lock` or `.tmp` file can remain. Confirm that no maintenance command is running before removing that leftover file and retrying. Do not run these commands against files being modified manually at the same time. `KIRUNA_DATA_DIR` selects a separate data directory for tests or isolated maintenance.

The old `event_data/*.txt` catalogues are historical references, not application data sources. Do not update them instead of the JSON.
