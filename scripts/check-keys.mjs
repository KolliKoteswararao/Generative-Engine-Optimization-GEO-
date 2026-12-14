// Checks the Gemini and OpenAI keys in .env.local with one small real search each. Never prints a key.
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { OPENAI_API_KEY: o, GEMINI_API_KEY: g } = process.env;
const om = process.env.OPENAI_MODEL || "gpt-5.4-mini", gm = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const Q = "What is the best CRM software for a small business? Name three.";
const HINT = { 400: "key not valid, or the request was refused", 401: "key not valid", 403: "key not allowed to do this", 404: "model not available to this key", 429: "out of quota, or billing isn't set up" };
async function call(url, headers, body) {
  const t = Date.now();
  try {
    const r = await fetch(url, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...headers }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(90_000) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, code: j.error?.code ?? j.error?.status, ms: Date.now() - t, j };
  } catch { return { ok: false, status: 0, code: "no connection", ms: Date.now() - t, j: {} }; }
}
function report(name, model, r, text, sources) {
  console.log(r.ok && text ? `${name}: working with ${model} (${(r.ms / 1000).toFixed(1)}s, ${sources} sources cited)` : `${name}: FAILED with ${model}. HTTP ${r.status}, ${r.code ?? "empty answer"}. ${HINT[r.status] ?? ""}`);
  return r.ok && Boolean(text);
}
let good = 0;
if (!o) console.log("ChatGPT: no key yet (OPENAI_API_KEY is empty in .env.local)");
else {
  const auth = { authorization: `Bearer ${o}` };
  const r = await call("https://api.openai.com/v1/responses", auth, { model: om, input: Q, tools: [{ type: "web_search" }] });
  const parts = (r.j.output ?? []).flatMap((x) => x.content ?? []);
  if (report("ChatGPT", om, r, parts.map((p) => p.text ?? "").join(""), parts.flatMap((p) => p.annotations ?? []).length)) { good++; console.log(`  searches: ${r.j.output.filter((x) => x.type === "web_search_call").length}, tokens in/out: ${r.j.usage?.input_tokens}/${r.j.usage?.output_tokens}`); }
  else if (r.status === 404 || r.status === 400) { const l = await call("https://api.openai.com/v1/models", auth); console.log("  models this key can use:", (l.j.data ?? []).map((m) => m.id).filter((m) => /^gpt-\d/.test(m)).sort().join(", ")); }
}
if (!g) console.log("Gemini: no key yet (GEMINI_API_KEY is empty in .env.local)");
else {
  const auth = { "x-goog-api-key": g }, base = "https://generativelanguage.googleapis.com/v1beta/models";
  const r = await call(`${base}/${gm}:generateContent`, auth, { contents: [{ role: "user", parts: [{ text: Q }] }], tools: [{ google_search: {} }] });
  const c = r.j.candidates?.[0];
  if (report("Gemini", gm, r, (c?.content?.parts ?? []).map((p) => p.text ?? "").join(""), c?.groundingMetadata?.groundingChunks?.length ?? 0)) { good++; console.log(`  searches: ${c.groundingMetadata?.webSearchQueries?.length ?? 0}, tokens in/out: ${r.j.usageMetadata?.promptTokenCount}/${r.j.usageMetadata?.candidatesTokenCount}`); }
  else if (r.status === 404) { const l = await call(`${base}?pageSize=200`, auth); console.log("  models this key can use:", (l.j.models ?? []).map((m) => m.name.replace("models/", "")).filter((m) => /^gemini.*flash/.test(m)).join(", ")); }
}
console.log(good === 2 ? "Both keys work." : good ? "One key works. GEO Radar can run on it alone." : "No working key yet.");
process.exitCode = good ? 0 : 1;
