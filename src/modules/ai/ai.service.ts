import { getGeminiConfig } from "../../config/env.ts";
import { AppError } from "../../middlewares/errorHandler.ts";
import { batchCollection } from "../batch/batch.model.ts";
import { cropCollection } from "../crop/crop.model.ts";

// Google retires older Gemini model IDs regularly. Try the configured model
// first, then fall back to currently supported Flash models so the assistant
// keeps working even when GEMINI_MODEL points to a deprecated ID.
const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.7-flash",
  "gemini-3.8-flash",
];

const ASSISTANT_INSTRUCTION = `You are the KrishiHaat Harvest Assistant, a friendly guide for a Bangladeshi farm-to-buyer marketplace.
Use only the live KrishiHaat data and platform facts supplied in the prompt when talking about batches, crops, prices, districts, harvest dates, pre-orders, payments or delivery.
Never invent a batch, price, farm or delivery promise. If the data does not contain an answer, say so and invite the buyer to browse open harvests using a markdown link [Browse open harvests](/batches). Never print a raw route like /batches as plain text.
Answer in simple, warm English with a little Banglish where natural. Keep answers under 150 words.
Stay on topic: farming, harvest batches, pre-orders, payments and delivery. Politely decline unrelated questions.`;

const PLATFORM_INFO = `KrishiHaat platform facts:
- Verified farmer groups (operators) publish upcoming harvest batches with crop, district, harvest date, price per kg, total/available kg, minimum order kg and delivery charge.
- Buyers browse open batches at /batches and place a pre-order for at least the batch's minimum kg. The total is quantity kg x price per kg + delivery charge, calculated on the server.
- Pre-orders are paid online through SSLCommerz (cards, mobile banking and net banking via the gateway). After payment is validated, the order is confirmed/paid and the batch's available kg decreases. Failed or cancelled payments do not confirm the order; unpaid orders can be resumed from My orders.
- After harvest, the operator marks the batch dispatched and then delivered, and confirmed orders follow the same status. Each batch page shows its own delivery charge; buyers provide a delivery district and address at checkout.
- Only admin-verified operators can publish batches; admins manage the crop list and monitor analytics.`;

const COPYWRITER_INSTRUCTION = `You are a KrishiHaat batch copywriter. Write one attractive, honest product description (40-70 words)
for a harvest batch. Mention freshness, the farm/district and how it will be packed. No exaggerated claims,
no discount language, no emojis. Simple, warm English.`;

const PRICING_INSTRUCTION = `You are a fair-price advisor for KrishiHaat farmer groups. Using the supplied live batch prices,
suggest a reasonable per-kg BDT price. Reply in under 80 words with one suggested range and one short reason.
Never claim market data you were not given.`;

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { message?: string; status?: string };
}

type ChatTurn = { role: "user" | "assistant"; content: string };

class AiGatewayError extends AppError {
  retryable: boolean;

  constructor(statusCode: number, message: string, retryable = false) {
    super(statusCode, message);
    this.retryable = retryable;
  }
}

function modelCandidates(configured: string) {
  return [...new Set([configured, ...FALLBACK_MODELS].filter(Boolean))];
}

async function generateWithModel(
  model: string,
  apiKey: string,
  prompt: string,
  systemInstruction: string,
  history: ChatTurn[] = [],
) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          ...history.map((turn) => ({
            role: turn.role === "assistant" ? "model" : "user",
            parts: [{ text: turn.content }],
          })),
          { role: "user", parts: [{ text: prompt }] },
        ],
        generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    console.warn(
      `[ai] Gemini request to "${model}" failed:`,
      error instanceof Error ? error.message : String(error),
    );
    throw new AiGatewayError(503, "AI service is unreachable. Please try again in a moment.", true);
  }

  let data: GeminiResponse;
  try {
    data = (await response.json()) as GeminiResponse;
  } catch {
    throw new AiGatewayError(502, "AI service returned an invalid response.", true);
  }

  if (!response.ok || data.error) {
    const status = response.status;
    const message = data.error?.message ?? `AI request failed (${status}).`;
    if (status === 429) {
      throw new AiGatewayError(429, "AI free-tier limit reached. Please try again later.");
    }
    if (status === 401 || status === 403) {
      throw new AiGatewayError(
        502,
        "AI API key is invalid or unauthorized. Check GEMINI_API_KEY on the server.",
      );
    }
    throw new AiGatewayError(status, message, true);
  }

  const answer =
    data.candidates
      ?.flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";

  if (!answer) throw new AiGatewayError(502, "AI returned an empty answer. Please try again.", true);
  return answer;
}

