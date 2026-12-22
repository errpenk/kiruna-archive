import { section } from './view-source.mjs';
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import vm from "node:vm";
import { configureAI } from "../server/ai.js";

test("configuration isolates Ark credentials and refuses incomplete setups", () => {
  const legacy = { ARK_API_KEY: "legacy", ARK_ENDPOINT_ID: "ep-123" };
  assert.equal(configureAI(legacy).model, "ep-123");
  assert.equal(configureAI(legacy).enabled, true);
  assert.equal(configureAI({ ...legacy, AI_PROVIDER: "disabled" }).enabled, false);
  assert.equal(configureAI({}).enabled, false);
  for (const AI_PROVIDER of ["openai", "gemini", "deepseek", "unknown", "compatible"]) {
    assert.equal(configureAI({ ...legacy, AI_PROVIDER, AI_MODEL: "demo" }).enabled, false);
  }
  assert.equal(configureAI({ AI_PROVIDER: "ollama", AI_MODEL: "demo" }).enabled, true);
  assert.equal(configureAI({ AI_PROVIDER: "compatible", AI_MODEL: "demo", AI_BASE_URL: "file:///tmp" }).enabled, false);
  assert.equal(configureAI({ AI_PROVIDER: "openai", AI_API_KEY: "test", AI_MODEL: "demo", AI_WEB_SEARCH: "false" }).webSearch, false);
});

test("provider defaults use the expected API roots without any network calls", async t => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const [provider, endpoint] of Object.entries({
    openai: "https://api.openai.com/v1/responses",
    gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    deepseek: "https://api.deepseek.com/chat/completions",
    ollama: "http://127.0.0.1:11434/v1/chat/completions"
  })) {
    const ai = configureAI({ AI_PROVIDER: provider, AI_MODEL: "demo", AI_API_KEY: "test" });
    await ai.request({ instructions: "Test", input: "Test" });
    assert.equal(mock.mock.calls.at(-1).arguments[0], endpoint);
  }
});

test("browser recognizes keyless AI and honors explicit disabled mode", async () => {
  const js = await section('chat/api','requests');
  for (const aiEnabled of [true, false]) {
    const context = {
      URL, AbortController, setTimeout, clearTimeout, navigator: { onLine: true },
      document: { baseURI: "http://localhost/" },
      window: { location: new URL("http://localhost/chat"), KirunaText: { escape: String } },
      fetch: async () => ({ ok: true, json: async () => ({ provider: "ollama", aiEnabled,
        hasArkKey: !aiEnabled, hasArkModel: !aiEnabled }) })
    };
    vm.runInNewContext(js, context);
    assert.equal(await context.hasLiveChatApi(), aiEnabled);
  }
});

test("Ark search can take longer than the old 30 second timeout", async () => {
  const timers = [];
  const context = {
    URL, AbortController, setTimeout: (_,ms) => timers.push(ms), clearTimeout() {},
    navigator: { onLine: true }, document: { baseURI: "https://kirunas.space/" },
    window: { location: new URL("https://kirunas.space/chat") },
    fetch: async () => Response.json({ provider: "ark", aiEnabled: true })
  };
  vm.runInNewContext(await section('chat/api','requests'),context);
  assert.equal(await context.hasLiveChatApi(), true);
  await context.requestAssistantPayload('/api/chat',{question:'Kiruna'});
  assert.deepEqual(timers,[4000,90000]);
});

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

