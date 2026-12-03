export interface MathSegment {
  type: "text" | "inline-math" | "block-math";
  content: string;
}

const MATH_AND_UNIT_WHITELIST = new Set([
  "kg",
  "mg",
  "cg",
  "dg",
  "hg",
  "km",
  "hm",
  "dam",
  "dm",
  "cm",
  "mm",
  "um",
  "nm",
  "ml",
  "cl",
  "dl",
  "hl",
  "mol",
  "atm",
  "cal",
  "kcal",
  "kwh",
  "wh",
  "hz",
  "khz",
  "mhz",
  "ghz",
  "pa",
  "kpa",
  "mpa",
  "rad",
  "sen",
  "cos",
  "tan",
  "tg",
  "sec",
  "csc",
  "cot",
  "cotg",
  "cossec",
  "arcsen",
  "arccos",
  "arctan",
  "arctg",
  "senh",
  "cosh",
  "tanh",
  "log",
  "ln",
  "exp",
  "lim",
  "mod",
  "det",
  "max",
  "min",
  "sup",
  "inf",
  "mmc",
  "mdc",
  "dx",
  "dy",
  "dz",
  "dt",
  "du",
  "dv",
]);

/**
 * Repara comandos LaTeX corrompidos quando LLMs geram JSON com barra simples
 * (`\frac`, `\times`, `\theta`, `\beta`, `\right`), o que o parser transforma em
 * caracteres de controle (`\f`, `\t`, `\b`, `\r`).
 */
export function repairCorruptedLatex(raw: string): string {
  if (!raw) return "";

  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/\u000c(?=[a-zA-Z])/g, "\\f")
    .replace(/\u000c/g, " ")
    .replace(
      /\u0009(imes|heta|ext(?:bf|it|rm|sf|tt)?(?=\s*\{)|anh?|au|o(?![a-zA-ZÀ-ÿ])|op(?![a-zA-ZÀ-ÿ])|riangle(?:down|left|right)?|ilde|hickapprox|herefore)/g,
      "\\t$1"
    )
    .replace(/\u0009/g, " ")
    .replace(
      /\u0008(eta|inom|ar|egin|oxed|ullet|oldsymbol|igg?[lrm]?|matrix|mod|ot|owtie|race)/g,
      "\\b$1"
    )
    .replace(/\u0008/g, "")
    .replace(
      /\r(ight(?:arrow|harpoonup|harpoondown|leftharpoons)?|ho|angle|ceil|floor|oot)/g,
      "\\r$1"
    )
    .replace(/\r/g, "\n")
    .replace(/\u000b(ec|dots|ert|dash|matrix|space)/g, "\\v$1")
    .replace(/\u000b/g, " ")
    .replace(
      /(?<=[^\n])\n(eq(?![a-zA-ZÀ-ÿ])|abla(?![a-zA-ZÀ-ÿ])|otin(?![a-zA-ZÀ-ÿ])|leq(?![a-zA-ZÀ-ÿ])|geq(?![a-zA-ZÀ-ÿ]))/g,
      "\\n$1"
    )
    .replace(/(?<![\\a-zA-Z])imes(?![a-zA-ZÀ-ÿ])/g, "\\times")
    .replace(
      /(?<![\\a-zA-Z])rac(?=\s*\{[^{}]+\}\s*\{[^{}]+\})/g,
      "\\frac"
    );
}

/**
 * Evita que pares de cifrões monetários (`R$ 1.000,00 ... R$ 20,00`) sejam
 * interpretados como delimitadores LaTeX `$...$`.
 */
