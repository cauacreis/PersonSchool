import { NextResponse } from "next/server";
import { z } from "zod";
import { extractCurriculumTopicsAI } from "@/lib/ai/generators";
import { aiRouteErrorResponse, jsonError, requireTeacherApi } from "@/lib/api/http";
import { CREDIT_COSTS_TENTHS } from "@/lib/credits/costs";
import { withCreditReservation } from "@/lib/credits/service";
import { extractSyllabusFromBuffer } from "@/lib/files/extract-syllabus";
import { sanitizePlainText } from "@/lib/security/sanitize";

export const maxDuration = 60;

const ExtractTopicsJsonSchema = z.object({
  mode: z.enum(["extract_text", "extract_topics"]).default("extract_topics"),
  subject: z.string().trim().min(2).max(120),
  educationLevel: z.string().trim().max(120).optional().nullable(),
  bnccEnabled: z.boolean().default(false),
  totalLessons: z.number().int().min(1).max(120).default(16),
  syllabusText: z.string().trim().min(10).max(60000),
});

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  try {
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const mode = String(formData.get("mode") || "extract_topics");
      const subject = String(formData.get("subject") || "").trim();
      const educationLevel = String(formData.get("educationLevel") || "").trim() || null;
      const bnccEnabled = String(formData.get("bnccEnabled") || "false") === "true";
      const totalLessonsRaw = Number(formData.get("totalLessons") || 16);
      const totalLessons = Number.isFinite(totalLessonsRaw)
        ? Math.max(1, Math.min(120, Math.round(totalLessonsRaw)))
        : 16;
      const extraText = sanitizePlainText(
        String(formData.get("syllabusText") || ""),
        60000
      );

      let extractedText = extraText;
      let filename: string | null = null;

      if (file instanceof File && file.size > 0) {
        const buffer = await file.arrayBuffer();
        const fileRes = await extractSyllabusFromBuffer(file.name, buffer);
        filename = fileRes.filename;
        extractedText = extraText
          ? `${fileRes.text}\n\nNotas adicionais do professor:\n${extraText}`
          : fileRes.text;
      }

      if (extractedText.length < 10) {
        return jsonError(
          "Informe um texto ou envie um arquivo com pelo menos 10 caracteres de conteúdo.",
          400
        );
      }

      if (mode === "extract_text") {
        return NextResponse.json({
          extractedText,
          filename,
        });
      }

      if (subject.length < 2) {
        return jsonError("Informe o nome da disciplina.", 400);
      }

      const aiResult = await withCreditReservation({
        teacherId: auth.user.id,
        emailConfirmed: Boolean(auth.user.email_confirmed_at),
        actionType: "extract_topics",
        costTenths: CREDIT_COSTS_TENTHS.extract_topics,
        run: () =>
          extractCurriculumTopicsAI({
            subject,
            educationLevel,
            bnccEnabled,
            totalLessons,
            syllabusText: extractedText,
            teacherId: auth.user.id,
          }),
      });

      return NextResponse.json({
        extractedText,
        filename,
        suggestedTitle: aiResult.suggestedTitle,
        topics: aiResult.topics,
      });
    }

    const body = await request.json();
    const parsed = ExtractTopicsJsonSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        "Dados inválidos para extração de ementa. Verifique disciplina e conteúdo.",
        400
      );
    }

    const cleanText = sanitizePlainText(parsed.data.syllabusText, 60000);
    if (parsed.data.mode === "extract_text") {
      return NextResponse.json({ extractedText: cleanText, filename: null });
    }

    const aiResult = await withCreditReservation({
      teacherId: auth.user.id,
      emailConfirmed: Boolean(auth.user.email_confirmed_at),
      actionType: "extract_topics",
      costTenths: CREDIT_COSTS_TENTHS.extract_topics,
      run: () =>
        extractCurriculumTopicsAI({
          subject: parsed.data.subject,
          educationLevel: parsed.data.educationLevel,
          bnccEnabled: parsed.data.bnccEnabled,
          totalLessons: parsed.data.totalLessons,
          syllabusText: cleanText,
          teacherId: auth.user.id,
        }),
    });

    return NextResponse.json({
      extractedText: cleanText,
      filename: null,
      suggestedTitle: aiResult.suggestedTitle,
      topics: aiResult.topics,
    });
  } catch (error) {
    return aiRouteErrorResponse(error, "Não foi possível processar a ementa.");
  }
}
