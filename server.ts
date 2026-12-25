import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { ArchiveStore } from "./server/database.js";
import { Imports } from "./server/imports.js";
import { workspace } from "./server/workspace.js";
import { asksResidentViews, type Source } from "./lib/archive-search.mjs";
import { renderArchive } from "./lib/archive-data.mjs";
import { routeState, withWorkspace } from "./lib/route-state.mjs";
import express from "express";
import compression from "compression";
import { ensurePreview } from "./lib/previews.mjs";
import {
  PUBLIC_DIR, TIMELINE_FILE, PORT, ai, MAX_ARCHIVE_HITS, MAX_SOURCE_CARDS
} from "./server/config.js";
import { needsFreshWebContext, normalizeWhitespace, uniqueBy, getSourceTargetKey } from "./server/shared.js";
import { searchWeakWeb } from "./server/web.js";
import {
  buildChunks, renderArchiveScripts, setArchiveChunks, archiveChunkCount, searchArchive,
  sanitizeClientArchiveSource, stripSourceAnswerText
} from "./server/archive.js";
import {
  type Answer, toArchiveSource, buildArchiveOnlyAnswer, buildProvidedArchiveAnswer,
  getErrorMessage, generateProvidedArchiveAnswer, generateAnswer
} from "./server/answer.js";

const store = await ArchiveStore.open(process.env.ARCHIVE_DB || "storage/archive.sqlite");
const bindHost = process.env.ARCHIVE_BIND_HOST || (process.env.NODE_ENV==='production' ? '0.0.0.0':'127.0.0.1');
const allowImports = process.env.WORKPLACE_IMPORTS === 'true' ||
  (process.env.WORKPLACE_IMPORTS !== 'false' && ['127.0.0.1','localhost','::1'].includes(bindHost));
const base = store.snapshot();
const workspaceEnabled = process.env.WORKSPACE_ENABLED !== "false";
const template = await readFile(new URL("./server/index.template.html",import.meta.url), "utf8");
const timeline = await readFile(TIMELINE_FILE,"utf8");
const textUtilities = await readFile(new URL("./public/js/generated/text.js", import.meta.url), "utf8");
let routes: ReturnType<typeof routeState>;
let index = '', publicIndex = '', dataScript = '', searchScript = '', legacyScript = '';

// Prepare the derived views inside the write transaction. Publish them together after commit.
function prepare(snapshot: typeof base) {
  const {inside} = snapshot;
  const hasImported = inside.EVENTS.some(e=>e.cat==='imported');
  const html = renderArchive(template,snapshot)
    .replace('<html ', ai.enabled ? `<html data-chat-provider="${ai.provider}" ` : '<html ')
    .replace('<!-- imported-filter -->',hasImported ? '<button class="era-opt" data-era="imported">Imported</button>' : '')
    .replace('<!-- imported-legend -->',hasImported ? '<div class="leg-row"><div class="leg-dot" style="background:#656d78"></div>Imported</div>' : '');
  const localPage = withWorkspace(html, workspaceEnabled ? "" : undefined);
  const publicPage = workspaceEnabled ? withWorkspace(html, "https://kirunas.space") : localPage;
  const chunks = buildChunks(localPage,timeline,snapshot);
  const nextRoutes = routeState("http://archive.local/",inside.RANGE);
  const {records, legacy, search} = renderArchiveScripts(snapshot, chunks, textUtilities);
  return () => {
    routes = nextRoutes;
    index = localPage;
    publicIndex = publicPage;
    dataScript = records;
    legacyScript = legacy;
    searchScript = search;
    setArchiveChunks(chunks);
    recentAnswers.clear();
  };
}
// Only reuse successful standalone public lookups, never conversations or imported records.
const recentAnswers = new Map<string, {expires: number; result: Promise<Answer>}>();