export function isLikelyLatexMath(inner: string): boolean {
  const trimmed = inner.trim();
  if (!trimmed) return false;

  const withoutTextCommands = trimmed
    .replace(/\\(?:text|mathrm|textbf|textit|operatorname)\s*\{[^{}]*\}/g, " ")
    .trim();

  if (!withoutTextCommands) return true;

  // Texto em português acentuado fora de \text{...} indica prosa, não fórmula
  if (/[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]/.test(withoutTextCommands)) {
    return false;
  }

  // Palavras de 2+ letras fora de comandos \cmd que não pertencem ao vocabulário matemático/SI
  const withoutCommands = withoutTextCommands.replace(/\\[a-zA-Z]+/g, " ");
  const proseWords = (withoutCommands.match(/[a-zA-Z]{2,}/g) || []).filter(
    (w) => !MATH_AND_UNIT_WHITELIST.has(w.toLowerCase())
  );

  // Permite no máximo uma sigla/monômio implícito como `mc` (`E=mc^2`) ou `ab`;
  // 2+ palavras comuns indicam texto corrido capturado entre cifrões monetários
  if (proseWords.length >= 2) {
    return false;
  }

  // Valor monetário solto seguido de palavra (ex: `1.000,00 e ...`)
  if (/^\d{1,3}(?:\.\d{3})*,\d{2}\s+[a-zA-Z]/.test(withoutTextCommands)) {
    return false;
  }

  return true;
}

/**
 * Normaliza expressões LaTeX (expoentes sem chaves, vírgula decimal PT-BR,
 * comandos trigonométricos em português e escapes quebrados) antes do KaTeX.
 */
export function normalizeLatexMath(expr: string): string {
  return repairCorruptedLatex(expr)
    .replace(/(?<![\\a-zA-Z])rac(?=\s*\{)/g, "\\frac")
    .replace(/(?<![\\a-zA-Z])heta(?![a-zA-Z])/g, "\\theta")
    .replace(/(?<![\\a-zA-Z])ext(?=\s*\{)/g, "\\text")
    .replace(/(?<![\\a-zA-Z])ightarrow(?![a-zA-Z])/g, "\\rightarrow")
    .replace(/(?<![\\a-zA-Z])ight(?=\s*[)\]|}>.])/g, "\\right")
    .replace(/(?<![\\a-zA-Z])eft(?=\s*[(\[{|.])/g, "\\left")
    .replace(/\\cdotp/g, "\\cdot")
    .replace(
      /\\(sen|tg|cotg|cossec|arcsen|arctg|mmc|mdc)\b/g,
      "\\operatorname{$1}"
    )
    .replace(/\\degree\b/g, "^\\circ ")
    .replace(/°/g, "^\\circ ")
    .replace(/×/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/±/g, "\\pm ")
    .replace(/≤/g, "\\leq ")
    .replace(/≥/g, "\\geq ")
    .replace(/≠/g, "\\neq ")
    .replace(/≈/g, "\\approx ")
    .replace(/∞/g, "\\infty ")
    .replace(/(?<!\\)<=/g, "\\leq ")
    .replace(/(?<!\\)>=/g, "\\geq ")
    .replace(/!=/g, "\\neq ")
    .replace(/(\d),(\d)/g, "$1{,}$2")
    .replace(/\^([+-]?\d{2,}|-\d+|\+\d+)/g, "^{$1}")
    .replace(/_([+-]?\d{2,}|-\d+)/g, "_{$1}")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "-": "⁻",
  "+": "⁺",
};

const SUBSCRIPT_MAP: Record<string, string> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
  "-": "₋",
  "+": "₊",
};

function mapScriptChars(raw: string, table: Record<string, string>): string {
  return raw
    .split("")
    .map((ch) => table[ch] ?? ch)
    .join("");
}

export interface ReadableMathRun {
  text: string;
  script?: "sup" | "sub";
}

function normalizeMathBodyForReadable(expr: string): string {
  if (!expr) return "";
  let out = repairCorruptedLatex(expr)
    .replace(/\\operatorname\{([^{}]+)\}/g, "$1")
    .replace(/\\(?:text|mathrm|textbf|textit|mathbf)\{([^{}]+)\}/g, "$1")
    .replace(/\\mathbb\{R\}/g, "ℝ")
    .replace(/\\mathbb\{N\}/g, "ℕ")
    .replace(/\\mathbb\{Z\}/g, "ℤ")
    .replace(/\\mathbb\{Q\}/g, "ℚ")
    .replace(/(\d)\{,\}(\d)/g, "$1,$2")
    .replace(/\\left\s*/g, "")
    .replace(/\\right\s*/g, "")
    .replace(/\^\{\\circ\}|\\circ|\\degree/g, "°")
    .replace(
      /\\(?:d|t)?frac\{((?:[^{}]|\{[^{}]*\})+)\}\{((?:[^{}]|\{[^{}]*\})+)\}/g,
      "($1)/($2)"
    )
    .replace(
      /\\sqrt\[([^\]]+)\]\{((?:[^{}]|\{[^{}]*\})+)\}/g,
      "^{$1}√($2)"
    )
    .replace(/\\sqrt\{((?:[^{}]|\{[^{}]*\})+)\}/g, "√($1)")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\div/g, "÷")
    .replace(/\\pm/g, "±")
    .replace(/\\mp/g, "∓")
    .replace(/\\leq?/g, "≤")
    .replace(/\\geq?/g, "≥")
    .replace(/\\neq?/g, "≠")
    .replace(/\\approx/g, "≈")
    .replace(/\\equiv/g, "≡")
    .replace(/\\cong/g, "≅")
    .replace(/\\sim/g, "∼")
    .replace(/\\propto/g, "∝")
    .replace(/\\infty/g, "∞")
    .replace(/\\rightarrow|\\to\b/g, "→")
    .replace(/\\leftarrow/g, "←")
    .replace(/\\leftrightarrow/g, "↔")
    .replace(/\\Rightarrow/g, "⇒")
    .replace(/\\Leftrightarrow/g, "⇔")
    .replace(/\\notin/g, "∉")
    .replace(/\\in\b/g, "∈")
    .replace(/\\subseteq/g, "⊆")
    .replace(/\\subset/g, "⊂")
    .replace(/\\cup/g, "∪")
    .replace(/\\cap/g, "∩")
    .replace(/\\emptyset/g, "∅")
    .replace(/\\forall/g, "∀")
    .replace(/\\exists/g, "∃")
    .replace(/\\therefore/g, "∴")
    .replace(/\\because/g, "∵")
    .replace(/\\perp/g, "⊥")
    .replace(/\\parallel/g, "∥")
    .replace(/\\angle/g, "∠")
    .replace(/\\triangle/g, "△")
    .replace(/\\sum/g, "∑")
    .replace(/\\prod/g, "∏")
    .replace(/\\int/g, "∫")
    .replace(/\\partial/g, "∂")
    .replace(/\\nabla/g, "∇")
    .replace(/\\pi/g, "π")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\Omega/g, "Ω")
    .replace(/\\Sigma/g, "Σ")
    .replace(/\\Phi/g, "Φ")
    .replace(/\\Theta/g, "Θ")
    .replace(/\\Gamma/g, "Γ")
    .replace(/\\Lambda/g, "Λ")
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\gamma/g, "γ")
    .replace(/\\delta/g, "δ")
    .replace(/\\varepsilon|\\epsilon/g, "ε")
    .replace(/\\theta/g, "θ")
    .replace(/\\lambda/g, "λ")
    .replace(/\\mu/g, "μ")
    .replace(/\\rho/g, "ρ")
    .replace(/\\sigma/g, "σ")
    .replace(/\\tau/g, "τ")
    .replace(/\\phi/g, "φ")
    .replace(/\\omega/g, "ω");

  // Resolve frações simples aninhadas em uma segunda passada
  out = out.replace(
    /\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g,
    "($1)/($2)"
  );

  return out.replace(/\s+/g, " ").trim();
}

