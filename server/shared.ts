import type { Source } from "../lib/archive-search.mjs";
import { BLOCKED_WEB_DOMAINS } from "./config.js";
import { tokenize } from "../lib/archive-search.mjs";
const KIRUNA_CONTEXT_TOKENS = new Set([
  "kiruna",
  "kirunavaara",
  "lkab",
  "norrbotten",
  "sweden",
  "swedish",
  "sverige",
  "swiden",
  "sami",
  "sapmi",
  "geijer"
]);
const KIRUNA_TOPIC_REGEX = /\b(kiruna|kirunavaara|lkab|norrbotten|geijer)\b/i;
const SWEDEN_CONTEXT_REGEX = /\b(sweden|swedish|sverige|swiden|sami|sapmi)\b/i;

function normalizeWhitespace(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function safeDomain(url: string) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed.hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

function isBlockedWebDomain(value: string) {
  const domain = safeDomain(value).toLowerCase();
  if (!domain) return false;
  return BLOCKED_WEB_DOMAINS.some(
    (blocked) => domain === blocked || domain.endsWith(`.${blocked}`)
  );
}

function uniqueBy<T>(items: T[], keyFn: (item: T) => string) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyFn(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getSourceTargetKey(source: Source) {
  if (source?.url) return `url:${source.url}`;
  const locator = source?.locator || {};
  if (locator.type === "event") {
    return `event:${locator.pageId || "page-timeline2"}:${String(locator.eventId ?? source?.title ?? "")}`;
  }
  if (locator.type === "outside-doc") {
    return `outside:${locator.pageId || "page-timeline2"}:${String(locator.docIdx ?? source?.title ?? "")}`;
  }
  const pageId = locator.pageId || source?.pageId || "page-home";
  const sectionId = locator.sectionId || source?.sectionId || "";
  if (sectionId) return `text:${pageId}:${sectionId}`;
  const heading = normalizeWhitespace(locator.heading || source?.title || source?.heading || "").toLowerCase();
  return `text:${pageId}:${heading || "page-root"}`;
}

function needsFreshWebContext(question: string) {
  return /\b(latest|recent|current|today|tomorrow|now|newest|this year|updated|oggi|domani|adesso|attual[ei]|attualmente|ultim[ei]|ora)\b|最新|最近|现在|目前|今天|明天|今年|当前/i.test(
    question
  );
}

export {
  KIRUNA_CONTEXT_TOKENS, KIRUNA_TOPIC_REGEX, SWEDEN_CONTEXT_REGEX,
  normalizeWhitespace, tokenize, safeDomain,
  isBlockedWebDomain, uniqueBy, getSourceTargetKey, needsFreshWebContext
};
