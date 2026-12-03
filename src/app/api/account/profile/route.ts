import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireTeacherApi } from "@/lib/api/http";
import { sanitizePlainText } from "@/lib/security/sanitize";
import { isMissingColumnError, omitKeys } from "@/lib/supabase/schema-compat";

const UpdateProfileSchema = z.object({
  fullName: z.string().max(120).nullable().optional(),
  institution: z.string().max(160).nullable().optional(),
  defaultEducationLevel: z.string().max(120).nullable().optional(),
  docxHeaderNote: z.string().max(300).nullable().optional(),
});

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase
    .from("profiles")
    .select("*")
    .eq("id", auth.user.id)
    .maybeSingle();

  if (error) {
    return jsonError("Não foi possível carregar o perfil.", 500);
  }

  return NextResponse.json({ profile: data });
}

export async function PATCH(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Dados de perfil inválidos.", 400);
    }

    const patch: Record<string, unknown> = { id: auth.user.id };
    if (parsed.data.fullName !== undefined) {
      patch.full_name = parsed.data.fullName
        ? sanitizePlainText(parsed.data.fullName, 120) || null
        : null;
    }
    if (parsed.data.institution !== undefined) {
      patch.institution = parsed.data.institution
        ? sanitizePlainText(parsed.data.institution, 160) || null
        : null;
    }
    if (parsed.data.defaultEducationLevel !== undefined) {
      patch.default_education_level = parsed.data.defaultEducationLevel
        ? sanitizePlainText(parsed.data.defaultEducationLevel, 120) || null
        : null;
    }
    if (parsed.data.docxHeaderNote !== undefined) {
      patch.docx_header_note = parsed.data.docxHeaderNote
        ? sanitizePlainText(parsed.data.docxHeaderNote, 300) || null
        : null;
    }

    let { data, error } = await auth.supabase
      .from("profiles")
      .upsert(patch, { onConflict: "id" })
      .select("*")
      .single();

    if (error && isMissingColumnError(error)) {
      const compatPatch = omitKeys(patch, ["docx_header_note"]);
      const retry = await auth.supabase
        .from("profiles")
        .upsert(compatPatch, { onConflict: "id" })
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return jsonError("Não foi possível salvar o cabeçalho escolar.", 500);
    }

    return NextResponse.json({ profile: data });
  } catch {
    return jsonError("Erro ao atualizar perfil.", 500);
  }
}
