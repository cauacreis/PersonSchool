import { describe, expect, it } from "vitest";
import { normalizeLatexMath, parseMathSegments } from "../format-math";

describe("format-math", () => {
  it("normalizes multi-digit and negative exponents without braces", () => {
    expect(normalizeLatexMath("10^-6")).toBe("10^{-6}");
    expect(normalizeLatexMath("9 \\times 10^15")).toBe("9 \\times 10^{15}");
  });

  it("converts simple numeric fractions and multiplication signs in plain text", () => {
    const segments = parseMathSegments(
      "Qual é o resultado da expressão: -3 + 2 * (1/2 - 3/4)?"
    );
    const mathParts = segments
      .filter((s) => s.type === "inline-math")
      .map((s) => s.content);
    expect(mathParts).toEqual(["\\frac{1}{2}", "\\frac{3}{4}"]);
    const joinedText = segments
      .filter((s) => s.type === "text")
      .map((s) => s.content)
      .join("");
    expect(joinedText).toContain("2 × (");
  });

  it("does not mangle dates like 12/05/2026 or URLs", () => {
    const segments = parseMathSegments(
      "Entrega em 12/05/2026 via https://example.com/1/2"
    );
    expect(segments.some((s) => s.type !== "text")).toBe(false);
  });

  it("parses explicit \\(...\\) and $...$ math delimiters", () => {
    const segments = parseMathSegments("Massa de \\(10^-6 kg\\) e $E = mc^2$.");
    expect(segments.filter((s) => s.type === "inline-math")).toEqual([
      { type: "inline-math", content: "10^{-6} kg" },
      { type: "inline-math", content: "E = mc^2" },
    ]);
  });
});
