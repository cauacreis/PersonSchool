import { describe, expect, it } from "vitest";
import { estimateCostUsd, getModelPricingUsd } from "@/lib/ai/usage-logger";

describe("AI usage cost estimation", () => {
  it("calculates USD cost accurately for Flash-Lite and 2.5 Flash", () => {
    // 1M input ($0.10) + 1M output ($0.40) = $0.50
    expect(estimateCostUsd("gemini-flash-lite-latest", 1_000_000, 1_000_000)).toBe(
      0.5
    );
    // 10k input ($0.003) + 5k output ($0.0125) = $0.0155
    expect(estimateCostUsd("gemini-2.5-flash", 10_000, 5_000)).toBe(0.0155);
  });

  it("calculates cost for Groq and returns zero for free OpenRouter routes", () => {
    expect(estimateCostUsd("openai/gpt-oss-120b", 100_000, 50_000)).toBe(0.05);
    expect(estimateCostUsd("openrouter/free", 50_000, 20_000)).toBe(0);
    expect(getModelPricingUsd("meta-llama/llama-4-scout:free")).toEqual({
      inputPerMillionUsd: 0,
      outputPerMillionUsd: 0,
    });
  });

  it("handles invalid or negative token counts without NaN", () => {
    expect(estimateCostUsd("unknown-model", -100, Number.NaN)).toBe(0);
    expect(estimateCostUsd("custom-new-model", 500_000, 500_000)).toBe(0.5);
  });
});
