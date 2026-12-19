import type { Entry, Source } from "../public/js/archive-search.js";
interface Turn { role: "user" | "assistant"; text: string }
interface Answer {
  answer: string; sources: Source[]; mode: string; used_ai: boolean;
  web_search_unavailable?: boolean; error_detail?: string;
}
interface ProviderError {
  message?: string; searchUnavailable?: boolean; error?: {message?: string};
  response?: {data?: {message?: string; error?: {message?: string}}};
}
interface Citation {
  type?: string; title?: string; url?: string; site_name?: string;
  snippet?: string; summary?: string; excerpt?: string;
}
interface ModelResponse {
  output_text?: string; error?: {message?: string};
  output?: {type?: string; role?: string; action?: {sources?: Citation[]};
    content?: {text?: string; annotations?: Citation[]}[]; blocks?: {text?: string}[]}[];
}
import { archiveSourceFromHit, archiveExcerpts, localizeForQuestion } from "../public/js/archive-search.js";
import { ai, MAX_HISTORY_TURNS, MAX_SOURCE_CARDS } from "./config.js";
import {
  normalizeWhitespace, safeDomain, isBlockedWebDomain, uniqueBy, getSourceTargetKey, needsFreshWebContext
} from "./shared.js";
import {
  buildArchiveContext, sanitizeClientArchiveSource, stripSourceAnswerText
} from "./archive.js";
function buildConversationContext(history: Turn[]) {
  if (!Array.isArray(history) || !history.length) return "No previous conversation.";

  return history
    .slice(-MAX_HISTORY_TURNS)
    .map((turn) => {
      const role = turn.role === "assistant" ? "Assistant" : "User";
      return `${role}: ${normalizeWhitespace(turn.text || "")}`;
    })
    .filter(Boolean)
    .join("\n");
}

function buildResponseStyleRules(question: string) {
  const languageInstruction = localizeForQuestion(question, {
    zh: "- The current user question is in Chinese. Answer in Chinese even if earlier turns used another language.",
    it: "- The current user question is in Italian. Answer in Italian even if earlier turns used another language.",
    en: "- The current user question is in English. Answer in English even if earlier turns used another language."
  });
  return [
    languageInstruction,
    "- Answer directly; do not start with meta phrases like 'Based solely on' or 'According to the archive'.",
    "- Keep the answer short, ideally 1-3 sentences unless the question clearly needs more detail."
  ];
}

const toArchiveSource = archiveSourceFromHit;

function buildArchiveOnlyAnswer(question: string, hits: Entry[]): string {
  if (!hits.length) {
    return localizeForQuestion(question, {
      zh: "我没有在本地 archive web 里找到足够强的直接匹配。",
      it: "Non ho trovato una corrispondenza diretta abbastanza forte nell'archive web locale.",
      en: "I could not find a strong direct match in the local archive web."
    });
  }

  return buildProvidedArchiveAnswer(question, hits.map(toArchiveSource));
}

function buildProvidedArchiveAnswer(question: string, sources: Source[]): string {
  if (!sources.length) return buildArchiveOnlyAnswer(question, []);
  return localizeForQuestion(question, {
    zh: "站内资料摘录（保留原文），可点击来源定位：",
    it: "Estratti dall'archivio (testo originale). Apri le fonti per localizzarli:",
    en: "Archive excerpts (original text). Open the sources to locate them:"
  }) + "\n\n" + archiveExcerpts(question, sources);
}

function getErrorMessage(cause: unknown) {
  const error = cause as ProviderError;
  return normalizeWhitespace(
    error?.message ||
      error?.response?.data?.error?.message ||
      error?.response?.data?.message ||
      error?.error?.message ||
      ""
  );
}

function isWebSearchUnavailableError(error: unknown) {
  if ((error as ProviderError)?.searchUnavailable) return true;
  const message = getErrorMessage(error).toLowerCase();
  if (!message) return false;
  return (
    message.includes("has not activated web search") ||
    message.includes("cc_content_plugin")
  );
}

