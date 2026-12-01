import { StudentAssessmentRunner } from "@/components/student/student-assessment-runner";

export const dynamic = "force-dynamic";

export default async function PublicAssessmentPage({
  params,
}: {
  params: Promise<{ shareCode: string }>;
}) {
  const { shareCode } = await params;
  return <StudentAssessmentRunner shareCode={shareCode} />;
}
