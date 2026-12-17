import type { z } from "zod";

// Server-only: reads GEMINI_API_KEY. Never import this from a client component.

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-3.8-flash";
const TIMEOUT_MS = 20_000;
/** Busy (503), rate-limited (429), and transient server errors get one retry after a short pause. */
const RETRYABLE_STATUS = new Set([429, 500, 503]);
const RETRY_DELAY_MS = 1_500;

export class LlmError extends Error {
  constructor(message: string) { super(message); this.name = "LlmError"; }
}

export const llmConfigured = () => Boolean(process.env.GEMINI_API_KEY);

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Classification and short grounded replies don't need thinking; low thinking keeps latency and quota use down.
// Gemini 2.x takes a token budget (0 = off); Gemini 3+ takes a level.
const thinkingConfig = (model: string) => /^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: "LOW" };

type JsonSchema = Record<string, unknown>;

interface GenerateContentResponse {
  error?: { message?: string; status?: string };
  promptFeedback?: { blockReason?: string };
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}

/**
 * Calls Gemini generateContent with a JSON-schema response and validates the result with zod.
 * `schema` is the JSON Schema sent to the model; `parser` re-checks the output on our side.
 */
export async function generateJson<T>({ instructions, input, schema, parser, image }: {
  name: string;
  instructions: string;
  input: string;
  schema: JsonSchema;
  parser: z.ZodType<T>;
  image?: { mimeType: string; data: string };
}): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new LlmError("GEMINI_API_KEY is not configured");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  const request = () => fetch(`${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    // Key in a header, not the URL, so it never shows up in request logs.
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{
        role: "user",
        parts: [
          { text: input },
          ...(image ? [{ inlineData: { mimeType: image.mimeType, data: image.data } }] : []),
        ],
      }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature: 0.2,
        thinkingConfig: thinkingConfig(model),
      },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });

  let response: Response;
  try {
    response = await request();
    if (RETRYABLE_STATUS.has(response.status)) {
      await sleep(RETRY_DELAY_MS);
      response = await request();
    }
  } catch (error) {
    throw new LlmError(error instanceof Error && error.name === "TimeoutError" ? "AI request timed out" : "AI service unreachable");
  }

  const body = (await response.json().catch(() => null)) as GenerateContentResponse | null;
  if (response.status === 429) throw new LlmError("Gemini rate limit reached (free tier)");
  if (response.status === 503) throw new LlmError("Gemini is overloaded right now");
  if (!response.ok) throw new LlmError(`AI request failed (${response.status}): ${body?.error?.message ?? "unknown error"}`);
  if (body?.promptFeedback?.blockReason) throw new LlmError(`AI blocked the message (${body.promptFeedback.blockReason})`);

  const candidate = body?.candidates?.[0];
  if (!candidate) throw new LlmError("AI returned no output");
  if (candidate.finishReason && candidate.finishReason !== "STOP") throw new LlmError(`AI response incomplete (${candidate.finishReason})`);
  const text = (candidate.content?.parts ?? []).filter(part => !part.thought).map(part => part.text ?? "").join("");
  if (!text) throw new LlmError("AI returned no output");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new LlmError("AI returned invalid JSON");
  }
  const result = parser.safeParse(parsed);
  if (!result.success) throw new LlmError("AI output did not match the expected shape");
  return result.data;
}
