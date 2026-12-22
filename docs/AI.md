# Choose the chat provider

The person running the archive selects one provider for the whole site. Visitors never need to enter a key. The default is local archive search, which requires no model or AI service.

## Switch providers

1. In the folder containing `compose.yaml`, copy `.env.example` to `.env` if you do not already have one.
2. Edit the existing lines in `.env`. Choose a row below, set `AI_MODEL` to an exact model ID available to your account or local server, and replace the key and URL together when switching. Keep `AI_BASE_URL` empty to use a built-in endpoint.
3. Run `docker compose up -d --wait` and refresh the chat page. When upgrading from the first Docker version, add `--build` the first time. For a Node.js installation restart `npm start`.

| AI_PROVIDER | AI_MODEL | AI_API_KEY | Built-in endpoint |
| --- | --- | --- | --- |
| `disabled` | Leave empty | Leave empty | No model calls |
| `ark` | Ark model or endpoint ID | Ark key | Ark SDK default |
| `openai` | Responses API model | OpenAI API key | `https://api.openai.com/v1` |
| `gemini` | Gemini model | Gemini API key | `https://generativelanguage.googleapis.com/v1beta/openai` |
| `deepseek` | DeepSeek model | DeepSeek API key | `https://api.deepseek.com` |
| `ollama` | Installed model tag | Ignored | Docker Desktop host on port 11434, or localhost for Node.js |
| `compatible` | Server model ID | If required | Set `AI_BASE_URL` to the server's API root |

The [OpenAI integration](https://developers.openai.com/api/docs/quickstart) uses Responses. [Gemini](https://ai.google.dev/gemini-api/docs/openai), [DeepSeek](https://api-docs.deepseek.com/), [Ollama](https://docs.ollama.com/api/openai-compatibility) and compatible servers use Chat Completions. Supply the API root including any version prefix such as `/v1`. The app adds the operation path.

### Example for a local model

Start Ollama on the host first. Replace the sample tag with a model shown by `ollama list`.

```dotenv
AI_PROVIDER=ollama
AI_MODEL=qwen3:8b
AI_API_KEY=
AI_BASE_URL=
```

Compose uses [host.docker.internal](https://docs.docker.com/desktop/features/networking/networking-how-tos/) to reach the host on Docker Desktop. If Ollama runs elsewhere, including on a separate Linux host or container, set `AI_BASE_URL` to a reachable address such as `http://ollama:11434/v1` for a service named ollama on the same Docker network. The archive image does not install Ollama or download a model.

### Example for a cloud model

Replace both placeholders with values from the same provider. This example disables live web search.

```dotenv
AI_PROVIDER=openai
AI_MODEL=your-model-id
AI_API_KEY=your-api-key
AI_BASE_URL=
AI_WEB_SEARCH=false
```

Keep `.env` private. Chat sends the question, recent turns and matching excerpts to the selected server. Only use trusted endpoints. Use HTTPS for remote services. Clear old values before switching and start a fresh chat if you do not want earlier turns sent to the new provider. Cloud requests and web searches may incur charges.

### Existing Ark installations

You can keep your existing `ARK_API_KEY`, `ARK_MODEL` or `ARK_ENDPOINT_ID`, and optional `ARK_BASE_URL` with `AI_PROVIDER` unset. A non-empty `ARK_MODEL` takes precedence over the endpoint ID. For the new format, set `AI_PROVIDER=ark`, `AI_API_KEY` and `AI_MODEL` together. Explicit `AI_PROVIDER=disabled` turns off model requests even with old Ark credentials present.

## Check the result

Open [API health](http://127.0.0.1:3000/api/health) using your configured port. Check `provider`, `model`, `aiEnabled` and any `configurationIssue`. This checks local settings only. To exercise the provider, ask “What is Vision 2099?” in Chat. Check the response from `POST /api/chat` for `used_ai: true` and an archive source. If the provider fails, the browser falls back to local excerpts. Inspect `docker compose logs --tail=50 archive` for failure status codes.

## Archive answers and Google

With AI enabled, Chat asks the model to answer each question using local archive evidence. Direct matches keep their clickable references. When no record matches directly, the model receives related excerpts or the Kiruna overview as background. It should distinguish interpretation from documented facts and identify gaps. The browser offers Google after a partial answer, a missing match or a question about current information. Google opens only after confirmation.

Temporary Workplace records stay in the tab. Chat sends only the current question from that tab and adds matching Workplace cards locally. The server excludes saved imports from cloud prompts. A self-hosted Ollama instance can use saved imports.

The website does not request automatic web search. API clients can explicitly send `"webSearch": true` to `POST /api/chat` when the configured Ark or OpenAI integration supports search and `AI_WEB_SEARCH` allows it. With AI disabled or unavailable, local search can still return archive excerpts.
