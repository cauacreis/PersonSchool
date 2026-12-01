import { NextResponse } from "next/server";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { escapeCsvCell } from "@/lib/security/sanitize";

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
      "Faixa",
      "Críticos",
      "Em desenvolvimento",
      "Consolidados",
      "Amostra",
      "Ênfase recomendada",
      "Equívocos frequentes",
    ]
      .map(escapeCsvCell)
      .join(",");

    const rows = workspace.mastery.topicMasteries.map((t) =>
      [
        t.title,
        t.category,
        t.bnccCode || "",
        t.averagePct !== null ? t.averagePct : "",
        t.band,
        t.criticalCount,
        t.developingCount,
        t.proficientCount,
        t.sampleSize,
        t.recommendedEmphasis,
        t.topMisconceptions.map((m) => `${m.text} (${m.count}x)`).join(" | "),
      ]
        .map(escapeCsvCell)
        .join(",")
    );

    const csvContent = "\uFEFF" + [header, ...rows].join("\n");
    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="mapa-lacunas-${classId.slice(0, 8)}.csv"`,
      },
    });
  }

  return NextResponse.json({ mastery: workspace.mastery });
}
