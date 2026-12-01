import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_MODELS,
  DEFAULT_GROQ_MODELS,
  DEFAULT_OPENROUTER_MODELS,
  getAiModelCandidates,
} from "@/lib/ai/client";

const ORIGINAL_ENV = { ...process.env };

function clearAiEnv() {
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  delete process.env.GEMINI_MODEL;
  delete process.env.GROQ_API_KEY;
  delete process.env.GROQ_MODEL;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_MODEL;
}

describe("AI provider priority fallback queue", () => {
  beforeEach(() => {
    clearAiEnv();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("orders candidates by strict priority: Gemini -> Groq -> OpenRouter", () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google-key";
    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";

    const candidates = getAiModelCandidates();
    const providersInOrder = candidates.map((c) => c.provider);

    const firstGoogle = providersInOrder.indexOf("google");
    const firstGroq = providersInOrder.indexOf("groq");
    const firstOpenRouter = providersInOrder.indexOf("openrouter");

    expect(firstGoogle).toBe(0);
    expect(firstGroq).toBeGreaterThan(firstGoogle);
    expect(firstOpenRouter).toBeGreaterThan(firstGroq);

    expect(
      candidates.filter((c) => c.provider === "google").map((c) => c.id)
    ).toEqual([...DEFAULT_GEMINI_MODELS]);
    expect(
      candidates.filter((c) => c.provider === "groq").map((c) => c.id)
    ).toEqual([...DEFAULT_GROQ_MODELS]);
    expect(
      candidates.filter((c) => c.provider === "openrouter").map((c) => c.id)
    ).toEqual([...DEFAULT_OPENROUTER_MODELS]);
  });

  it("returns only Google candidates when only Gemini key is configured", () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google-key";

    const candidates = getAiModelCandidates();
    expect(candidates.every((c) => c.provider === "google")).toBe(true);
    expect(candidates).toHaveLength(DEFAULT_GEMINI_MODELS.length);
  });

  it("returns Groq candidates cleanly when Gemini key is absent", () => {
    process.env.GROQ_API_KEY = "test-groq-key";

    const candidates = getAiModelCandidates();
    expect(candidates.every((c) => c.provider === "groq")).toBe(true);
    expect(candidates).toHaveLength(DEFAULT_GROQ_MODELS.length);

    const llamaCandidate = candidates.find(
      (c) => c.id === "llama-3.3-70b-versatile"
    );
    expect(llamaCandidate?.providerOptions).toEqual({
      groq: { structuredOutputs: false },
    });
  });

  it("prepends custom configured model IDs without duplicating defaults", () => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-google-key";
    process.env.GEMINI_MODEL = DEFAULT_GEMINI_MODELS[1];
    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.GROQ_MODEL = "qwen/qwen3-32b";
    process.env.OPENROUTER_API_KEY = "test-openrouter-key";
    process.env.OPENROUTER_MODEL = "openrouter/free";

    const candidates = getAiModelCandidates();
    const googleIds = candidates
      .filter((c) => c.provider === "google")
      .map((c) => c.id);
    const groqIds = candidates
      .filter((c) => c.provider === "groq")
      .map((c) => c.id);
    const openrouterIds = candidates
      .filter((c) => c.provider === "openrouter")
      .map((c) => c.id);

    expect(googleIds[0]).toBe(DEFAULT_GEMINI_MODELS[1]);
    expect(googleIds).toHaveLength(DEFAULT_GEMINI_MODELS.length);
    expect(groqIds[0]).toBe("qwen/qwen3-32b");
    expect(groqIds).toHaveLength(DEFAULT_GROQ_MODELS.length + 1);
    expect(openrouterIds).toEqual(["openrouter/free"]);
  });

  it("throws a clear configuration error when no AI provider keys are set", () => {
    expect(() => getAiModelCandidates()).toThrow(/Nenhum provedor de IA/i);
  });
});
