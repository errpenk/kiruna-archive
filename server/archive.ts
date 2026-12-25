import { buildInsideEventEntries, buildTimelineOutsideEntries } from '../lib/import-data.mjs';
import type { AnyNode, Element } from "domhandler";
import type { Entry, Chunk, Source } from "../lib/archive-search.mjs";
type Archive = Awaited<ReturnType<typeof loadArchiveData>>;
import * as cheerio from "cheerio";
import fs from "node:fs/promises";
import { archiveSummary, discourseReport, loadArchiveData } from "../lib/archive-data.mjs";
import {
  INDEX_FILE, TIMELINE_FILE, MAX_ARCHIVE_HITS
} from "./config.js";
import { normalizeWhitespace } from "./shared.js";
import { createArchiveIndex, searchArchiveIndex, archiveSourceFromHit, isLocatableArchiveSource } from "../lib/archive-search.mjs";

let archiveChunks: Chunk[] = [];
function buildArchiveEntries($: cheerio.CheerioAPI) {
  const entries: Entry[] = [];
  const root = $("body");
  let currentHeading = "Kiruna Archive";
  const pageLabelMap: Record<string, string> = {
    "page-home": "Home",
    "page-archive": "Map",
    "page-timeline2": "Time",
    "page-discourse": "Discourse",
    "page-chat": "Chat"
  };

  root.find("script, style, noscript").remove();
  root.find("#chat-panel, #page-chat, #nav, #toc-panel, #toc-tab, #toc-trigger, #toc-edge-cue, #chat-fab").remove();

  root.find("h1, h2, h3, h4, p, li, .sec-title, .sub, .src-title, .src-group-label, .src-group a, .stat-cell, .dc-hs, .dc-card-stat, .dc-legend, .dc-chart-title, .dc-chart-desc, tr").each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const text = elementText($, el);
    const pageId = $(el).closest(".page").attr("id") || "page-home";
    const sectionRoot = $(el).closest(
      "#home-hero, #home-stats, #tl-anchor, #home-documents, #src-section, .dc-section[id], .cards-section-outer[id], .stats-wrapper[id], .hero-outer[id], .htl-section-outer[id]"
    );
    const sectionId = $(el).closest("table[id]").attr("id") || sectionRoot.attr("id") ||
      ($(el).closest(".dc-hero").find("h1").attr("id") || "");
    const pageLabel = pageLabelMap[pageId] || "Archive";
    if (!text || $(el).closest("#page-gallery").length) return;

    if (/^h[1-4]$/.test(tag)) {
      currentHeading = text;
    }

    if (text.length < 3) return;
    if (/^(home|map|time|discourse|chat)$/i.test(text)) return;
    if (/^type a question$/i.test(text)) return;

    const panelLabel = discoursePanelLabel($, el);
    const heading = [panelLabel, currentHeading].filter(Boolean).join(" · ");
    entries.push({
      heading,
      text,
      pageId,
      sectionId,
      locationLabel: [pageLabel, heading].filter(Boolean).join(" · "),
      dataset: panelLabel
    });
  });

  return entries;
}

function elementText($: cheerio.CheerioAPI, el: Element) {
  const read = (node: AnyNode): string => node.type === "text" ? node.data : "children" in node ? node.children.map(read).join(" ") : "";
  return normalizeWhitespace($(el).toArray().map(read).join(" "));
}

function discoursePanelLabel($: cheerio.CheerioAPI, el: Element | cheerio.Cheerio<Element>) {
  return {
    "dc-panel-xpost": "X/Twitter posts", "dc-panel-xreply": "X/Twitter replies",
    "dc-panel-rpost": "Reddit posts", "dc-panel-rreply": "Reddit replies"
  }[$(el).closest(".dc-platform-panel").attr("id") || ""] || "";
}

