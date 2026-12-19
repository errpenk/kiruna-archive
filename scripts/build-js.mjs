import { mkdir, readFile, writeFile } from "node:fs/promises";
import { loadArchiveData, archiveSummary } from "../lib/archive-data.mjs";
import { fileURLToPath } from "node:url";
import { buildPreviews } from "../lib/previews.mjs";
import { loadArchiveChunks } from "../server/archive.js";

const output = new URL("../public/js/generated/", import.meta.url);
await mkdir(output, { recursive: true });
const data = await loadArchiveData();
const summary = archiveSummary(data);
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
const html = page.replace(/\{\{archive\.(\w+)\}\}/g, (_match, key) => {
  if (!Object.hasOwn(summary, key)) throw new Error(`Unknown archive summary field: ${key}`);
  const value = summary[key];
  return typeof value === "number" && /^(xp|xr|rp|rr)(Total|Scored|Unscored)$/.test(key)
    ? value.toLocaleString("en-US") : String(value);
});
const origin = process.env.NETLIFY_RAILWAY_API_ORIGIN?.trim().replace(/\/+$/, "");
const netlify = process.env.NETLIFY && origin;
const index = netlify ? (await import("../lib/route-state.mjs")).withWorkspace(html, origin) : html;
await writeFile(new URL("../public/index.html", import.meta.url), index);

await writeFile(new URL("data.js", output), `window.KirunaArchiveData=${JSON.stringify(data.inside)};\nwindow.KirunaOutsideData=${JSON.stringify(data.outside)};\nwindow.KirunaDiscourseData=${JSON.stringify(data.discourse)};\n`);

// Either legacy URL must bootstrap current bundles when older HTML is still cached.
const textUtilities = await readFile(new URL("../public/js/generated/text.js", import.meta.url), "utf8");
const legacyOutside = {...data.outside, RAW:data.outside.DOCS.map(doc => [doc.rawDate,doc.title,doc.actor,doc.field,doc.label,doc.desc,doc.hasImg,doc.id])};
const legacyBootstrap = `// Generated compatibility asset. Edit data/*.json.\n${textUtilities}\nwindow.KirunaArchiveData=${JSON.stringify(data.inside)};\nwindow.KirunaOutsideData=${JSON.stringify(legacyOutside)};\nwindow.KirunaDiscourseData=${JSON.stringify(data.discourse)};\n`;
for (const name of ["archive-data.js", "outside-data.js"]) await writeFile(new URL("../public/js/" + name, import.meta.url), legacyBootstrap);

const entries = (await loadArchiveChunks()).map(({headingTokens, bodyTokens, ...entry}) => entry);
await writeFile(new URL("archive-index.js", output), `window.KirunaArchiveIndex=${JSON.stringify(entries)};\n`);
console.log(`Built offline archive index: ${entries.length} excerpts.`);

// The running Docker server generates previews on demand from mounted images.
if (!process.argv.includes("--defer-previews")) {
  await buildPreviews(fileURLToPath(new URL("../public/", import.meta.url)), data);
}
