import { NextResponse } from "next/server";
import { z } from "zod";
import { loadClassWorkspaceData } from "@/lib/analytics/load-class-data";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import {
  buildRoadmapDocxBuffer,
  sanitizeDownloadFilename,
} from "@/lib/export/docx-generator";
import { loadTeacherInstitutionalHeader } from "@/lib/supabase/profile-header";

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

  const [workspace, institutionalHeader] = await Promise.all([
    loadClassWorkspaceData(auth.supabase, classId),
    loadTeacherInstitutionalHeader(auth.supabase, auth.user.id),
  ]);
  if (!workspace) {
    return jsonError("Turma não encontrada.", 404);
  }

  const buffer = await buildRoadmapDocxBuffer({
    classRecord: workspace.classRecord,
    units: workspace.units,
    lessons: workspace.lessons,
    mastery: workspace.mastery,
    institutionalHeader,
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