function buildDiscourseDataEntries($: cheerio.CheerioAPI, data: Archive["discourse"]) {
  const entries: Entry[] = [];
  const add = (id: string, text: string, metadata: {dataKind?: string; measure?: string} = {}) => {
    const el = $("[id]").filter((_, node) => $(node).attr("id") === id).first();
    if (!el.length) throw new Error(`Missing discourse target: ${id}`);
    const card = el.closest(".dc-chart-card");
    const section = el.closest(".dc-section");
    const heading = [discoursePanelLabel($, el), card.find(".dc-chart-title").first().text() || section.find("h2").first().text()].filter(Boolean).join(" · ");
    entries.push({heading, text: normalizeWhitespace(text), pageId: "page-discourse", sectionId: id,
      dataset: discoursePanelLabel($, el), ...metadata,
      locationLabel: `Discourse · ${heading}`});
  };
  for (const [id, chart] of Object.entries(data.charts)) {
    const collected = id.endsWith("-sent-donut") ? data.coverage?.[id.slice(0, 2) + "Total"] : undefined;
    const basis = id === "rr-sent-donut" ? `Thesis Figure 44, ${chart.datasets[0].data.reduce((a,b) => a+b, 0)} replies. ` : collected === undefined ? "" :
      `${collected.toLocaleString("en-US")} records collected, ${chart.datasets[0].data.reduce((a,b) => a+b, 0).toLocaleString("en-US")} scored by VADER. `;
    const translated = collected === undefined ? undefined : data.coverage?.[id.slice(0, 2) + "Translated"];
    const method = translated ? `Scores include ${translated.toLocaleString("en-US")} translations into English. ` : "";
    add(id, basis + method + chart.labels.map((label, index) => `${[label].flat().join(" ")}: ` + chart.datasets.map(dataset =>
      [dataset.label, dataset.data[index], chart.measure === "count" || chart.measure === "score" ? "" : chart.measure].filter(value => value !== undefined && value !== "").join(" ")
    ).join(", ")).join("; "), {dataKind: "chart", measure: chart.measure});
  }
  for (const [id, groups] of Object.entries(data.keywords)) {
    for (const [label, words] of Object.entries(groups)) add(id, `${label} keywords: ` + words.map(item => `${item.w}: ${item.c}`).join("; "));
  }
  for (const [id, words] of Object.entries(data.words)) add(id, words.map(item => `${item.w}: ${item.c}`).join("; "));
  add("xr-view-tag", data.tables.xrViewTag.map(row => `${row.t}: ${row.v}`).join("; "));
  add("rp-sub-bars", data.tables.rpSubData.map(row => `${row.s}: ${row.c}`).join("; "));
  for (const row of data.tables.xrTagSent) add("xr-tag-sent-table", `${row.t}: Scored ${row.total}; Positive ${row.pos}; Negative ${row.neg}; Neutral ${row.neu}`);
  for (const [topic, row] of Object.entries(data.tables.rrTopicData)) add("rr-sent-table", `Thesis Figure 44, ${topic}: ${row.total} replies; Positive ${row.pos}; Negative ${row.neg}; Neutral ${row.neu}; Compound ${row.compound.toFixed(3)}`);

  return entries;
}

function buildTimelineFrameEntries($: cheerio.CheerioAPI) {
  const entries: Entry[] = [];
  const root = $("body");
  let currentHeading = "Time";

  root.find("script, style, noscript").remove();

  root.find("h1, h2, h3, h4, p, li, .cph-title, .peb-evt-title, .txt-title, .txt-label, .dc-chart-title, .dc-chart-desc, .eyebrow, .ribbon-label").each((_, el) => {
    const text = normalizeWhitespace($(el).text());
    if (!text) return;
    const isHeading =
      /^h[1-4]$/i.test(el.tagName || "") ||
      $(el).is(".cph-title, .peb-evt-title, .txt-title, .txt-label");
    if (isHeading) {
      currentHeading = text;
      if (text.length < 18) return;
    }
    if (text.length < (isHeading ? 18 : 36)) return;
    if (/^(overview|calendar|inside map|outside map|viewing)$/i.test(text)) return;
    const sectionRoot = $(el).closest("[id], .peb-era-block, .txt-col, .dtl-col");
    const sectionId = sectionRoot.attr("id") || "";
    entries.push({
      heading: currentHeading,
      text,
      pageId: "page-timeline2",
      sectionId,
      locationLabel: ["Time", "Inside Map", currentHeading].filter(Boolean).join(" · ")
    });
  });

  return entries;
}

function chunkArchiveEntries(entries: Entry[]) {
  const chunks = [];
  let current: Entry | null = null;

  for (const entry of entries) {
    if (
      !current ||
      current.heading !== entry.heading ||
      current.pageId !== entry.pageId ||
      current.sectionId !== entry.sectionId ||
      current.text.length + entry.text.length > 900
    ) {
      if (current) chunks.push(current);
      current = {
        ...entry,
        sourceType: entry.sourceType || "text"
      };
      continue;
    }

    current.text += " " + entry.text;
  }

  if (current) chunks.push(current);

  return createArchiveIndex(chunks);
}

