import katex from "katex";
import {
  formatMathReadableFallback,
  parseMathSegments,
} from "@/lib/math/format-math";

interface MathTextProps {
  text: string | null | undefined;
  className?: string;
}

function renderSafeKatexHtml(expr: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
    });
  } catch {
    return null;
  }
}

export function MathText({ text, className }: MathTextProps) {
  if (!text) return null;

  const segments = parseMathSegments(text);

  return (
    <span className={className ? `break-words ${className}` : "break-words"}>
      {segments.map((seg, idx) => {
        if (seg.type === "text") {
          return <span key={idx}>{seg.content}</span>;
        }

        const displayMode = seg.type === "block-math";
        const html = renderSafeKatexHtml(seg.content, displayMode);

        if (!html) {
          const fallback = formatMathReadableFallback(seg.content);
          return displayMode ? (
            <span key={idx} className="my-2 block font-mono-num">
              {fallback}
            </span>
          ) : (
            <span key={idx} className="font-mono-num">
              {fallback}
            </span>
          );
        }

        return displayMode ? (
          <span
            key={idx}
            className="ps-math-block my-2 block max-w-full overflow-x-auto py-1"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <span
            key={idx}
            className="ps-math-inline inline-block max-w-full overflow-x-auto py-0.5 align-middle"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
