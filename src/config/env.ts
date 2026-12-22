import "dotenv/config";

const getEnvValue = (key: string) => process.env[key]?.trim();

export const getGeminiConfig = () => ({
  apiKey: getEnvValue("GEMINI_API_KEY") ?? "",
  model: getEnvValue("GEMINI_MODEL") || "gemini-3.5-flash-lite",
});

export const env = {
  mongo_user: getEnvValue("DB_USER"),
};
