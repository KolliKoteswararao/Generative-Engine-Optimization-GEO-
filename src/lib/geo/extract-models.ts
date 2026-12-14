import "server-only";
import { z } from "zod";
import { postJson, withRetry } from "./providers/http";

/** Reads an answer into JSON with whichever of the Gemini or OpenAI keys is set. No web search, so it costs little. */
export const ExtractionSchema = z.object({
  recommendations: z.array(z.object({ name: z.string(), is_target_brand: z.boolean() })),
  target_brand_mentioned: z.boolean(),
  target_brand_sentiment: z.number(),
});
export type ExtractionOutput = z.infer<typeof ExtractionSchema>;

const item = { type: "object", properties: { name: { type: "string" }, is_target_brand: { type: "boolean" } }, required: ["name", "is_target_brand"] };
const properties = {
  recommendations: { type: "array", items: item },
  target_brand_mentioned: { type: "boolean" },
  target_brand_sentiment: { type: "number", description: "Tone toward the target brand from -1 (negative) to 1 (positive). 0 if not mentioned." },
};
const required = ["recommendations", "target_brand_mentioned", "target_brand_sentiment"];

const GeminiReply = z.looseObject({ candidates: z.array(z.looseObject({ content: z.looseObject({ parts: z.array(z.looseObject({ text: z.string().optional() })) }) })).min(1) });
const OpenAIReply = z.looseObject({ output: z.array(z.looseObject({ type: z.string(), content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).optional() })) });

async function viaOpenAI(key: string, system: string, prompt: string): Promise<string> {
  const raw = await withRetry(() =>
    postJson("openai", "https://api.openai.com/v1/responses", {
      headers: { Authorization: `Bearer ${key}` },
      timeoutMs: 45_000,
      body: {
        model: process.env.OPENAI_EXTRACTION_MODEL || process.env.OPENAI_MODEL || "gpt-5.4-mini",
        instructions: system,
        input: prompt,
        text: {
          format: {
            type: "json_schema",
            name: "extraction",
            strict: true,
            schema: { type: "object", additionalProperties: false, required, properties: { ...properties, recommendations: { type: "array", items: { ...item, additionalProperties: false } } } },
          },
        },
      },
    }),
  );
  return OpenAIReply.parse(raw).output.filter((o) => o.type === "message").flatMap((o) => o.content ?? []).map((c) => c.text ?? "").join("");
}

async function viaGemini(key: string, system: string, prompt: string): Promise<string> {
  const model = process.env.GEMINI_EXTRACTION_MODEL || "gemini-3.5-flash-lite";
  const raw = await withRetry(() =>
    postJson("gemini", `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      headers: { "x-goog-api-key": key },
      timeoutMs: 45_000,
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: { type: "object", properties, required } },
      },
    }),
  );
  return GeminiReply.parse(raw).candidates[0]!.content.parts.map((p) => p.text ?? "").join("");
}

export const hasExtractionKey = () => Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);

/** Tries OpenAI, then Gemini. Throws if neither gives valid JSON. */
export async function extractWithModels(system: string, prompt: string): Promise<ExtractionOutput> {
  const { OPENAI_API_KEY: openai, GEMINI_API_KEY: gemini } = process.env;
  const attempts = [openai && (() => viaOpenAI(openai, system, prompt)), gemini && (() => viaGemini(gemini, system, prompt))].filter((f) => typeof f === "function");
  let last: unknown = new Error("no extraction key");
  for (const attempt of attempts) {
    try {
      return ExtractionSchema.parse(JSON.parse(await attempt()));
    } catch (err) {
      last = err;
    }
  }
  throw last;
}
