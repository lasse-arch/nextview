import "server-only";

/*
 * The other AI assistants the SEO-overvågning asks (besides Claude, lib/sites/seo-watch-run.ts): ChatGPT, Perplexity
 * and Gemini, each with its own web search, so the answer is the one the customer's customers get there. Each is on
 * only when its key is in Vercel (OPENAI_API_KEY, PERPLEXITY_API_KEY, GEMINI_API_KEY) - never in the code or the
 * database. The question is asked exactly as anyone would: nothing about the customer goes with it. What comes back
 * is the answer's text and its sources, read as data only.
 */

export type GeoEngine = "chatgpt" | "perplexity" | "gemini";
export type RawAnswer = { text: string; /** The sources as addresses. */ urls: string[]; /** Sources known only by their site (Gemini's links go through Google). */ hosts: string[] };

const SYSTEM = "Du er en hjælpsom AI-assistent. Svar på dansk, som du ville svare enhver bruger. Søg på nettet, når det hjælper, og nævn gerne konkrete virksomheder eller steder.";
const TIMEOUT = 120_000;

const key = (e: GeoEngine) => (e === "chatgpt" ? process.env.OPENAI_API_KEY : e === "perplexity" ? process.env.PERPLEXITY_API_KEY : process.env.GEMINI_API_KEY)?.trim() || null;

/** The assistants whose key is in Vercel. */
export const geoEngines = (): GeoEngine[] => (["chatgpt", "perplexity", "gemini"] as const).filter((e) => key(e));

const httpsUrls = (list: unknown[]): string[] => list.filter((u): u is string => typeof u === "string" && /^https:\/\/[^\s]+$/i.test(u)).slice(0, 20);

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT), redirect: "error" });
  // Only the status in an error - never the answer's text, which could carry the key back in some error formats.
  if (!res.ok) throw new Error(`svarede ${res.status}`);
  return res.json();
}

type OpenAiOut = { output?: { type?: string; content?: { type?: string; text?: string; annotations?: { type?: string; url?: string }[] }[] }[] };
async function chatgpt(question: string, apiKey: string): Promise<RawAnswer> {
  const r = (await post(
    "https://api.openai.com/v1/responses",
    { Authorization: `Bearer ${apiKey}` },
    { model: process.env.OPENAI_GEO_MODEL?.trim() || "gpt-5-mini", instructions: SYSTEM, input: question, tools: [{ type: "web_search", user_location: { type: "approximate", country: "DK" } }] },
  )) as OpenAiOut;
  const parts = (r.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text");
  return { text: parts.map((c) => c.text ?? "").join("").trim(), urls: httpsUrls(parts.flatMap((c) => (c.annotations ?? []).filter((a) => a.type === "url_citation").map((a) => a.url))), hosts: [] };
}

type PerplexityOut = { choices?: { message?: { content?: string } }[]; citations?: unknown[]; search_results?: { url?: unknown }[] };
async function perplexity(question: string, apiKey: string): Promise<RawAnswer> {
  const r = (await post(
    "https://api.perplexity.ai/chat/completions",
    { Authorization: `Bearer ${apiKey}` },
    { model: process.env.PERPLEXITY_GEO_MODEL?.trim() || "sonar", messages: [{ role: "system", content: SYSTEM }, { role: "user", content: question }] },
  )) as PerplexityOut;
  return { text: (r.choices?.[0]?.message?.content ?? "").trim(), urls: httpsUrls([...(r.citations ?? []), ...(r.search_results ?? []).map((s) => s.url)]), hosts: [] };
}

type GeminiOut = { candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] };
/**
 * Google retires Gemini model names for API keys (gemini-2.5-flash answered 404 in December 2026). So: GEMINI_GEO_MODEL
 * if set, else the newest "gemini-<version>-flash" the key may use, looked up in Google's model list once per server
 * (the fallback name only if the list can't be read).
 */
let geminiModel: string | null = null;
async function geminiModelFor(apiKey: string): Promise<string> {
  const fixed = process.env.GEMINI_GEO_MODEL?.trim();
  if (fixed) return fixed.replace(/[^a-z0-9.-]/gi, "");
  if (geminiModel) return geminiModel;
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(TIMEOUT), redirect: "error" }).catch(() => null);
  const list = res?.ok ? ((await res.json().catch(() => null)) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] } | null)?.models ?? [] : [];
  const flash = list
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => /^models\/(gemini-(\d+(?:\.\d+)?)-flash)$/.exec(m.name ?? ""))
    .filter((m): m is RegExpExecArray => m !== null)
    .sort((a, b) => parseFloat(b[2]) - parseFloat(a[2]));
  if (flash[0]) geminiModel = flash[0][1];
  return flash[0]?.[1] ?? "gemini-2.5-flash";
}
async function gemini(question: string, apiKey: string): Promise<RawAnswer> {
  const model = await geminiModelFor(apiKey);
  const r = (await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { "x-goog-api-key": apiKey },
    { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: question }] }], tools: [{ google_search: {} }] },
  )) as GeminiOut;
  const c = r.candidates?.[0];
  const chunks = c?.groundingMetadata?.groundingChunks ?? [];
  // Gemini's links go through Google's own redirect; the chunk's title is the source's site.
  const hosts = chunks.map((x) => (x.web?.title ?? "").trim().toLowerCase().replace(/^www\./, "")).filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
  return { text: (c?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim(), urls: [], hosts };
}

/** One question to one assistant (throws when it failed or has no key). */
export async function askEngine(engine: GeoEngine, question: string): Promise<RawAnswer> {
  const apiKey = key(engine);
  if (!apiKey) throw new Error(`${engine}: ingen nøgle`);
  const run = engine === "chatgpt" ? chatgpt : engine === "perplexity" ? perplexity : gemini;
  try {
    return await run(question, apiKey);
  } catch (err) {
    throw new Error(`${engine} ${err instanceof Error ? err.message.slice(0, 80) : "fejl"}`);
  }
}
