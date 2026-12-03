import { NextResponse } from "next/server";
import { z } from "zod";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import {
  buildRoadmapDocxBuffer,
  sanitizeDownloadFilename,
} from "@/lib/export/docx-generator";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function GET(
  _request: Request,
  context: { params: Promise<{ classId: string }> }
) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { classId } = await context.params;
  if (!z.string().uuid().safeParse(classId).success) {
    return jsonError("Identificador de turma inválido.", 400);
  }

  const workspace = await loadClassWorkspaceData(auth.supabase, classId);
  if (!workspace) {
    return jsonError("Turma não encontrada.", 404);
  }

  const buffer = await buildRoadmapDocxBuffer({
    classRecord: workspace.classRecord,
    units: workspace.units,
    lessons: workspace.lessons,
    mastery: workspace.mastery,
  });

  const slug = sanitizeDownloadFilename(
    `plano-de-aulas-${workspace.classRecord.title}`,
    "plano-de-aulas"
  );

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": DOCX_MIME,
      "Content-Disposition": `attachment; filename="${slug}.docx"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
