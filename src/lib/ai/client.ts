import { google } from "@ai-sdk/google";

export const DEFAULT_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite-preview",
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
] as const;

export function getGeminiModelCandidates() {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GOOGLE_GENERATIVE_AI_API_KEY não configurada. Adicione sua chave do Google AI Studio em .env.local."
    );
  }

  const configured = process.env.GEMINI_MODEL?.trim();
  const ids = [
    ...(configured ? [configured] : []),
    ...DEFAULT_GEMINI_MODELS,
  ];
  const uniqueIds = [...new Set(ids)];

  return uniqueIds.map((id) => ({
    id,
    model: google(id),
  }));
}

export function getGeminiModel() {
  return getGeminiModelCandidates()[0].model;
}
