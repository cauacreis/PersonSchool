import katex from "katex";
import { parseMathSegments } from "@/lib/math/format-math";

interface MathTextProps {
  text: string | null | undefined;
  className?: string;
}

export function MathText({ text, className }: MathTextProps) {
  if (!text) return null;

  const segments = parseMathSegments(text);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === "text") {
          return <span key={idx}>{seg.content}</span>;
        }

        const displayMode = seg.type === "block-math";
        const html = katex.renderToString(seg.content, {
          displayMode,
          throwOnError: false,
          strict: false,
          trust: false,
        });

        return displayMode ? (
          <span
            key={idx}
            className="my-2 block overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : (
          <span
            key={idx}
            className="inline-block align-middle"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
