import { useId } from "react";
import type { CSSProperties } from "react";

export interface ResponsiveTableProps {
  caption: string;
  columns: string[];
  children: React.ReactNode;
}

export function ResponsiveTable({
  caption,
  columns,
  children,
}: ResponsiveTableProps) {
  const captionId = useId();
  const labelVars: Record<string, string> = {};
  columns.forEach((col, index) => {
    if (index > 0) {
      labelVars[`--label-${index + 1}`] = `"${col.replace(/"/g, '\\"')}"`;
    }
  });

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="ps-table-wrapper focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      <table className="ps-table" style={labelVars as CSSProperties}>
        <caption id={captionId} className="visually-hidden">
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col} scope="col">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
