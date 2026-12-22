import { ArkRuntimeClient, type responses as Ark } from "@volcengine/ark-runtime";

type Provider = "ark" | "openai" | "gemini" | "deepseek" | "ollama" | "compatible" | "disabled";
interface Prompt {
  instructions: string;
  input: string;
  tools?: Ark.ResponsesTool[];
  requireSearch?: boolean;
}

const endpoints: Record<Provider, string> = {
  ark: "",
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  deepseek: "https://api.deepseek.com",
  ollama: "http://127.0.0.1:11434/v1",
  compatible: "",
  disabled: ""
};

function validBaseURL(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

// Only server configuration can select an upstream or supply credentials.
export function configureAI(env: NodeJS.ProcessEnv) {
  const value = (name: string) => (env[name] || "").trim();
  const selected = value("AI_PROVIDER").toLowerCase();
  const provider = selected || (value("ARK_API_KEY") ? "ark" : "disabled");
  const ark = provider === "ark";
  const local = provider === "ollama";
  const legacy = ark && (!selected || (!value("AI_API_KEY") && !value("AI_MODEL") && !value("AI_BASE_URL")));
  const model = provider === "disabled" ? "" : legacy
    ? value("ARK_MODEL") || value("ARK_ENDPOINT_ID")
    : value("AI_MODEL");
  const key = local || provider === "disabled" ? "" : value(legacy ? "ARK_API_KEY" : "AI_API_KEY");
  const customURL = value(legacy ? "ARK_BASE_URL" : "AI_BASE_URL");
  const defaultURL = Object.hasOwn(endpoints, provider) ? endpoints[provider as Provider] : "";
  const baseURL = (customURL || (local && value("OLLAMA_BASE_URL")) || defaultURL).replace(/\/+$/, "");

  let problem;
  if (!Object.hasOwn(endpoints, provider)) problem = "Unknown AI_PROVIDER";
  else if (provider !== "disabled") {
    if ((!ark || baseURL) && !validBaseURL(baseURL)) problem = "Invalid or missing AI_BASE_URL";
    else if (!model) problem = "Missing model";
    else if (!key && !local && provider !== "compatible") problem = "Missing API key";
  }

  const enabled = provider !== "disabled" && !problem;
  const webSearch = enabled && (ark || provider === "openai") &&
    !["false", "0", "off"].includes(value("AI_WEB_SEARCH").toLowerCase());
  const client = enabled && ark
    ? ArkRuntimeClient.withApiKey(key, baseURL ? { baseURL } : {})
    : null;

  async function request({ instructions, input, tools, requireSearch }: Prompt) {
    if (!enabled) throw new Error("AI is disabled");
    const tool_choice = tools ? (requireSearch ? "required" : "auto") : undefined;
    if (client) {
      const body: Ark.ResponsesRequest = { model, instructions, input: [{ role: "user", content: [{ type: "input_text", text: input }] }] };
      if (tools) Object.assign(body, { tools, tool_choice });
      if (/\b(r1|reason|thinking)\b/i.test(model)) body.reasoning = { effort: "low" };
      return client.createResponses(body);
    }

    const responses = provider === "openai";
    const body = responses
      ? { model, instructions, input, tools, tool_choice, store: false }
      : { model, messages: [{ role: "system", content: instructions }, { role: "user", content: input }] };
    const response = await fetch(baseURL + (responses ? "/responses" : "/chat/completions"), {
      method: "POST",
      headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }) },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(local ? 115000 : 26000)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.error) {
      // Upstream errors can echo keys or private request details.
      const searchUnavailable = Boolean(tools && [400, 422].includes(response.status) &&
        /web[ _-]?search|tools?\b/i.test(data?.error?.message || data?.error?.param || ""));
      throw Object.assign(new Error("AI request failed"), { status: response.status, searchUnavailable });
    }
    if (responses) return data;
    const text = data.choices?.[0]?.message?.content;
    return { output_text: typeof text === "string" ? text : "" };
  }

  return { provider, model, enabled, webSearch, problem, hasArkKey: ark && Boolean(key), request };
}
