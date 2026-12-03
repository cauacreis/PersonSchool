import katex from "katex";
import { describe, expect, it } from "vitest";
import {
  formatMathReadableFallback,
  normalizeLatexMath,
  parseMathSegments,
  repairCorruptedLatex,
  tokenizeMathReadableRuns,
} from "../format-math";

describe("format-math", () => {
  it("normalizes multi-digit and negative exponents without braces", () => {
    expect(normalizeLatexMath("10^-6")).toBe("10^{-6}");
    expect(normalizeLatexMath("9 \\times 10^15")).toBe("9 \\times 10^{15}");
  });

  it("normalizes Brazilian decimal commas and Portuguese trig commands for KaTeX", () => {
    expect(normalizeLatexMath("-3,5 °C")).toBe("-3{,}5 ^\\circ C");
    expect(normalizeLatexMath("\\sen(30°) + \\tg(x)")).toBe(
      "\\operatorname{sen}(30^\\circ ) + \\operatorname{tg}(x)"
    );
  });

  it("repairs LaTeX commands corrupted by JSON control characters (\\f, \\t, \\b, \\r)", () => {
    const broken =
      "$-3 + 2 \u0009imes (\u000Crac{1}{2} - \u000Crac{3}{4})$ e -\u000Crac{5}{4} e \u0008eta \u000Dightarrow \u0009heta";
    const repaired = repairCorruptedLatex(broken);
    expect(repaired).toContain("\\times");
    expect(repaired).toContain("\\frac{1}{2}");
    expect(repaired).toContain("\\frac{3}{4}");
    expect(repaired).toContain("-\\frac{5}{4}");
    expect(repaired).toContain("\\beta");
    expect(repaired).toContain("\\rightarrow");
    expect(repaired).toContain("\\theta");

    const segments = parseMathSegments(
      "Calcule $-3 + 2 \u0009imes (\u000Crac{1}{2} - \u000Crac{3}{4})$ ou -\u000Crac{5}{4} °C."
    );
    const mathParts = segments
      .filter((s) => s.type === "inline-math")
      .map((s) => s.content);
    expect(mathParts).toEqual([
      "-3 + 2 \\times (\\frac{1}{2} - \\frac{3}{4})",
      "\\frac{5}{4}",
    ]);
  });

  it("never treats currency dollar signs like R$ 1.000,00 ... R$ 20,00 as LaTeX math", () => {
    const text =
      "Uma empresa tem custo fixo mensal de R$ 1.000,00 e custo variável de R$ 20,00 por unidade produzida. Cada unidade é vendida por R$ 50,00.";
    const noSpaceText =
      "Uma empresa tem custo fixo mensal de R$1.000,00 e custo variável de R$ 20,00.";

    for (const sample of [text, noSpaceText]) {
      const segments = parseMathSegments(sample);
      expect(segments.every((s) => s.type === "text")).toBe(true);
      expect(segments.map((s) => s.content).join("")).toBe(sample);
    }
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

  it("handles nested LaTeX, subscripts and powers outside $ delimiters without double-wrapping", () => {
    const segments = parseMathSegments(
      "Considere \\frac{\\sqrt{2}}{2}, velocidade v_0 e 10^{-6} m."
    );
    expect(segments.filter((s) => s.type === "inline-math")).toEqual([
      { type: "inline-math", content: "\\frac{\\sqrt{2}}{2}" },
      { type: "inline-math", content: "v_{0}" },
      { type: "inline-math", content: "10^{-6}" },
    ]);
  });

  it("does not mangle dates like 12/05/2026 or URLs or Markdown bold", () => {
    const segments = parseMathSegments(
      "**Importante:** entrega em 12/05/2026 via https://example.com/1/2"
    );
    expect(segments.some((s) => s.type !== "text")).toBe(false);
    expect(segments.map((s) => s.content).join("")).toContain("**Importante:**");
  });

  it("parses explicit \\(...\\) and $...$ math delimiters and produces clean fallback", () => {
    const segments = parseMathSegments("Massa de \\(10^-6 kg\\) e $E = mc^2$.");
    expect(segments.filter((s) => s.type === "inline-math")).toEqual([
      { type: "inline-math", content: "10^{-6} kg" },
      { type: "inline-math", content: "E = mc^2" },
    ]);
    expect(formatMathReadableFallback("\\frac{1}{2} \\times 10^{-6}")).toBe(
      "(1)/(2) × 10⁻⁶"
    );
  });

  it("renders a full battery of school math, physics, chemistry and currency texts via real KaTeX without errors", () => {
    const samples = [
      "Calcule $-3 + 2 \u0009imes (\u000Crac{1}{2} - \u000Crac{3}{4})$ em $-\u000Crac{5}{4}$ °C.",
      "Uma empresa tem custo fixo mensal de R$ 1.000,00 e custo variável de R$ 20,00 por unidade produzida.",
      "Em dólares, o produto custa US$ 150,00 e o desconto é de U$ 30,00.",
      "Determine \\(\\Delta = b^2 - 4ac\\) para $x^2 - 5x + 6 = 0$ com $x_1 = 2$ e $x_2 = 3$.",
      "Calcule $\\sen(30°) + \\cos(60°) + \\tg(45°)$ e $3,5 \\times 10^{-6} \\text{ C}$.",
      "Na reação $2H_2O + CO_2 \\rightarrow H_2CO_3$, calcule a massa molar.",
      "Fórmula química simples fora de cifrão: H_2O e H_2SO_4 e v_0 = 10 m/s.",
      "Considere $x \\in \\mathbb{R}$ com $x \\geq -3,5$ e $x \\neq 0$, além de $\\sqrt[3]{27} = 3$.",
      "Calcule $\\int_0^1 x^2\\,dx = \\frac{1}{3}$ e $\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$.",
    ];

    for (const sample of samples) {
      const segments = parseMathSegments(sample);
      for (const seg of segments) {
        if (seg.type !== "text") {
          const html = katex.renderToString(seg.content, {
            displayMode: seg.type === "block-math",
            throwOnError: true,
            strict: false,
            trust: false,
          });
          expect(html).not.toContain("katex-error");
        }
      }
    }
  });

  it("produces native superscript and subscript runs for cross-device DOCX compatibility", () => {
    const runs = tokenizeMathReadableRuns("Água H_2O a 10^{-6} m com R$ 50,00");
    expect(runs).toEqual([
      { text: "Água " },
      { text: "H" },
      { text: "2", script: "sub" },
      { text: "O a " },
      { text: "10" },
      { text: "-6", script: "sup" },
      { text: " m com R$ 50,00" },
    ]);
  });
});
