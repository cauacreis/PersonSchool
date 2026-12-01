import { google } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { generateText, LanguageModel } from "ai";

export type AiProviderId = "google" | "groq" | "openrouter";

export type AiProviderOptions = Parameters<
  typeof generateText
>[0]["providerOptions"];

export const DEFAULT_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite",
] as const;

export const DEFAULT_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "llama-3.3-70b-versatile",
] as const;

export const DEFAULT_OPENROUTER_MODELS = ["openrouter/free"] as const;

export interface AiModelCandidate {
  provider: AiProviderId;
  id: string;
  model: LanguageModel;
  providerOptions?: AiProviderOptions;
  timeoutMs: number;
}

function dedupeModelIds(
  configured: string | undefined,
  defaults: readonly string[]
): string[] {
  const trimmed = configured?.trim();
  return [...new Set([...(trimmed ? [trimmed] : []), ...defaults])];
}

/**
 * Monta a fila de fallback por prioridade (Gemini -> Groq -> OpenRouter),
 * ativando automaticamente cada provedor cuja chave estiver configurada.
 */
export function getAiModelCandidates(): AiModelCandidate[] {
  const candidates: AiModelCandidate[] = [];

  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (googleKey) {
    const googleIds = dedupeModelIds(
      process.env.GEMINI_MODEL,
      DEFAULT_GEMINI_MODELS
    );
    for (const id of googleIds) {
      candidates.push({
        provider: "google",
        id,
        model: google(id),
        providerOptions: {
          google: {
            thinkingConfig: {
              thinkingLevel: "low",
            },
          },
        },
        timeoutMs: 20_000,
      });
    }
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    const groqProvider = createGroq({ apiKey: groqKey });
    const groqIds = dedupeModelIds(process.env.GROQ_MODEL, DEFAULT_GROQ_MODELS);
    for (const id of groqIds) {
      candidates.push({
        provider: "groq",
        id,
        model: groqProvider(id),
        // llama-3.3-70b-versatile usa json_object em vez de json_schema estrito no Groq
        ...(id === "llama-3.3-70b-versatile"
          ? { providerOptions: { groq: { structuredOutputs: false } } }
          : {}),
        timeoutMs: 16_000,
      });
    }
  }

  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openrouterKey) {
    const openrouterProvider = createOpenAICompatible({
      name: "openrouter",
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: openrouterKey,
      headers: {
        "HTTP-Referer":
          process.env.NEXT_PUBLIC_APP_URL?.trim() ||
          "https://personschool.vercel.app",
        "X-Title": "PersonSchool",
      },
      // Roteador gratuito varia por modelo subjacente; modo JSON guiado é mais resiliente
      supportsStructuredOutputs: false,
    });
    const openrouterIds = dedupeModelIds(
      process.env.OPENROUTER_MODEL,
      DEFAULT_OPENROUTER_MODELS
    );
    for (const id of openrouterIds) {
      candidates.push({
        provider: "openrouter",
        id,
        model: openrouterProvider.chatModel(id),
        timeoutMs: 18_000,
      });
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      "Nenhum provedor de IA configurado. Defina GOOGLE_GENERATIVE_AI_API_KEY (ou GROQ_API_KEY / OPENROUTER_API_KEY) nas variáveis de ambiente."
    );
  }

  return candidates;
}

export function getGeminiModelCandidates(): AiModelCandidate[] {
  return getAiModelCandidates();
}

export function getGeminiModel(): LanguageModel {
  return getAiModelCandidates()[0].model;
}
