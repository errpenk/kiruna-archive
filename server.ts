import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { ArchiveStore } from "./server/database.js";
import { workspace } from "./server/workspace.js";
import type { Source } from "./lib/archive-search.mjs";
import { loadArchiveData } from "./lib/archive-data.mjs";
import { routeState } from "./lib/route-state.mjs";
import express from "express";
import compression from "compression";
import { ensurePreview } from "./lib/previews.mjs";
import {
  PUBLIC_DIR, INDEX_FILE, PORT, ai, MAX_ARCHIVE_HITS, MAX_SOURCE_CARDS
} from "./server/config.js";
import { normalizeWhitespace, uniqueBy, getSourceTargetKey } from "./server/shared.js";
import { searchWeakWeb } from "./server/web.js";
import {
  initializeArchiveChunks, archiveChunkCount, searchArchive,
  sanitizeClientArchiveSource, stripSourceAnswerText
} from "./server/archive.js";
import {
  toArchiveSource, buildArchiveOnlyAnswer, buildProvidedArchiveAnswer,
  getErrorMessage, generateArchiveHitAnswer, generateProvidedArchiveAnswer, generateAnswer
} from "./server/answer.js";

const data = await loadArchiveData();
const store = new ArchiveStore(process.env.ARCHIVE_DB || "storage/archive.sqlite", data);
const routes = routeState("http://archive.local/", data.inside.RANGE);
const workspaceEnabled = process.env.WORKSPACE_ENABLED === "true" ||
  (process.env.WORKSPACE_ENABLED === undefined && process.env.NODE_ENV !== "production" && !process.env.RAILWAY_SERVICE_ID);
const index = (await readFile(INDEX_FILE, "utf8")).replace("<!-- workspace-link -->",
  workspaceEnabled ? '<a href="/workspace" class="nbadge filled workspace-link" aria-label="Research Workspace" title="Research Workspace"><span>Research Workspace</span> →</a>' : "");
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use('/api', (req, res, next) => {
  const endpoint = req.path.toLowerCase().replace(/\/$/, '');
  if (req.method !== 'POST' || !['/chat','/archive-answer','/weak-web-search'].includes(endpoint)) return next();
  if (typeof req.body?.question !== 'string' || !req.body.question.trim() || req.body.question.length > 4000) {
    return res.status(400).json({error:'Question must be a non-empty string of at most 4000 characters.'});
  }
  if (req.body.history !== undefined && (!Array.isArray(req.body.history) || req.body.history.length > 48 ||
      req.body.history.some((turn: {role: string; text: string}) => !turn || !['user','assistant'].includes(turn.role) || typeof turn.text !== 'string' || turn.text.length > 12000))) {
    return res.status(400).json({error:'History must contain at most 48 user/assistant turns with text of at most 12000 characters.'});
  }
  if (req.body.sources !== undefined && (!Array.isArray(req.body.sources) || req.body.sources.length > MAX_SOURCE_CARDS ||
      req.body.sources.some((source: unknown) => !source || typeof source !== 'object' || Array.isArray(source)))) {
    return res.status(400).json({error:`Sources must contain at most ${MAX_SOURCE_CARDS} source objects.`});
  }
  next();
});

// Keep chat and other API responses outside the static compression middleware.
app.get(/^\/previews\/(inside|outside)-(\d{3,16})\.webp$/, async (req, res, next) => {
  const { 0: source, 1: id } = req.params;
  try {
    res.sendFile(await ensurePreview(PUBLIC_DIR, source, id));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return res.sendStatus(404);
    next(error);
  }
});
app.use(compression({ filter: (req, res) =>
  !req.path.startsWith("/api/") && compression.filter(req, res)
}));
if (workspaceEnabled) {
  const page = fileURLToPath(new URL("./workspace.html", import.meta.url));
  app.get("/workspace", (_req, res) => res.sendFile(page));
  app.use("/api/workspace", workspace(store, process.env.RESEARCH_URL || ""));
}
app.use(express.static(PUBLIC_DIR, { index: false }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    database: "sqlite",
    revision: process.env.RAILWAY_GIT_COMMIT_SHA || undefined,
    provider: ai.provider,
    model: ai.model,
    aiEnabled: ai.enabled,
    webSearchEnabled: ai.webSearch,
    configurationIssue: ai.problem,
    hasArkKey: ai.hasArkKey,
    hasArkModel: ai.provider === "ark" && Boolean(ai.model),
    archiveChunks: archiveChunkCount()
  });
});

