import { mkdir, readFile, writeFile } from "node:fs/promises";
import { loadArchiveData, archiveSummary } from "../lib/archive-data.mjs";
import { loadArchiveChunks } from "../server/archive.js";

const output = new URL("../public/js/generated/", import.meta.url);
await mkdir(output, { recursive: true });
const data = await loadArchiveData();
const summary = archiveSummary(data);
const template = await readFile(new URL("../src/index.html", import.meta.url), "utf8");
const html = template.replace(/\{\{archive\.(\w+)\}\}/g, (_match, key) => {
  if (!Object.hasOwn(summary, key)) throw new Error(`Unknown archive summary field: ${key}`);
  return String(summary[key]);
});
await writeFile(new URL("../public/index.html", import.meta.url), html);

await writeFile(new URL("data.js", output), `window.KirunaArchiveData=${JSON.stringify(data.inside)};\nwindow.KirunaOutsideData=${JSON.stringify(data.outside)};\nwindow.KirunaDiscourseData=${JSON.stringify(data.discourse)};\n`);

// Either legacy URL must bootstrap current bundles when older HTML is still cached.
const textUtilities = await readFile(new URL("../public/js/text.js", import.meta.url), "utf8");
const legacyOutside = {...data.outside, RAW:data.outside.DOCS.map(doc => [doc.rawDate,doc.title,doc.actor,doc.field,doc.label,doc.desc,doc.hasImg,doc.id])};
const legacyBootstrap = `// Generated compatibility asset. Edit data/*.json.\n${textUtilities}\nwindow.KirunaArchiveData=${JSON.stringify(data.inside)};\nwindow.KirunaOutsideData=${JSON.stringify(legacyOutside)};\nwindow.KirunaDiscourseData=${JSON.stringify(data.discourse)};\n`;
for (const name of ["archive-data.js", "outside-data.js"]) await writeFile(new URL("../public/js/" + name, import.meta.url), legacyBootstrap);

const entries = (await loadArchiveChunks()).map(({headingTokens, bodyTokens, ...entry}) => entry);
await writeFile(new URL("archive-index.js", output), `window.KirunaArchiveIndex=${JSON.stringify(entries)};\n`);
console.log(`Built offline archive index: ${entries.length} excerpts.`);
