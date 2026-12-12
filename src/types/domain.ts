export type TopicCategory = "prerequisite" | "core" | "complementary";
export type BloomLevel =
  | "remember"
  | "understand"
  | "apply"
  | "analyze"
  | "evaluate"
  | "create";
export type ClassStatus =
  | "draft"
  | "diagnostic_open"
  | "roadmap_ready"
  | "active"
  | "archived";
export type LessonType = "leveling" | "core" | "review" | "assessment";
export type LessonEmphasis = "high" | "normal" | "condensed";
export type LessonStatus = "planned" | "detailed" | "taught";
export type AssessmentType = "diagnostic" | "homework" | "exam" | "review";
export type AssessmentStatus = "draft" | "open" | "closed";
export type QuestionType = "multiple_choice" | "open_ended";
export type MasteryBand = "critical" | "developing" | "proficient";
export type SubmissionStatus = "in_progress" | "submitted" | "graded";
export type RefinementTargetType =
  | "diagnostic"
  | "roadmap"
  | "lesson"
  | "assessment";

export interface TimeBaseline {
  lessonMin: number;
  assessmentMin: number;
  openEndedPer10Min: number;
}

export interface ProfileRecord {
  id: string;
  full_name: string | null;
  institution: string | null;
  default_education_level: string | null;
  docx_header_note?: string | null;
  time_baseline?: TimeBaseline | null;
  accepted_terms_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuickLessonRecord {
  id: string;
  teacher_id: string;
  subject: string;
  education_level: string | null;
  topic: string;
  duration_min: number;
  common_mistakes: string | null;
  plan_content: LessonPlanContent;
  exercises: {
    title: string;
    instructions: string;
    questions: {
      topicIndex: number;
      questionType: QuestionType;
      bloomLevel: BloomLevel;
      prompt: string;
      options: MultipleChoiceOption[] | null;
      correctOptionIndex: number | null;
      expectedAnswer: string | null;
      rubric: QuestionRubric | null;
      suggestedImageQuery: string | null;
      points: number;
    }[];
  } | null;
  created_at: string;
}

export interface ClassRecord {
  id: string;
  teacher_id: string;
  title: string;
  subject: string;
  education_level: string | null;
  bncc_enabled: boolean;
  syllabus_raw: string;
  source_filename: string | null;
  total_lessons: number;
  lesson_duration_min: number;
  lessons_per_week?: number;
  consecutive_lessons?: number;
  status: ClassStatus;
  created_at: string;
  updated_at: string;
}

export interface TopicRecord {
  id: string;
  class_id: string;
  title: string;
  description: string;
  category: TopicCategory;
  bncc_code: string | null;
  target_bloom: BloomLevel;
  order_index: number;
  created_at: string;
}

export interface RoadmapUnitRecord {
  id: string;
  class_id: string;
  title: string;
  essential_question: string;
  enduring_understanding: string;
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface GuidedChunk {
  title: string;
  explanation: string;
  misconceptionAddressed: string;
  workedExample: string;
  boardNotes: string;
}

export interface PracticeActivity {
  prompt: string;
  expectedSolution: string;
  difficulty: "base" | "intermediario" | "desafio";
}

export interface SlideOutlineItem {
  slideNumber: number;
  title: string;
  bulletPoints: string[];
  visualSuggestion: string;
}

export interface LessonPlanContent {
  objectives: string[];
  practicalFocus?: string;
  boardSummary?: string;
  slideDeck?: {
    slideGenerationPrompt: string;
    slides: SlideOutlineItem[];
  };
  siapSummary?: string;
  warmupRetrieval: {
    durationMin: number;
    activity: string;
    priorTopicConnection: string;
    questions: string[];
  };
  guidedInstruction: {
    durationMin: number;
    chunks: GuidedChunk[];
  };
  activePractice: {
    durationMin: number;
    activities: PracticeActivity[];
    exitTicket: {
      question: string;
      masteryCriteria: string;
    };
  };
  homeworkAndSpacing: {
    homeworkSummary: string;
    differentiationSupport: string;
    differentiationChallenge: string;
    spacedReviewHook: string;
  };
}

export interface LessonRecord {
  id: string;
  class_id: string;
  unit_id: string;
  lesson_number: number;
  title: string;
  lesson_type: LessonType;
  emphasis: LessonEmphasis;
  duration_min: number;
  diagnostic_rationale: string;
  topic_ids: string[];
  status: LessonStatus;
  plan_content: LessonPlanContent | null;
  teacher_notes: string;
  created_at: string;
  updated_at: string;
}

export interface AssessmentRecord {
  id: string;
  class_id: string;
  unit_id: string | null;
  lesson_id: string | null;
  title: string;
  instructions: string;
  assessment_type: AssessmentType;
  share_code: string;
  is_published: boolean;
  allow_student_feedback: boolean;
  allow_retakes?: boolean;
  max_attempts?: number;
  two_stage_diagnostic?: boolean;
  anti_cheat_enabled?: boolean;
  status: AssessmentStatus;
  created_at: string;
  updated_at: string;
}

export interface MultipleChoiceOption {
  label: string;
  distractorRationale?: string;
}

export interface QuestionRubric {
  excellent: string;
  partial: string;
  insufficient: string;
  commonMisconceptions: string[];
}

export interface AssessmentQuestionRecord {
  id: string;
  assessment_id: string;
  topic_id: string | null;
  order_index: number;
  question_type: QuestionType;
  bloom_level: BloomLevel;
  prompt: string;
  options: MultipleChoiceOption[] | null;
  correct_option_index: number | null;
  expected_answer: string | null;
  rubric: QuestionRubric | null;
  points: number;
  image_url?: string | null;
  image_caption?: string | null;
  manual_grading?: boolean;
  stage?: 1 | 2;
  target_submission_id?: string | null;
  created_at: string;
}

export interface StudentRecord {
  id: string;
  class_id: string;
  display_name: string;
  external_identifier: string | null;
  created_at: string;
}

export interface SubmissionRecord {
  id: string;
  assessment_id: string;
  student_id: string;
  session_token_hash: string;
  status: SubmissionStatus;
  total_score_pct: number | null;
  started_at: string;
  submitted_at: string | null;
  graded_at: string | null;
  client_ip_hash?: string | null;
  student_name_normalized?: string | null;
  attempt_number?: number;
  finalized_by_student?: boolean;
  current_stage?: 1 | 2;
  stage1_completed_at?: string | null;
  tab_switch_count?: number;
  paste_attempt_count?: number;
  improvement_summary?: string | null;
}

export interface SubmissionAnswerRecord {
  id: string;
  submission_id: string;
  question_id: string;
  selected_option_index: number | null;
  written_answer: string | null;
  score_pct: number | null;
  mastery_band: MasteryBand | null;
  ai_feedback: string | null;
  detected_misconceptions: string[];
  improvement_points?: string[];
  teacher_override_score: number | null;
  teacher_override_note: string | null;
  updated_at: string;
}

export interface RefinementRecord {
  id: string;
  class_id: string;
  target_type: RefinementTargetType;
  target_id: string | null;
  instruction: string;
  summary: string;
  created_at: string;
}

export interface TopicMasterySummary {
  topicId: string;
  title: string;
  category: TopicCategory;
  bnccCode: string | null;
  averagePct: number | null;
  band: MasteryBand | "unmeasured";
  criticalCount: number;
  developingCount: number;
  proficientCount: number;
  sampleSize: number;
  priorityScore: number;
  recommendedEmphasis: LessonEmphasis;
  topMisconceptions: { text: string; count: number }[];
}

export interface StudentMasteryProfile {
  studentId: string;
  displayName: string;
  externalIdentifier: string | null;
  overallPct: number | null;
  band: MasteryBand | "unmeasured";
  assessmentsCompleted: number;
  weakTopics: { topicId: string; title: string; avgPct: number }[];
  strongTopics: { topicId: string; title: string; avgPct: number }[];
  latestSubmissionId: string | null;
}

export interface MasteryReport {
  classAveragePct: number | null;
  totalStudents: number;
  submittedCount: number;
  gradedCount: number;
  topicMasteries: TopicMasterySummary[];
  studentProfiles: StudentMasteryProfile[];
}

export interface PublicQuestionPayload {
  id: string;
  orderIndex: number;
  questionType: QuestionType;
  prompt: string;
  options: { label: string }[] | null;
  points: number;
  topicTitle: string | null;
  imageUrl?: string | null;
  imageCaption?: string | null;
  stage?: 1 | 2;
}