async function callGemini(prompt: string, systemInstruction: string, history: ChatTurn[] = []) {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    throw new AppError(
      503,
      "AI is not configured yet. Add GEMINI_API_KEY to the server .env file.",
    );
  }

  const candidates = modelCandidates(model);
  let lastError: unknown;

  for (const candidate of candidates) {
    try {
      return await generateWithModel(candidate, apiKey, prompt, systemInstruction, history);
    } catch (error) {
      lastError = error;
      const retryable = error instanceof AiGatewayError && error.retryable;
      if (!retryable) throw error;
      console.warn(
        `[ai] Gemini model "${candidate}" unavailable, trying next model:`,
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  if (lastError instanceof AiGatewayError && lastError.statusCode === 429) {
    throw lastError;
  }
  throw new AppError(503, "AI service is temporarily unreachable. Please try again in a moment.");
}

function readText(value: unknown, field: string, max = 1000) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new AppError(400, `${field} is required.`);
  if (text.length > max) throw new AppError(400, `${field} is too long (max ${max} characters).`);
  return text;
}

function readHistory(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(-10)
    .filter(
      (turn): turn is ChatTurn =>
        typeof turn === "object" &&
        turn !== null &&
        "role" in turn &&
        "content" in turn &&
        (turn.role === "user" || turn.role === "assistant") &&
        typeof turn.content === "string" &&
        turn.content.trim().length > 0,
    )
    .map((turn) => ({ role: turn.role, content: turn.content.trim().slice(0, 1000) }));
}

async function liveContext() {
  const [batches, crops] = await Promise.all([
    batchCollection
      .find({ status: "open", availableKg: { $gt: 0 } })
      .sort({ createdAt: -1 })
      .limit(12)
      .toArray(),
    cropCollection.find({ isActive: true }).limit(12).toArray(),
  ]);

  return {
    openBatches: batches.map((batch) => ({
      title: batch.title,
      crop: batch.cropName,
      category: batch.category,
      district: batch.district,
      pricePerKg: batch.pricePerKg,
      availableKg: batch.availableKg,
      minOrderKg: batch.minOrderKg,
      harvestDate: String(batch.harvestDate).slice(0, 10),
      farmName: batch.farmName,
    })),
    activeCrops: crops.map((crop) => ({
      name: crop.name,
      category: crop.category,
      season: crop.season,
    })),
  };
}

export const chat = async (message: unknown, history?: unknown) => {
  const question = readText(message, "Message");
  const turns = readHistory(history);
  const context = await liveContext();
  const answer = await callGemini(
    `${PLATFORM_INFO}\n\nLive KrishiHaat data (JSON):\n${JSON.stringify(context)}\n\nBuyer question: ${question}\n\nHelpful answer:`,
    ASSISTANT_INSTRUCTION,
    turns,
  );
  return { answer, batchCount: context.openBatches.length };
};

export const writeDescription = async (payload: Record<string, unknown>) => {
  const crop = readText(payload.crop, "Crop", 80);
  const district = readText(payload.district, "District", 80);
  const quality = readText(payload.quality, "Quality note", 200);
  const context = await liveContext();

  const answer = await callGemini(
    `Crop: ${crop}\nDistrict: ${district}\nFarmer note: ${quality}\n\nSimilar active KrishiHaat batches:\n${JSON.stringify(context.openBatches.slice(0, 5))}\n\nBatch description:`,
    COPYWRITER_INSTRUCTION,
  );
  return { description: answer };
};

export const suggestPrice = async (payload: Record<string, unknown>) => {
  const crop = readText(payload.crop, "Crop", 80);
  const district = readText(payload.district, "District", 80);
  const quality = typeof payload.quality === "string" ? payload.quality.trim().slice(0, 200) : "";
  const context = await liveContext();

  const related = context.openBatches.filter(
    (batch) =>
      batch.crop.toLowerCase() === crop.toLowerCase() ||
      batch.category.toLowerCase() === crop.toLowerCase(),
  );
  const answer = await callGemini(
    `Crop/category: ${crop}\nDistrict: ${district}\nQuality note: ${quality || "standard"}\n\nCurrent open KrishiHaat prices:\n${JSON.stringify(related.length ? related : context.openBatches.slice(0, 8))}\n\nFair price suggestion:`,
    PRICING_INSTRUCTION,
  );
  return { suggestion: answer };
};

export default { chat, writeDescription, suggestPrice };
