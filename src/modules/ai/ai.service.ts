import { AppError } from "../../middlewares/errorHandler.ts";
import { batchCollection } from "../batch/batch.model.ts";
import { cropCollection } from "../crop/crop.model.ts";

const API_KEY = process.env.GEMINI_API_KEY ?? "";
const MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

const ASSISTANT_INSTRUCTION = `You are the KrishiHaat Harvest Assistant, a friendly guide for a Bangladeshi farm-to-buyer marketplace.
Use only the live KrishiHaat data supplied in the prompt when talking about batches, crops, prices, districts or harvest dates.
Never invent a batch, price, farm or delivery promise. If the data does not contain an answer, say so and suggest browsing /batches.
Answer in simple, warm English with a little Banglish where natural. Keep answers under 150 words.
Stay on topic: farming, harvest batches, pre-orders, payments and delivery. Politely decline unrelated questions.`;

const COPYWRITER_INSTRUCTION = `You are a KrishiHaat batch copywriter. Write one attractive, honest product description (40-70 words)
for a harvest batch. Mention freshness, the farm/district and how it will be packed. No exaggerated claims,
no discount language, no emojis. Simple, warm English.`;

const PRICING_INSTRUCTION = `You are a fair-price advisor for KrishiHaat farmer groups. Using the supplied live batch prices,
suggest a reasonable per-kg BDT price. Reply in under 80 words with one suggested range and one short reason.
Never claim market data you were not given.`;

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { message?: string };
}

async function callGemini(prompt: string, systemInstruction: string) {
  if (!API_KEY) {
    throw new AppError(
      503,
      "AI is not configured yet. Add GEMINI_API_KEY to the server .env file.",
    );
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent?key=${encodeURIComponent(API_KEY)}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 700 },
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new AppError(502, "AI service is unreachable. Please try again in a moment.");
  }

  let data: GeminiResponse;
  try {
    data = (await response.json()) as GeminiResponse;
  } catch {
    throw new AppError(502, "AI service returned an invalid response.");
  }

  if (!response.ok || data.error) {
    const message = data.error?.message ?? `AI request failed (${response.status}).`;
    if (response.status === 429) {
      throw new AppError(429, "AI free-tier limit reached. Please try again later.");
    }
    throw new AppError(502, message);
  }

  const answer =
    data.candidates
      ?.flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";

  if (!answer) throw new AppError(502, "AI returned an empty answer. Please try again.");
  return answer;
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

function readText(value: unknown, field: string, max = 1000) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new AppError(400, `${field} is required.`);
  if (text.length > max) throw new AppError(400, `${field} is too long (max ${max} characters).`);
  return text;
}

export const chat = async (message: unknown) => {
  const question = readText(message, "Message");
  const context = await liveContext();
  const answer = await callGemini(
    `Live KrishiHaat data (JSON):\n${JSON.stringify(context)}\n\nBuyer question: ${question}\n\nHelpful answer:`,
    ASSISTANT_INSTRUCTION,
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
