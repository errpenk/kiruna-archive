import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { loadArchiveData, renderArchive } from "../lib/archive-data.mjs";
import { fileURLToPath } from "node:url";
import { buildPreviews } from "../lib/previews.mjs";
import { loadArchiveChunks, renderArchiveScripts } from "../server/archive.js";

const output = new URL("../public/js/generated/", import.meta.url);
await mkdir(output, { recursive: true });

const template = await readFile(new URL("../src/index.html", import.meta.url), "utf8");
// Only adjacent local sheets can be combined without changing cascade order.
// Keep named links, remote fonts and scripts in their original positions.
const styles = new URL("../public/css/generated/", import.meta.url);
await mkdir(styles, { recursive: true });
const groups = template.matchAll(/(?:<link rel="stylesheet" href="\.\/css\/[\w./-]+(?:\?[^"]*)?">\s*){2,}/g);
let page = template;
let group = 0;
for (const [tags] of groups) {
  const files = [...tags.matchAll(/href="\.\/css\/([\w./-]+)/g)].map(match => match[1]);
  const parts = await Promise.all(files.map(file => readFile(new URL("../" + file, styles), "utf8")));
  const name = "site-" + (++group) + ".css";
  await writeFile(new URL(name, styles), parts.join("\n"));
  page = page.replace(tags, `<link rel="stylesheet" href="./css/generated/${name}">\n`);
}
// Remove obsolete bundles before the static export copies the public directory.
for (const name of await readdir(styles)) {
  const match = /^site-(\d+)\.css$/.exec(name);
  if (match && Number(match[1]) > group) await rm(new URL(name, styles), {force: true});
}
await writeFile(new URL("../server/index.template.html", import.meta.url), page);
// Server builds read the SQLite snapshot at runtime. Static hosts still need a self-contained export.
if (process.argv.includes("--server")) process.exit(0);
const data = await loadArchiveData();
const html = renderArchive(page, data);
const origin = process.env.NETLIFY_RAILWAY_API_ORIGIN?.trim().replace(/\/+$/, "");
const netlify = process.env.NETLIFY && origin;
const index = netlify ? (await import("../lib/route-state.mjs")).withWorkspace(html, origin) : html;
await writeFile(new URL("../public/index.html", import.meta.url), index);

const textUtilities = await readFile(new URL("text.js", output), "utf8");
const chunks = await loadArchiveChunks(data);
const {records, legacy, search} = renderArchiveScripts(data, chunks, textUtilities);
await writeFile(new URL("data.js", output), records);
await writeFile(new URL("archive-index.js", output), search);
// Either legacy URL must bootstrap current bundles when older HTML is still cached.
for (const name of ["archive-data.js", "outside-data.js"]) await writeFile(new URL("../" + name, output), legacy);
console.log(`Built offline archive index: ${chunks.length} excerpts.`);

// The running Docker server generates previews on demand from mounted images.
if (!process.argv.includes("--defer-previews")) {
  await buildPreviews(fileURLToPath(new URL("../public/", import.meta.url)), data);
}
