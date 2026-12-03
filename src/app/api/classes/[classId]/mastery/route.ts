import { NextResponse } from "next/server";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { escapeCsvCell } from "@/lib/security/sanitize";
import {
  CATEGORY_LABELS,
  EMPHASIS_LABELS,
  MASTERY_BAND_LABELS,
} from "@/lib/utils";

export async function GET(
  request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;
  const workspace = await loadClassWorkspaceData(auth.supabase, classId);

  if (!workspace) {
    return jsonError("Turma não encontrada.", 404);
  }

  const url = new URL(request.url);
  if (url.searchParams.get("format") === "csv") {
    const header = [
      "Tópico",
      "Categoria",
      "BNCC",
      "Média (%)",
      "Situação",
      "Críticos",
      "Em desenvolvimento",
      "Consolidados",
      "Amostra (alunos)",
      "Prioridade no plano",
      "Dificuldades frequentes",
    ]
      .map(escapeCsvCell)
      .join(";");

    const rows = workspace.mastery.topicMasteries.map((t) =>
      [
        t.title,
        CATEGORY_LABELS[t.category] || t.category,
        t.bnccCode || "",
        t.averagePct !== null ? `${Math.round(t.averagePct)}%` : "",
        MASTERY_BAND_LABELS[t.band] || t.band,
        t.criticalCount,
        t.developingCount,
        t.proficientCount,
        t.sampleSize,
        EMPHASIS_LABELS[t.recommendedEmphasis] || t.recommendedEmphasis,
        t.topMisconceptions.map((m) => `${m.text} (${m.count}x)`).join(" | "),
      ]
        .map(escapeCsvCell)
        .join(";")
    );

    const csvContent = "\uFEFF" + [header, ...rows].join("\r\n");
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="dificuldades-turma-${classId.slice(0, 8)}.csv"`,
      },
    });
  }

  return NextResponse.json({ mastery: workspace.mastery });
}
