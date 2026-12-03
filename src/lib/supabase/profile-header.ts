import type { SupabaseClient } from "@supabase/supabase-js";

export interface InstitutionalHeaderData {
  institution: string | null;
  teacherName: string | null;
  headerNote: string | null;
}

export async function loadTeacherInstitutionalHeader(
  supabase: SupabaseClient,
  userId: string
): Promise<InstitutionalHeaderData> {
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  const profile = data as {
    full_name?: string | null;
    institution?: string | null;
    docx_header_note?: string | null;
  } | null;

  return {
    institution: profile?.institution?.trim() || null,
    teacherName: profile?.full_name?.trim() || null,
    headerNote: profile?.docx_header_note?.trim() || null,
  };
}