/**
 * Converte uma expressão matemática LaTeX em Unicode legível (fallback seguro
 * caso alguma fórmula inválida falhe no KaTeX ou para saída em string pura).
 */
export function formatMathReadableFallback(expr: string): string {
  const normalized = normalizeMathBodyForReadable(expr);
  if (!normalized) return "";
  return normalized
    .replace(/\^\{([0-9+-]+)\}/g, (_m, exp: string) =>
      mapScriptChars(exp, SUPERSCRIPT_MAP)
    )
    .replace(/\^([0-9+-]+)/g, (_m, exp: string) =>
      mapScriptChars(exp, SUPERSCRIPT_MAP)
    )
    .replace(/_\{([0-9+-]+)\}/g, (_m, sub: string) =>
      mapScriptChars(sub, SUBSCRIPT_MAP)
    )
    .replace(/_([0-9+-]+)/g, (_m, sub: string) =>
      mapScriptChars(sub, SUBSCRIPT_MAP)
    );
}

/**
 * Tokeniza texto misto + LaTeX em runs com `script: "sup" | "sub"` nativos
 * para que arquivos .docx funcionem em qualquer SO/celular sem depender de glifos
 * Unicode raros (como subscritos ₅..₉).
 */
export function tokenizeMathReadableRuns(
  raw: string | null | undefined
): ReadableMathRun[] {
  if (!raw) return [];
  const segments = parseMathSegments(raw);
  const runs: ReadableMathRun[] = [];

  for (const seg of segments) {
    if (seg.type === "text") {
      if (seg.content) runs.push({ text: seg.content });
      continue;
    }

    const body = normalizeMathBodyForReadable(seg.content);
    const scriptRegex = /\^\{([^{}]+)\}|\^([0-9+-]+)|_\{([^{}]+)\}|_([0-9a-zA-Z+-]+)/g;
    let cursor = 0;

    for (const m of body.matchAll(scriptRegex)) {
      const idx = m.index ?? 0;
      if (idx > cursor) {
        runs.push({ text: body.slice(cursor, idx) });
      }
      if (m[1] !== undefined || m[2] !== undefined) {
        runs.push({ text: m[1] ?? m[2], script: "sup" });
      } else {
        runs.push({ text: m[3] ?? m[4], script: "sub" });
      }
      cursor = idx + m[0].length;
    }

    if (cursor < body.length) {
      runs.push({ text: body.slice(cursor) });
    }
  }

  return runs;
}

