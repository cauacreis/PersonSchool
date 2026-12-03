import { NextResponse } from "next/server";
import { requireTeacherApi } from "@/lib/api/http";

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const { data: profile } = await auth.supabase
    .from("profiles")
    .select("*")
    .eq("id", auth.user.id)
    .maybeSingle();

  const { data: classes } = await auth.supabase
    .from("classes")
    .select("*")
    .order("created_at", { ascending: true });

  const classIds = (classes || []).map((c) => c.id);

  let topics: unknown[] = [];
  let units: unknown[] = [];
  let lessons: unknown[] = [];
  let assessments: unknown[] = [];
  let students: unknown[] = [];

  if (classIds.length > 0) {
    const [tRes, uRes, lRes, aRes, sRes] = await Promise.all([
      auth.supabase.from("topics").select("*").in("class_id", classIds),
      auth.supabase.from("roadmap_units").select("*").in("class_id", classIds),
      auth.supabase.from("lessons").select("*").in("class_id", classIds),
      auth.supabase.from("assessments").select("*").in("class_id", classIds),
      auth.supabase.from("students").select("*").in("class_id", classIds),
    ]);
    topics = tRes.data || [];
    units = uRes.data || [];
    lessons = lRes.data || [];
    assessments = aRes.data || [];
    students = sRes.data || [];
  }

  const { data: quickLessons } = await auth.supabase
    .from("quick_lessons")
    .select("*")
    .order("created_at", { ascending: false });

  const payload = {
    exportedAt: new Date().toISOString(),
    user: { id: auth.user.id, email: auth.user.email },
    profile,
    classes: classes || [],
    topics,
    roadmapUnits: units,
    lessons,
    assessments,
    students,
    quickLessons: quickLessons || [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="personschool-export.json"',
    },
  });
}