async function reuseAnswer(key: string, generate: () => Promise<Answer>) {
  const cached = recentAnswers.get(key);
  if (cached && cached.expires > Date.now()) return cached.result;
  if (recentAnswers.size >= 128) recentAnswers.delete(recentAnswers.keys().next().value!);
  const entry = {expires: Date.now() + 15 * 60_000, result: generate()};
  recentAnswers.set(key, entry);
  let keep = false;
  try {
    const reply = await entry.result;
    keep = reply.used_ai && reply.mode === "hybrid" && !reply.web_search_unavailable;
    return reply;
  } finally {
    if (!keep && recentAnswers.get(key) === entry) recentAnswers.delete(key);
  }
}
const app = express();
// Keep old page bookmarks working without redirecting health checks, assets or API traffic.
app.get('*', (req, res, next) => {
  if (req.hostname !== 'kirunaarchivechatbot-production.up.railway.app' || !req.originalUrl.startsWith('/')) return next();
  if (['/workplace', '/workspace', '/index.html'].includes(req.path.replace(/\/$/, '')) ||
      routes.isKnown(new URL(req.originalUrl, 'http://archive.local'))) {
    return res.redirect(308, 'https://kirunas.space' + req.originalUrl);
  }
  next();
});
const imports = workspaceEnabled && allowImports ? new Imports(store.db,base) : undefined;
prepare(imports?.snapshot() ?? base)();
if (imports) {
  app.use('/api/workspace/imports',express.json({limit:'12mb'}));
  store.includeImports();
}
// Even read-only installations and older bookmarks must see the SQLite snapshot.
app.get(['/js/generated/data.js','/js/generated/archive-index.js','/js/archive-data.js','/js/outside-data.js'], (req,res)=>{
  const body = req.path.endsWith('/archive-index.js') ? searchScript :
    req.path.endsWith('/data.js') ? dataScript : legacyScript;
  res.type('js').set({'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'}).send(body);
});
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
  app.get("/workspace", (_req,res)=>res.redirect(308,"/workplace"));
  app.get("/workplace", (_req, res) => res.set("Cache-Control", "no-store").sendFile(page));
  app.use("/api/workspace", workspace(store, process.env.RESEARCH_URL || "", imports?.router(prepare)));
}
// Serve the configured home page even for bookmarks to the raw template.
app.get("/index.html", (_req, res) => res.redirect(308, "/"));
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

function answerResponse(result: Answer) {
  const {answer, sources, mode, used_ai, error_detail, web_search_unavailable} = result;
  return {answer, sources, mode, used_ai, error_detail, offer_google: result.offer_google === true, web_search_unavailable: web_search_unavailable === true};
}

app.post("/api/archive-answer", async (req, res) => {
  const question = normalizeWhitespace(req.body?.question || "");
  const sources: Partial<Source>[] = Array.isArray(req.body?.sources) ? req.body.sources : [];

  try {
    const result = generateProvidedArchiveAnswer(question, sources);
    return res.json(answerResponse(result));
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

function questionKey(question: string) {
  const text = normalizeWhitespace(question).replace(/[?？]+$/, "").trim();
  if (asksResidentViews(text) && /\bKiruna\b/i.test(text)) {
    return text.replace(/\b(?:questo trasferimento|il trasferimento della città)$/iu, "il trasferimento della città");
  }
  return text;
}

app.post("/api/chat", async (req, res) => {
  const question = normalizeWhitespace(req.body?.question || "");
  const history = Array.isArray(req.body?.history) ? req.body.history : [];

  try {
    const archiveHits = searchArchive(question, MAX_ARCHIVE_HITS);
    // Keep self-hosted imports out of external model prompts. They remain navigable locally.
    const modelHits = ai.provider === "ollama" ? archiveHits : archiveHits.filter(hit => !hit.imported);
    const webSearch = req.body.webSearch !== false && ai.webSearch;
    const key = questionKey(question);
    const standalone = !history.length || (history[0]?.role === "user" &&
      history.every((turn: {role:string; text:string}) => turn.role !== "user" || questionKey(turn.text) === key));
    const reuse = standalone && webSearch && !needsFreshWebContext(question) &&
      modelHits.length > 0 && !archiveHits.some(hit => hit.imported);
    const digest = reuse ? createHash("sha256").update(JSON.stringify([key, modelHits.map(hit => hit.sectionId)])).digest("hex") : "";
    const result = reuse
      ? await reuseAnswer(digest, () => generateAnswer(question, [], modelHits, webSearch))
      : await generateAnswer(question, history, modelHits, webSearch);
    if (modelHits.length !== archiveHits.length) {
      const imports = archiveHits.filter(hit => hit.imported).map(hit => ({...toArchiveSource(hit), domain:"Workplace"}));
      result.sources = [...imports, ...result.sources].slice(0, MAX_SOURCE_CARDS);
    }
    return res.json(answerResponse(result));
  } catch (error) {
    const status = Number((error as {status?: number})?.status);
    console.error("AI request failed", ai.provider, status || "unavailable");
    const archiveHits = searchArchive(question, MAX_ARCHIVE_HITS);
    return res.status(status === 429 ? 429 : 500).json({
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
  res.type("html").send(req.hostname === "kirunas.space" ? publicIndex : index);
});
app.use((error: {type?: string}, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error.type === 'entity.parse.failed') return res.status(400).json({error:'Invalid JSON request body.'});
  if (error.type === 'entity.too.large') return res.status(413).json({error:'Request body is too large.'});
  console.error(error);
  res.status(500).json({error:'Internal server error.'});
});

app.listen({port:PORT, host:bindHost}, () => {
  console.log(`Kiruna chat server running on http://localhost:${PORT}`);
});
