import type { SupabaseClient } from "@supabase/supabase-js";
import { computeMasteryReport } from "./mastery";
import type {
  AssessmentQuestionRecord,
  AssessmentRecord,
  ClassRecord,
  LessonRecord,
  MasteryReport,
  RefinementRecord,
  RoadmapUnitRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TopicRecord,
} from "@/types/domain";

export interface ClassWorkspaceData {
  classRecord: ClassRecord;
  topics: TopicRecord[];
  units: RoadmapUnitRecord[];
  lessons: LessonRecord[];
  assessments: AssessmentRecord[];
  questions: AssessmentQuestionRecord[];
  students: StudentRecord[];
  submissions: SubmissionRecord[];
  answers: SubmissionAnswerRecord[];
  refinements: RefinementRecord[];
  mastery: MasteryReport;
}

export async function loadClassWorkspaceData(
  supabase: SupabaseClient,
  classId: string
): Promise<ClassWorkspaceData | null> {
  const { data: classRecord, error: classError } = await supabase
    .from("classes")
    .select("*")
    .eq("id", classId)
    .single();

  if (classError || !classRecord) return null;

  const [
    topicsRes,
    unitsRes,
    lessonsRes,
    assessmentsRes,
    studentsRes,
    refinementsRes,
  ] = await Promise.all([
    supabase
      .from("topics")
      .select("*")
      .eq("class_id", classId)
      .order("order_index", { ascending: true }),
    supabase
      .from("roadmap_units")
      .select("*")
      .eq("class_id", classId)
      .order("order_index", { ascending: true }),
    supabase
      .from("lessons")
      .select("*")
      .eq("class_id", classId)
      .order("lesson_number", { ascending: true }),
    supabase
      .from("assessments")
      .select("*")
      .eq("class_id", classId)
      .order("created_at", { ascending: true }),
    supabase
      .from("students")
      .select("*")
      .eq("class_id", classId)
      .order("display_name", { ascending: true }),
    supabase
      .from("ai_refinements")
      .select("*")
      .eq("class_id", classId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const assessments = (assessmentsRes.data || []) as AssessmentRecord[];
  const assessmentIds = assessments.map((a) => a.id);

  let questions: AssessmentQuestionRecord[] = [];
  let submissions: SubmissionRecord[] = [];
  let answers: SubmissionAnswerRecord[] = [];

  if (assessmentIds.length > 0) {
    const [questionsRes, submissionsRes] = await Promise.all([
      supabase
        .from("assessment_questions")
        .select("*")
        .in("assessment_id", assessmentIds)
        .order("order_index", { ascending: true }),
      supabase
        .from("submissions")
        .select("*")
        .in("assessment_id", assessmentIds)
        .order("started_at", { ascending: false }),
    ]);

    questions = (questionsRes.data || []) as AssessmentQuestionRecord[];
    submissions = (submissionsRes.data || []) as SubmissionRecord[];

    const submissionIds = submissions.map((s) => s.id);
    if (submissionIds.length > 0) {
      const answersRes = await supabase
        .from("submission_answers")
        .select("*")
        .in("submission_id", submissionIds);
      answers = (answersRes.data || []) as SubmissionAnswerRecord[];
    }
  }

  const topics = (topicsRes.data || []) as TopicRecord[];
  const students = (studentsRes.data || []) as StudentRecord[];

  const mastery = computeMasteryReport({
    topics,
    questions,
    students,
    submissions,
    answers,
  });

  return {
    classRecord: classRecord as ClassRecord,
    topics,
    units: (unitsRes.data || []) as RoadmapUnitRecord[],
    lessons: (lessonsRes.data || []) as LessonRecord[],
    assessments,
    questions,
    students,
    submissions,
    answers,
    refinements: (refinementsRes.data || []) as RefinementRecord[],
    mastery,
  };
}