function preprocessPlainMath(text: string): string {
  // Preserva URLs, placeholders monetários e segmentos $...$ recém-criados
  const preserved: string[] = [];
  const hold = (match: string) => {
    const idx = preserved.push(match) - 1;
    return `__KEEP_PH_${idx}__`;
  };

  let working = text.replace(/https?:\/\/\S+|__CUR_PH_\d+__/g, hold);

  // Desescapa cifrão literal fora de matemática (`\$` -> `$`)
  working = working.replace(/\\\$/g, "$");

  // Normaliza multiplicação numérica isolada (sem afetar `**negrito**`)
  working = working.replace(
    /(?<!\*)(\d|\))\s*\*\s*(?!\*)(\(|\d|[a-zA-Z]|\\)/g,
    "$1 × $2"
  );

  // 1) Converte comandos LaTeX soltos fora de $...$ (suportando 1 nível de chaves aninhadas)
  working = working.replace(
    /(?:\b\d+(?:[.,]\d+)?\s*)?\\(?:(?:d|t)?frac\{(?:[^{}]|\{[^{}]*\})+\}\{(?:[^{}]|\{[^{}]*\})+\}|sqrt(?:\[[^\]]+\])?\{(?:[^{}]|\{[^{}]*\})+\}|binom\{[^{}]+\}\{[^{}]+\}|(?:vec|overline|widehat|hat|bar)\{[^{}]+\}|times|cdot|div|pm|mp|leq?|geq?|neq?|approx|equiv|propto|infty|pi|alpha|beta|gamma|Gamma|delta|Delta|varepsilon|epsilon|theta|Theta|lambda|Lambda|mu|rho|sigma|Sigma|tau|phi|Phi|omega|Omega|rightarrow|Rightarrow|leftarrow|leftrightarrow|Leftrightarrow|to|in|notin|subset|subseteq|cup|cap|emptyset|forall|exists|therefore|perp|parallel|angle|triangle|sum|prod|int|lim|sen|sin|cos|tan|tg|log|ln|degree|circ)(?:\s*10\^\{?[+-]?\d+\}?|\s*\{?[+-]?\d+\}?)?/g,
    (match) => hold(`$${match.trim()}$`)
  );

  // 2) Converte potências explícitas fora de $...$, como `10^-6`, `10^{-6}`, `10^15`, `x^2`, `s^-2`
  working = working.replace(
    /\b([A-Za-z0-9]+)\^(\{[^{}\n]+\}|[+-]?\d+)(?![A-Za-z0-9_])/g,
    (_m, base: string, exp: string) => {
      const cleanExp =
        exp.startsWith("{") && exp.endsWith("}") ? exp.slice(1, -1) : exp;
      return hold(`$${base}^{${cleanExp}}$`);
    }
  );

  // 3) Converte subscritos simples de variáveis/fórmulas (`x_1`, `v_0`, `a_n`, `H_2O`, `H_2SO_4`, `y_{max}`)
  working = working.replace(
    /(?<![\\a-zA-Z0-9_])([A-Za-z]{1,2})_(\d{1,3}|[a-z](?![a-zA-Z0-9_])|\{[^{}\n]+\})(?![a-z0-9_])/g,
    (_m, base: string, sub: string) => {
      const cleanSub =
        sub.startsWith("{") && sub.endsWith("}") ? sub.slice(1, -1) : sub;
      return hold(`$${base}_{${cleanSub}}$`);
    }
  );

  // 4) Converte frações numéricas simples (`1/2`, `3/4`) sem quebrar datas (`12/05/2026`)
  working = working.replace(
    /(?<![\d/$a-zA-Z])(\d{1,4})\/(\d{1,4})(?![\d/$a-zA-Z])/g,
    (_m, num: string, den: string) => hold(`$\\frac{${num}}{${den}}$`)
  );

  // Restaura todos os placeholders (resolve referências aninhadas, se houver)
  for (let pass = 0; pass < 2; pass++) {
    working = working.replace(
      /__KEEP_PH_(\d+)__/g,
      (_m, idx: string) => preserved[Number(idx)] ?? ""
    );
  }
  return working;
}

