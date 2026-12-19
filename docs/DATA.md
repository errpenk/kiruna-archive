# Data maintenance

The editable source is JSON in `data/`. Do not edit generated JavaScript or HTML. No database server, API key, or admin account is needed to maintain archive records.

## Files and ownership

| File | Edit here for |
| --- | --- |
| `data/inside.json` | Inside Map events and documents, their dates, coordinates, tags, stakeholders, and references |
| `data/outside.json` | Outside documents and the available field names/colors |
| `data/discourse.json` | Discourse chart values, keyword frequencies, rankings, and topic tables |
| `src/index.html` | Page text and layout; computed statistics use `{{archive.FIELD}}` placeholders |
| `public/timeline.html`, `public/outside-map.html` | Embedded view markup |
| `src/js/` | Rendering and interaction code, not editable archive records |

Each Inside/Outside file contains `records` and `nextId`. An ID is permanent: URLs, images, chat citations, and cross-view links use it. Deleting a record must not lower `nextId`. Never renumber records or reuse a deleted ID. The commands below enforce this.

## Install and inspect

Run commands from the repository root with Node.js 22.12+ or 20.19.x:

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

Edit `data/discourse.json`, then run validation and tests:

- `charts`: Chart.js-style `labels`, `datasets`, and a `measure`. Dataset lengths must match labels. Values are numbers; presentation colors and animations remain in renderer code.
- `keywords`: groups of `{ "word": "kiruna", "count": 171 }` entries.
- `words`: ranked or sentiment word lists using the same readable fields.
- `tables`: reply tags, sentiment rows, view counts, subreddits, and Reddit topic statistics. Fields such as `topic`, `count`, `positive`, `negative`, `neutral`, and `compound` are named explicitly.

Totals and sentiment percentages in the main page and comparison panel come from the chart data. Reddit topic charts come from their topic table; selected sentiment word views reuse their keyword groups. Do not add a second copy of those values to JavaScript.

Keep required sentiment groups; set them to empty arrays when they have no entries. A new chart ID needs a matching view element and renderer configuration: JSON stores the research values, not the page design. Narrative analysis is authored in `src/index.html` and must be reviewed when the underlying research changes. Yearly series may cover a smaller period than a full-study total; do not force unrelated cohorts to agree without checking the original dataset.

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