function canonicalizeAnswerUnit(text: string) {
  return normalizeWhitespace(text)
    .toLowerCase()
    .replace(/[“”"'`´’]/g, "")
    .replace(/[.,!?;:()[\]{}\-_/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupeAnswerText(text: string) {
  const normalized = String(text || "").trim();
  if (!normalized) return "";

  const units = normalized
    .split(/\n{2,}|(?<=[。！？!?])\s+|(?<=[.?!])\s+/)
    .map((unit) => normalizeWhitespace(unit))
    .filter(Boolean);

  const seen = new Set();
  const deduped = [];
  for (const unit of units) {
    const canonical = canonicalizeAnswerUnit(unit);
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    deduped.push(unit);
  }

  return normalizeWhitespace(deduped.join(" "));
}

function extractResponseText(response: ModelResponse) {
  const directText = dedupeAnswerText(response?.output_text || "");
  if (directText) return directText;

  const assistantSegments = [];
  const fallbackSegments = [];

  for (const item of response?.output || []) {
    const isAssistantMessage = item?.type === "message" && item?.role === "assistant";
    for (const content of item?.content || []) {
      const text = normalizeWhitespace(content?.text || "");
      if (!text) continue;
      if (isAssistantMessage) assistantSegments.push(text);
      else fallbackSegments.push(text);
    }

    for (const block of item?.blocks || []) {
      const text = normalizeWhitespace(block?.text || "");
      if (!text) continue;
      if (isAssistantMessage) assistantSegments.push(text);
      else fallbackSegments.push(text);
    }
  }

  const preferred = assistantSegments.length ? assistantSegments : fallbackSegments;
  return dedupeAnswerText(preferred.join("\n\n"));
}

function extractWebSources(response: ModelResponse) {
  const sources = [];

  for (const item of response.output || []) {
    const actionSources = item?.action?.sources;
    if (Array.isArray(actionSources)) {
      for (const source of actionSources) {
        if (!source?.url) continue;
        if (!safeDomain(source.url) || isBlockedWebDomain(source.url)) continue;
        sources.push({
          kind: "web",
          title: source.title || safeDomain(source.url) || "Web source",
          domain: safeDomain(source.url) || "Web",
          url: source.url,
          snippet: normalizeWhitespace(source.snippet || source.excerpt || "")
        });
      }
    }

    for (const content of item?.content || []) {
      for (const annotation of content?.annotations || []) {
        if (annotation?.type !== "url_citation" || !annotation?.url) continue;
        if (!safeDomain(annotation.url) || isBlockedWebDomain(annotation.url)) continue;
        sources.push({
          kind: "web",
          title:
            annotation.title ||
            annotation.site_name ||
            safeDomain(annotation.url) ||
            "Web source",
          domain: annotation.site_name || safeDomain(annotation.url) || "Web",
          url: annotation.url,
          snippet: normalizeWhitespace(annotation.summary || "")
        });
      }
    }
  }

  return uniqueBy(sources, (source) => source.url).slice(0, MAX_SOURCE_CARDS);
}

function buildModelInput(question: string, history: Turn[], archiveHits: Entry[], webSearch = true) {
  const archiveRule = archiveHits.length
    ? "These are candidate records. Use only evidence that directly answers the latest question. Distinguish studies from completed events and planned budgets from actual spending."
    : "No strong local archive matches were found. You should use web search and answer only when you find directly relevant Kiruna-related evidence.";
  const freshnessRule = needsFreshWebContext(question)
    ? "This question explicitly asks for recent or current information, so you should use web search before answering."
    : "Use web search if the local archive context is not sufficient or if current developments would materially improve the answer.";

  return [
    "Conversation so far:",
    buildConversationContext(history),
    "",
    "Local archive context:",
    buildArchiveContext(archiveHits),
    "",
    "User question:",
    question,
    "",
    "Answer requirements:",
    "- Use the conversation to resolve follow-up questions. Do not treat earlier answers as evidence.",
    "- Prioritize the local Kiruna archive excerpts when they already answer the question.",
    `- ${archiveRule}`,
    webSearch ? `- ${freshnessRule}` : "- Use only supplied archive records. No live search is available. State any gaps in current information.",
    "- Keep the answer concise and factual.",
    "- If you are unsure, say what is uncertain.",
    "- Do not invent dates, figures, quotes, or sources.",
    ...(webSearch ? ["- When web search is used, let the built-in citations remain in the answer."] : []),
    ...buildResponseStyleRules(question)
  ].join("\n");
}



function generateArchiveHitAnswer(question: string, archiveHits: Entry[]): Answer {
  return generateProvidedArchiveAnswer(question, archiveHits.map(toArchiveSource));
}

function generateProvidedArchiveAnswer(question: string, providedSources: Partial<Source>[]): Answer {
  const archiveSources = uniqueBy((Array.isArray(providedSources) ? providedSources : [])
    .map((source, index) => sanitizeClientArchiveSource(source, index))
    .filter(source => source !== null)
    , (source) => getSourceTargetKey(source)).slice(0, MAX_SOURCE_CARDS);

  if (!archiveSources.length) {
    return {
      answer: "",
      sources: [],
      mode: "archive-missing",
      used_ai: false
    };
  }

  return {
    answer: buildProvidedArchiveAnswer(question, archiveSources),
    sources: archiveSources.map(stripSourceAnswerText),
    mode: "archive-only",
    used_ai: false
  };
}

async function generateAnswer(question: string, history: Turn[], archiveHits: Entry[]): Promise<Answer> {
  if (!ai.enabled || (!ai.webSearch && !archiveHits.length)) {
    if (archiveHits.length) return generateArchiveHitAnswer(question, archiveHits);
    return {
      answer: buildArchiveOnlyAnswer(
        question,
        archiveHits),
      sources: archiveHits.map(toArchiveSource).slice(0, MAX_SOURCE_CARDS),
      mode: "archive-only",
      used_ai: false
    };
  }

  function ask(webSearch: boolean): Promise<ModelResponse> {
    const instructions = "You are the Kiruna Archive assistant. Help users understand Kiruna, LKAB, urban relocation, heritage, mining, public discourse, Sami land questions, and related topics. Never fabricate facts or sources. Reply in the user's language and answer directly without meta framing.";
    return ai.request({
      instructions: instructions + (webSearch
        ? " Prefer the supplied archive context when it is enough. If you use web search, stay tightly anchored to Kiruna or directly connected LKAB/Norrbotten developments. Cite multiple sources when possible."
        : " Use only the supplied archive records. State any gaps. Never claim to have searched the web."),
      input: buildModelInput(question, history, archiveHits, webSearch),
      tools: webSearch ? [{
        type: "web_search",
        user_location: { type: "approximate", country: "SE", region: "Norrbotten", city: "Kiruna" }
      }] : undefined
    });
  }

  let response: ModelResponse;
  let webSearchUnavailable = false;
  try {
    response = await ask(ai.webSearch);
  } catch (error) {
    if (!ai.webSearch || !isWebSearchUnavailableError(error)) throw error;
    if (!archiveHits.length) {
      return {
        answer: "", sources: [], mode: "web-search-unavailable",
        used_ai: false, web_search_unavailable: true
      };
    }
    webSearchUnavailable = true;
    response = await ask(false);
  }

  if (response?.error?.message) {
    throw new Error(response.error.message);
  }

  const webSources = extractWebSources(response);
  const archiveSources = archiveHits.map(toArchiveSource);
  const sources = uniqueBy([...archiveSources, ...webSources], (source) => getSourceTargetKey(source))
    .slice(0, MAX_SOURCE_CARDS);

  const answerText = extractResponseText(response);

  return {
    answer: answerText || buildArchiveOnlyAnswer(question, archiveHits),
    sources,
    mode: webSources.length ? "hybrid" : "archive",
    used_ai: Boolean(answerText),
    error_detail: undefined,
    web_search_unavailable: webSearchUnavailable
  };
}

export {
  toArchiveSource, buildArchiveOnlyAnswer, buildProvidedArchiveAnswer,
  getErrorMessage, buildModelInput, generateArchiveHitAnswer, generateProvidedArchiveAnswer, generateAnswer
};