app.post("/api/weak-web-search", async (req, res) => {
  const question = normalizeWhitespace(req.body?.question || "");


  try {
    const sources = await searchWeakWeb(question);
    return res.json({
      ok: true,
      sources
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: "Weak web search failed.",
      sources: []
    });
  }
});

app.post("/api/archive-answer", async (req, res) => {
  const question = normalizeWhitespace(req.body?.question || "");
  const sources: Partial<Source>[] = Array.isArray(req.body?.sources) ? req.body.sources : [];


  try {
    const result = generateProvidedArchiveAnswer(question, sources);
    return res.json({
      answer: result.answer,
      sources: result.sources,
      mode: result.mode,
      used_ai: result.used_ai,
      error_detail: result.error_detail,
      web_search_unavailable: result.web_search_unavailable === true
    });
  } catch (error) {
    const errorMessage = getErrorMessage(error);
    console.error("Archive answer failed:", errorMessage || error);
    const safeSources = uniqueBy(sources
      .map((source, index) => sanitizeClientArchiveSource(source, index))
      .filter(source => source !== null)
      , (source) => getSourceTargetKey(source)).slice(0, MAX_SOURCE_CARDS);
    return res.status(500).json({
      error: "The archive assistant could not complete the request.",
      error_detail: errorMessage || undefined,
      answer: buildProvidedArchiveAnswer(
        question,
        safeSources),
      sources: safeSources.map(stripSourceAnswerText),
      mode: "archive-fallback",
      used_ai: false
    });
  }
});

app.post("/api/chat", async (req, res) => {
  const question = normalizeWhitespace(req.body?.question || "");
  const history = Array.isArray(req.body?.history) ? req.body.history : [];


  try {
    const archiveHits = searchArchive(question, MAX_ARCHIVE_HITS);
    const result = await generateAnswer(question, history, archiveHits);
    if (result.mode === "web-search-unavailable" && !archiveHits.length) {
      const fallbackArchiveHits = searchArchive(question, MAX_ARCHIVE_HITS, { allowFallback: true });
      if (fallbackArchiveHits.length) {
        const archiveFallback = generateArchiveHitAnswer(question, fallbackArchiveHits);
        return res.json({
          answer: archiveFallback.answer,
          sources: archiveFallback.sources,
          mode: archiveFallback.mode,
          used_ai: archiveFallback.used_ai,
          error_detail: result.error_detail,
          web_search_unavailable: true
        });
      }
    }

    return res.json({
      answer: result.answer,
      sources: result.sources,
      mode: result.mode,
      used_ai: result.used_ai,
      error_detail: result.error_detail,
      web_search_unavailable: result.web_search_unavailable === true
    });
  } catch (error) {
    console.error("AI request failed", ai.provider, Number((error as {status?: number})?.status) || "unavailable");
    const archiveHits = searchArchive(question, MAX_ARCHIVE_HITS);
    return res.status(500).json({
      error: "The assistant could not complete the request.",
      answer: buildArchiveOnlyAnswer(
        question,
        archiveHits),
      sources: archiveHits.map(toArchiveSource).slice(0, MAX_SOURCE_CARDS),
      mode: "archive-fallback",
      used_ai: false
    });
  }
});

app.use('/api', (_req, res) => res.status(404).json({error:'Unknown API endpoint.'}));
app.get('*', (req, res) => {
  const url = new URL(req.originalUrl, 'http://archive.local');
  if (!routes.isKnown(url)) return res.status(404).send('Not found.');
  const canonical = routes.format(routes.parse(url));
  if (canonical !== req.originalUrl) return res.redirect(308, canonical);
  res.type("html").send(index);
});
app.use((error: {type?: string}, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error.type === 'entity.parse.failed') return res.status(400).json({error:'Invalid JSON request body.'});
  if (error.type === 'entity.too.large') return res.status(413).json({error:'Request body is too large.'});
  console.error(error);
  res.status(500).json({error:'Internal server error.'});
});


await initializeArchiveChunks(store.snapshot(data));

app.listen(PORT, () => {
  console.log(`Kiruna chat server running on http://localhost:${PORT}`);
});
