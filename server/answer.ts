import type { Entry, Source } from "../lib/archive-search.mjs";
interface Turn { role: "user" | "assistant"; text: string }
export interface Answer {
  answer: string; sources: Source[]; mode: string; used_ai: boolean;
  offer_google?: boolean; web_search_unavailable?: boolean; error_detail?: string;
}
interface ProviderError {
  status?: number; param?: string; message?: string; searchUnavailable?: boolean; error?: {message?: string};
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
import { archiveSourceFromHit, archiveExcerpts, localizeForQuestion, asksResidentViews } from "../lib/archive-search.mjs";
import { ai, MAX_HISTORY_TURNS, MAX_SOURCE_CARDS } from "./config.js";
import {
  normalizeWhitespace, safeDomain, isBlockedWebDomain, uniqueBy, getSourceTargetKey, needsFreshWebContext
} from "./shared.js";
import {
  buildArchiveContext, searchArchive, sanitizeClientArchiveSource, stripSourceAnswerText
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
  const {status, param} = (error || {}) as ProviderError;
  const message = getErrorMessage(error).toLowerCase();
  if ((status === 400 || status === 422) && /web[ _-]?search|tools?\b/i.test(message + " " + param)) return true;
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

function extractWebSources(response: ModelResponse, answer: string) {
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

  // Providers also return unused search candidates. Rank cited URLs before applying the card limit.
  const text = answer.toLowerCase();
  function priority(source: Source) {
    if (answer.includes(source.url)) return 3;
    if (text.includes(safeDomain(source.url))) return 2;
    if (source.domain.length >= 4 && text.includes(source.domain.toLowerCase())) return 1;
    return 0;
  }
  return uniqueBy(sources, (source) => source.url)
    .sort((a,b) => priority(b) - priority(a)).slice(0, MAX_SOURCE_CARDS);
}

const archiveGap = "[ARCHIVE_GAP]";

function buildModelInput(question: string, history: Turn[], archiveHits: Entry[], webSearch = true, background: Entry[] = []) {
  const archiveRule = archiveHits.length
    ? "These are candidate records. Use only evidence that directly answers the latest question. Distinguish studies from completed events and planned budgets from actual spending."
    : "No direct match. Use the background only where relevant. Do not present it as proof of the missing detail or force unrelated Kiruna facts into the answer.";
  const freshnessRule = needsFreshWebContext(question)
    ? "This question explicitly asks for recent or current information, so you should use web search before answering."
    : "Check the web for a relevant supplement. Include only directly supported details that add to or update the archive.";

  return [
    "Conversation so far:",
    buildConversationContext(history),
    "",
    "Local archive context:",
    buildArchiveContext(archiveHits),
    ...(background.length ? ["Related archive background (not a direct match):", buildArchiveContext(background)] : []),
    "",
    "User question:",
    question,
    "",
    "Answer requirements:",
    "- Use the conversation to resolve follow-up questions. Do not treat earlier answers as evidence.",
    "- Start with the key fact and date from the most relevant local records. Keep these facts consistent across rephrasings. Leave out unrelated excerpts.",
    ...(asksResidentViews(question) ? [
      "- For resident views, first summarize the documented priorities in the survey results and when they were collected or compiled. Distinguish the original survey from the published results. Never infer majority approval from individual views or from an event taking place."
    ] : []),
    `- ${archiveRule}`,
    webSearch ? `- ${freshnessRule}` : "- Use only supplied archive records. No live search is available. State any gaps in current information.",
    "- When the archive alone cannot fully answer, give 1–2 sentences with the most useful verified facts and identify anything still unknown. Do not suggest another search or ask about Google. The interface handles that.",
    `- If the supplied archive alone is insufficient, prefix the reply with ${archiveGap} even if web search fills the gap.`,
    "- For an open-ended question or opinion, lead with one thoughtful interpretation in plain language. Support it with one or two specific details. Do not list missing topics or add a disclaimer about personal opinions.",
    "- The excerpts are a small sample. Never claim that the archive lacks a record. If a requested fact is missing, say only that these excerpts do not establish it.",
    "- When there is no relevant evidence at all, name the specific missing information. Do not invent a connection.",
    "- If you are unsure, say what is uncertain.",
    "- Do not invent dates, figures, quotes, or sources.",
    ...(webSearch ? [
      "- After the archive findings, give at most one concise update from a reliable web source. Specify its date and attribute it. Keep built-in URL citations. Do not mix recent reporting with historical survey results."
    ] : []),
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

async function generateAnswer(question: string, history: Turn[], archiveHits: Entry[], requestWebSearch = false): Promise<Answer> {
  if (!ai.enabled) {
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

  const webEnabled = ai.webSearch && requestWebSearch;
  const needsMore = !archiveHits.length || needsFreshWebContext(question);
  // A weak match can inform the answer without becoming a direct citation.
  const background = archiveHits.length ? [] :
    searchArchive(question, 2, {allowFallback:true}).filter(hit => !hit.imported);
  if (!archiveHits.length && !background.length) {
    background.push(...searchArchive("Kiruna", 4).filter(hit => !hit.imported));
  }
  function ask(webSearch: boolean): Promise<ModelResponse> {
    const instructions = "You are the Kiruna Archive assistant. Help users understand Kiruna, LKAB, urban relocation, heritage, mining, public discourse, Sami land questions, and related topics. Never fabricate facts or sources. You see only a sample, so never claim that the whole archive lacks information. Reply directly in the user's language in 1–3 short sentences. Do not introduce the answer with a reference to the archive.";
    return ai.request({
      instructions: instructions + (webSearch
        ? " Use the supplied archive as the primary evidence. Search for supplementary evidence related to Kiruna. Present local findings first, then any verified update with a URL citation. Never present search results as archive findings."
        : " Use only the supplied archive records. State any gaps. Never claim to have searched the web."),
      input: buildModelInput(question, history, archiveHits, webSearch, background),
      requireSearch: webSearch,
      tools: webSearch ? [{
        type: "web_search",
        user_location: { type: "approximate", country: "SE", region: "Norrbotten", city: "Kiruna" }
      }] : undefined
    });
  }

  let response: ModelResponse;
  let webSearchUnavailable = false;
  try {
    response = await ask(webEnabled);
  } catch (error) {
    if (!webEnabled || !isWebSearchUnavailableError(error)) throw error;
    webSearchUnavailable = true;
    response = await ask(false);
  }

  if (response?.error?.message) {
    throw new Error(response.error.message);
  }

  const text = extractResponseText(response);
  const webSources = webEnabled && !webSearchUnavailable ? extractWebSources(response, text) : [];
  const gap = text.includes(archiveGap) || !text;
  const archiveSources = archiveHits.map(toArchiveSource);
  const sources = uniqueBy([...archiveSources, ...webSources], (source) => getSourceTargetKey(source))
    .slice(0, MAX_SOURCE_CARDS);

  let answerText = text.replaceAll(archiveGap, "").trim();
  for (const source of sources) {
    if (source.kind === "web") {
      answerText = answerText.replaceAll(`(${source.url})`, `(${safeDomain(source.url)})`);
    }
  }

  return {
    answer: answerText || buildArchiveOnlyAnswer(question, archiveHits),
    sources,
    mode: webSources.length ? "hybrid" : "archive",
    offer_google: webEnabled || gap || needsMore,
    used_ai: Boolean(answerText),
    error_detail: undefined,
    web_search_unavailable: webSearchUnavailable
  };
}

export {
  toArchiveSource, buildArchiveOnlyAnswer, buildProvidedArchiveAnswer,
  getErrorMessage, buildModelInput, generateArchiveHitAnswer, generateProvidedArchiveAnswer, generateAnswer
};
