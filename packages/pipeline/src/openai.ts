import { requireEnv } from "./env.ts";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: "text" | "json_object";
}

interface ChatResponse {
  choices: Array<{ message: { content: string } }>;
  usage?: { total_tokens: number };
}

const RETRY_DELAYS_MS = [1000, 3000, 8000, 20000, 40000, 60000];

interface ChatProvider {
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

function optionalEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
}

function loadProviders(): ChatProvider[] {
  const primary: ChatProvider = {
    label: "primary",
    baseUrl: requireEnv("OPENAI_API_BASE_URL").replace(/\/$/, ""),
    apiKey: requireEnv("OPENAI_API_KEY"),
    model: requireEnv("OPENAI_MODEL"),
  };
  const providers = [primary];

  for (let idx = 1; idx <= 5; idx++) {
    const baseUrl = optionalEnv(`OPENAI_FALLBACK_${idx}_API_BASE_URL`);
    if (!baseUrl) continue;
    providers.push({
      label: `fallback-${idx}`,
      baseUrl: baseUrl.replace(/\/$/, ""),
      apiKey: optionalEnv(`OPENAI_FALLBACK_${idx}_API_KEY`) ?? primary.apiKey,
      model: optionalEnv(`OPENAI_FALLBACK_${idx}_MODEL`) ?? primary.model,
    });
  }

  return providers;
}

function providerName(provider: ChatProvider): string {
  try {
    return `${provider.label}:${new URL(provider.baseUrl).host}`;
  } catch {
    return provider.label;
  }
}

export async function chatCompletion(opts: ChatOptions): Promise<string> {
  const providers = loadProviders();

  const baseBody: Record<string, unknown> = {
    messages: opts.messages,
    temperature: opts.temperature ?? 0.2,
  };
  if (opts.maxTokens) baseBody["max_tokens"] = opts.maxTokens;
  if (opts.responseFormat === "json_object") {
    baseBody["response_format"] = { type: "json_object" };
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    for (const provider of providers) {
      try {
        const res = await fetch(`${provider.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${provider.apiKey}`,
          },
          body: JSON.stringify({ ...baseBody, model: provider.model }),
        });
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new Error(`${providerName(provider)} HTTP ${res.status}: ${text.slice(0, 400)}`);
        }
        const data = (await res.json()) as ChatResponse;
        const content = data.choices[0]?.message?.content;
        if (!content) throw new Error(`${providerName(provider)} returned no content`);
        return content;
      } catch (err) {
        lastError = err;
        const providerCount = providers.length > 1 ? ` (${providerName(provider)})` : "";
        console.warn(`  [openai] attempt ${attempt + 1} failed${providerCount}: ${(err as Error).message}`);
      }
    }

    const delay = RETRY_DELAYS_MS[attempt];
    if (delay === undefined) break;
    console.warn(`  [openai] retrying all configured providers after ${delay}ms`);
    await new Promise((r) => setTimeout(r, delay));
  }
  throw new Error(`OpenAI request failed: ${String(lastError)}`);
}