// Static exports and the live SQLite snapshot expose the same browser globals.
export function renderArchiveScripts({inside, outside, discourse}: Archive, chunks: Chunk[], textUtilities: string) {
  const records = `window.KirunaArchiveData=${JSON.stringify(inside)};\nwindow.KirunaOutsideData=${JSON.stringify(outside)};\nwindow.KirunaDiscourseData=${JSON.stringify(discourseReport(discourse))};\n`;
  const raw = outside.DOCS.map(doc=>[doc.rawDate,doc.title,doc.actor,doc.field,doc.label,doc.desc,doc.hasImg,doc.id]);
  const legacy = `${textUtilities}\n${records}window.KirunaOutsideData.RAW=${JSON.stringify(raw)};\n`;
  const entries = chunks.map(({headingTokens,bodyTokens,...entry})=>entry);
  const search = `window.KirunaArchiveIndex=${JSON.stringify(entries)};\n`;
  return {records, legacy, search};
}

async function loadArchiveChunks(snapshot?: Archive) {
  const [html, timelineHtml, data] = await Promise.all([
    fs.readFile(INDEX_FILE, "utf8"), fs.readFile(TIMELINE_FILE, "utf8"), snapshot ?? loadArchiveData()
  ]);
  return buildChunks(html,timelineHtml,data);
}
export function buildChunks(html:string, timelineHtml:string, data:Archive) {
  const $ = cheerio.load(html);
  const discourseEntries = buildDiscourseDataEntries($, discourseReport(data.discourse));
  // Keep the corpus totals searchable independently of the short introduction.
  const summary = archiveSummary(data);
  discourseEntries.push({
    heading: "Discourse sample", pageId: "page-discourse", sectionId: "digital-discourse-target",
    locationLabel: "Discourse · Sample and methods",
    text: `X and Reddit contain ${summary.discourseTotal} archived posts and replies. VADER scored ${summary.discourseScored} records, including ${summary.discourseSample}. Chapter 5, Figure 44 analyses ${summary.thesisReplies} Reddit replies.`
  });
  const entries = [
    ...buildInsideEventEntries(data.inside),
    ...buildArchiveEntries($),
    ...discourseEntries,
    ...buildTimelineFrameEntries(cheerio.load(timelineHtml)),
    ...buildTimelineOutsideEntries(data.outside)
  ];
  return chunkArchiveEntries(entries);
}

function searchArchive(question: string, limit = MAX_ARCHIVE_HITS, options = {}) {
  return searchArchiveIndex(question, archiveChunks, limit, options)
    .filter(hit => isLocatableArchiveSource(archiveSourceFromHit(hit)));
}

function buildArchiveContext(hits: Entry[]) {
  if (!hits.length) {
    return "No strong local archive matches were found for this question.";
  }

  return hits
    .map((hit, index) => {
      return [
        `[Archive excerpt ${index + 1}]`,
        `Section: ${hit.heading}`,
        hit.text
      ].join("\n");
    })
    .join("\n\n");
}

function sanitizeClientArchiveSource(source: Partial<Source>, index: number) {
  const title = normalizeWhitespace(
    source?.title || source?.locator?.heading || `Archive source ${index + 1}`
  );
  const snippet = normalizeWhitespace(
    source?.snippet ||
      source?.locator?.highlightText ||
      source?.locator?.matchText ||
      source?.locator?.query ||
      ""
  );
  const answerText = normalizeWhitespace(
    source?.locator?.matchText || source?.locator?.query || source?.snippet || ""
  );

  if (!title || !snippet) return null;

  return {
    kind: "archive",
    sourceType: normalizeWhitespace(source?.sourceType || "text") || "text",
    title,
    domain: normalizeWhitespace(source?.domain || "Kiruna Archive") || "Kiruna Archive",
    url: "",
    snippet: snippet.slice(0, 320),
    locationLabel: normalizeWhitespace(source?.locationLabel || ""),
    locator: source?.locator && typeof source.locator === "object" ? source.locator : null,
    answerText: answerText.slice(0, 1800)
  };
}

function stripSourceAnswerText(source: Source) {
  if (!source) return source;
  const { answerText, ...rest } = source;
  return rest;
}

export function setArchiveChunks(chunks:Chunk[]) {
  archiveChunks = chunks;
}

function archiveChunkCount() {
  return archiveChunks.length;
}

export {
  loadArchiveChunks, archiveChunkCount, searchArchive, buildArchiveContext,
  sanitizeClientArchiveSource, stripSourceAnswerText
};
