import "dotenv/config";
import { configureAI } from "./ai.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const INDEX_FILE = path.join(PUBLIC_DIR, "index.html");
const TIMELINE_FILE = path.join(PUBLIC_DIR, "timeline.html");

const PORT = Number(process.env.PORT || 3000);
const ai = configureAI(process.env);
if (ai.problem && (process.env.AI_PROVIDER || process.env.ARK_API_KEY)) {
  console.warn(`Archive-only mode. ${ai.problem}.`);
}
const MAX_ARCHIVE_HITS = 4;
const MAX_HISTORY_TURNS = 6;
const MAX_SOURCE_CARDS = 6;
const BLOCKED_WEB_DOMAINS = ["reddit.com", "quora.com"];
const MAX_WEAK_WEB_SOURCES = 8;

export {
  PUBLIC_DIR, INDEX_FILE, TIMELINE_FILE,
  PORT, ai,
  MAX_ARCHIVE_HITS, MAX_HISTORY_TURNS, MAX_SOURCE_CARDS,
  BLOCKED_WEB_DOMAINS, MAX_WEAK_WEB_SOURCES
};