/**
 * Divide uma string mista (texto + LaTeX + frações simples + moeda segura)
 * em segmentos estruturados para renderização com KaTeX.
 */
export function parseMathSegments(rawText: string): MathSegment[] {
  if (!rawText) return [];

  const repaired = repairCorruptedLatex(rawText);

  // Protege valores monetários (`R$`, `US$`, `U$`, `CA$`, `AU$`, `NZ$`) com ou sem `\`
  const currencyPlaceholders: string[] = [];
  const protectedText = repaired.replace(
    /(?:^|(?<=[\s(\["'“‘:;,-]))(R|US|U|CA|AU|NZ)\\?\$(?=\s*\d|\s|$)/gi,
    (_m, prefix: string) => {
      const idx = currencyPlaceholders.push(`${prefix}$`) - 1;
      return `__CUR_PH_${idx}__`;
    }
  );

  const restoreCurrency = (s: string) =>
    s.replace(
      /__CUR_PH_(\d+)__/g,
      (_m, idx: string) => currencyPlaceholders[Number(idx)] ?? ""
    );

  // Separa delimitadores explícitos: $$...$$, \[...\], \(...\), $...$
  const explicitTokenRegex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)(?<!\\)\$)/g;

  const segments: MathSegment[] = [];
  let lastIndex = 0;

  for (const match of protectedText.matchAll(explicitTokenRegex)) {
    const idx = match.index ?? 0;
    const token = match[0];

    const isSingleDollar =
      token.startsWith("$") &&
      token.endsWith("$") &&
      !(token.startsWith("$$") && token.endsWith("$$"));

    if (isSingleDollar && !isLikelyLatexMath(restoreCurrency(token.slice(1, -1)))) {
      // Falso positivo entre dois `$` no texto corrido: ignora este match
      continue;
    }

    if (idx > lastIndex) {
      pushPreprocessedPlain(protectedText.slice(lastIndex, idx), segments);
    }

    if (token.startsWith("$$") && token.endsWith("$$")) {
      segments.push({
        type: "block-math",
        content: normalizeLatexMath(restoreCurrency(token.slice(2, -2))),
      });
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      segments.push({
        type: "block-math",
        content: normalizeLatexMath(restoreCurrency(token.slice(2, -2))),
      });
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      segments.push({
        type: "inline-math",
        content: normalizeLatexMath(restoreCurrency(token.slice(2, -2))),
      });
    } else if (isSingleDollar) {
      segments.push({
        type: "inline-math",
        content: normalizeLatexMath(restoreCurrency(token.slice(1, -1))),
      });
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < protectedText.length) {
    pushPreprocessedPlain(protectedText.slice(lastIndex), segments);
  }

  return segments.map((seg) =>
    seg.type === "text"
      ? { ...seg, content: restoreCurrency(seg.content) }
      : seg
  );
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
