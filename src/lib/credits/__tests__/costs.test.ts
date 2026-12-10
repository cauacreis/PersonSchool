import { describe, expect, it } from "vitest";
import {
  calculateOpenEndedGradingCostTenths,
  CREDIT_COSTS_TENTHS,
  formatCredits,
  WELCOME_CREDITS_TENTHS,
} from "@/lib/credits/costs";

describe("credits costs and formatting", () => {
  it("formats integer and half credits in PT-BR notation", () => {
    expect(WELCOME_CREDITS_TENTHS).toBe(120);
    expect(formatCredits(120)).toBe("12");
    expect(formatCredits(5)).toBe("0,5");
    expect(formatCredits(15)).toBe("1,5");
    expect(formatCredits(0)).toBe("0");
    expect(formatCredits(-10)).toBe("0");
  });

  it("charges 1 credit per batch of up to 10 open-ended answers", () => {
    expect(calculateOpenEndedGradingCostTenths(0)).toBe(0);
    expect(calculateOpenEndedGradingCostTenths(1)).toBe(
      CREDIT_COSTS_TENTHS.grade_open_ended_batch
    );
    expect(calculateOpenEndedGradingCostTenths(10)).toBe(
      CREDIT_COSTS_TENTHS.grade_open_ended_batch
    );
    expect(calculateOpenEndedGradingCostTenths(11)).toBe(
      CREDIT_COSTS_TENTHS.grade_open_ended_batch * 2
    );
  });
});