for (const provider of ["ark", "openai", "gemini", "deepseek", "ollama", "compatible", "disabled"]) {
  test(`chat via ${provider} keeps archive links and uses only its configured endpoint`, async t => {
    const calls = [];
    let failure = 0;
    let partial = false;
    const upstream = createServer(async (req, res) => {
      let text = "";
      for await (const chunk of req) text += chunk;
      calls.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(text) });
      res.writeHead(failure || 200, { "content-type": "application/json" });
      if (failure) {
        res.end(JSON.stringify({ error: { message: "Unsupported web_search fixture-secret" } }));
        failure = 0;
        return;
      }
      if (partial) {
        partial = false;
        res.end(JSON.stringify({output_text: "[ARCHIVE_GAP] The plan mentions relocation."}));
        return;
      }
      res.end(JSON.stringify(req.url.endsWith("/responses")
        ? { output: [{ type: "message", role: "assistant", content: [{
          type: "output_text", text: "Test response.", annotations: [{
            type: "url_citation", title: "Test citation", url: "https://example.com/kiruna"
          }]
        }] }] }
        : { choices: [{ message: { content: "Test response." } }] }));
    });
    const base = `http://127.0.0.1:${await listen(upstream)}/v1/`;
    t.after(() => upstream.close());
    const probe = createServer();
    const port = await listen(probe);
    await new Promise(resolve => probe.close(resolve));
    const app = spawn(process.execPath, ["server.js"], {
      cwd: new URL("..", import.meta.url), stdio: "ignore",
      env: { ...process.env, ARCHIVE_DB: ":memory:", PORT: String(port), AI_PROVIDER: provider, AI_MODEL: "test-model",
        AI_API_KEY: "fixture-secret", AI_BASE_URL: base, AI_WEB_SEARCH: "true", ARK_API_KEY: "old-key" }
    });
    t.after(() => app.kill());
    const url = `http://127.0.0.1:${port}/api/`;
    let health;
    for (let i = 0; i < 80 && !health; i++) {
      health = await fetch(url + "health").then(res => res.json()).catch(() => null);
      if (!health) await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(health?.provider, provider);
    assert.equal(health.aiEnabled, provider !== "disabled");
    assert.ok(!JSON.stringify(health).includes(base) && !JSON.stringify(health).includes("fixture-secret"));
    const chat = (question="What is Vision 2099?") => fetch(url + "chat", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, webSearch: true, history: [{ role: "user", text: "Urban planning" }] })
    }).then(res => res.json());
    const result = await chat();
    assert.equal(result.sources[0].locator.docIdx, 4);
    if (provider === "disabled") {
      assert.equal(calls.length, 0);
      assert.equal(result.used_ai, false);
      return;
    }
    assert.equal(result.used_ai, true);
    assert.equal(result.answer, "Test response.");
    const { path, auth, body } = calls[0];
    assert.equal(auth, provider === "ollama" ? undefined : "Bearer fixture-secret");
    assert.equal(body.model, "test-model");
    assert.match(JSON.stringify(body), /Century-long urban vision/);
    assert.match(JSON.stringify(body), /Urban planning/);
    if (provider === "ark" || provider === "openai") {
      assert.equal(path, "/v1/responses");
      assert.equal(body.tools[0].type, "web_search");
      assert.ok(result.sources.some(s => s.url === "https://example.com/kiruna"));
    } else {
      assert.equal(path, "/v1/chat/completions");
      assert.match(body.messages[1].content, /No live search/);
      assert.equal(body.tools, undefined);
      const miss = await fetch(url + "chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: "What is quantum banana teleportation?" })
      }).then(res => res.json());
      assert.equal(miss.used_ai, true);
      assert.equal(miss.offer_google, true);
      assert.equal(calls.length, 2);
      assert.match(calls.at(-1).body.messages[1].content, /Related archive background/);
    }
    if (provider === "openai") {
      failure = 400;
      const retry = await chat();
      assert.equal(retry.used_ai, true);
      assert.equal(retry.web_search_unavailable, true);
      assert.equal(calls.length, 3);
      assert.equal(calls.at(-1).body.tools, undefined);
      assert.match(calls.at(-1).body.input, /No live search/);
    }
    if (provider === "openai" || provider === "ark") {
      const start = calls.length;
      partial = true;
      const revised = await chat();
      assert.equal(calls.length, start + 2);
      assert.equal(calls.at(-1).body.tool_choice, "required");
      assert.equal(revised.answer, "Test response.");
      assert.equal(revised.offer_google, true);
      assert.ok(revised.sources.some(s => s.locator) && revised.sources.some(s => s.kind === "web"));
      for (const question of ["基律纳教堂现在开放吗？","La chiesa di Kiruna è aperta oggi?"]) {
        partial = true;
        const current = await chat(question);
        assert.equal(current.offer_google, true);
        assert.equal(calls.at(-1).body.tool_choice, "required");
        assert.equal(current.answer, "The plan mentions relocation.");
      }
      assert.equal(calls.length, start + 4);
    }
    if (provider === "compatible") {
      failure = 401;
      const fallback = await chat();
      assert.equal(fallback.used_ai, false);
      assert.equal(fallback.sources[0].locator.docIdx, 4);
      assert.ok(!JSON.stringify(fallback).includes("fixture-secret"));
    }
  });
}
