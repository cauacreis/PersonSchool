export interface MathSegment {
  type: "text" | "inline-math" | "block-math";
  content: string;
}

/**
 * Normaliza expoentes sem chaves como `10^-6` -> `10^{-6}` e `10^15` -> `10^{15}`
 * antes de enviar ao KaTeX.
 */
export function normalizeLatexMath(expr: string): string {
  return expr
    .replace(/\^([+-]?\d{2,}|-\d+)/g, "^{$1}")
    .replace(/\\cdotp/g, "\\cdot");
}

function preprocessPlainMath(text: string): string {
  // Não mexer em URLs
  const urlPlaceholders: string[] = [];
  let working = text.replace(/https?:\/\/\S+/g, (match) => {
    const idx = urlPlaceholders.push(match) - 1;
    return `__URL_PH_${idx}__`;
  });

  // Normaliza multiplicação numérica isolada: `2 * (1/2)` -> `2 \times (1/2)` quando cercada por números/parênteses
  working = working.replace(
    /(\d|\))\s*\*\s*(\(|\d|[a-zA-Z])/g,
    "$1 × $2"
  );

  // Converte comandos LaTeX soltos fora de $...$ (ex: `9 \times 10^15`, `\frac{1}{2}`, `\sqrt{4}`)
  working = working.replace(
    /(?<!\$)(?:\b\d+(?:[.,]\d+)?\s*)?\\(?:frac\{[^{}]+\}\{[^{}]+\}|sqrt\{[^{}]+\}|times|cdot|div|pm|leq|geq|neq|approx|pi|alpha|beta|gamma|delta|Delta|theta|lambda|omega|Omega|mu)(?:\s*10\^[+-]?\d+|\s*\{?[+-]?\d+\}?)?(?!\$)/g,
    (match) => `$${match.trim()}$`
  );

  // Converte potências explícitas fora de $...$, como `10^-6`, `10^15`, `x^2`, `s^-2`
  working = working.replace(
    /(?<!\$)\b([A-Za-z0-9]+)\^([+-]?\d+)\b(?!\$)/g,
    (_m, base: string, exp: string) => `$${base}^{${exp}}$`
  );

  // Converte frações numéricas simples (ex: `1/2`, `3/4`) sem quebrar datas (`12/05/2026`)
  working = working.replace(
    /(?<![\d/$])(\d{1,4})\/(\d{1,4})(?![\d/$])/g,
    (_m, num: string, den: string) => `$\\frac{${num}}{${den}}$`
  );

  return working.replace(
    /__URL_PH_(\d+)__/g,
    (_m, idx: string) => urlPlaceholders[Number(idx)] ?? ""
  );
}

/**
 * Divide uma string mista (texto + LaTeX + frações simples) em segmentos seguros
 * para renderização com KaTeX.
 */
export function parseMathSegments(rawText: string): MathSegment[] {
  if (!rawText) return [];

  // Primeiro separa delimitadores explícitos: $$...$$, \[...\], \(...\), $...$
  const explicitTokenRegex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$)/g;

  const segments: MathSegment[] = [];
  let lastIndex = 0;

  for (const match of rawText.matchAll(explicitTokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      const plainChunk = rawText.slice(lastIndex, idx);
      pushPreprocessedPlain(plainChunk, segments);
    }

    const token = match[0];
    if (token.startsWith("$$") && token.endsWith("$$")) {
      segments.push({
        type: "block-math",
        content: normalizeLatexMath(token.slice(2, -2).trim()),
      });
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      segments.push({
        type: "block-math",
        content: normalizeLatexMath(token.slice(2, -2).trim()),
      });
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      segments.push({
        type: "inline-math",
        content: normalizeLatexMath(token.slice(2, -2).trim()),
      });
    } else if (token.startsWith("$") && token.endsWith("$")) {
      segments.push({
        type: "inline-math",
        content: normalizeLatexMath(token.slice(1, -1).trim()),
      });
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < rawText.length) {
    pushPreprocessedPlain(rawText.slice(lastIndex), segments);
  }

  return segments;
}

function pushPreprocessedPlain(chunk: string, out: MathSegment[]) {
  const prepared = preprocessPlainMath(chunk);
  const inlineRegex = /\$([^$\n]+?)\$/g;
  let cursor = 0;

  for (const m of prepared.matchAll(inlineRegex)) {
    const idx = m.index ?? 0;
    if (idx > cursor) {
      out.push({ type: "text", content: prepared.slice(cursor, idx) });
    }
    out.push({
      type: "inline-math",
      content: normalizeLatexMath(m[1].trim()),
    });
    cursor = idx + m[0].length;
  }

  if (cursor < prepared.length) {
    out.push({ type: "text", content: prepared.slice(cursor) });
  }
}
