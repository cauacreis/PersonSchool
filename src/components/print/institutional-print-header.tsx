import type { InstitutionalHeaderData } from "@/lib/supabase/profile-header";

export function InstitutionalPrintHeader({
  header,
}: {
  header?: InstitutionalHeaderData | null;
}) {
  if (!header) return null;
  const hasAny = Boolean(
    header.institution || header.headerNote || header.teacherName
  );
  if (!hasAny) return null;

  return (
    <div className="mb-4 rounded-lg border border-[#d4d4d4] bg-[#fafafa] px-4 py-2.5 text-center">
      {header.institution ? (
        <p className="text-xs font-semibold tracking-wide uppercase text-[#111111]">
          {header.institution}
        </p>
      ) : null}
      {header.headerNote || header.teacherName ? (
        <p className="mt-0.5 text-[11px] text-[#444444]">
          {[header.headerNote, header.teacherName ? `Prof.: ${header.teacherName}` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
    </div>
  );
}
