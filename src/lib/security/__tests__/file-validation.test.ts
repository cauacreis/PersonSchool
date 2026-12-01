import { describe, expect, it } from "vitest";
import {
  MAX_SYLLABUS_FILE_BYTES,
  validateSyllabusUpload,
} from "@/lib/security/file-validation";

describe("file upload magic-byte validation", () => {
  it("accepts a valid PDF header", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj");
    expect(validateSyllabusUpload("ementa.pdf", bytes)).toEqual({
      valid: true,
      extension: "pdf",
    });
  });

  it("rejects an executable disguised as PDF", () => {
    const bytes = new TextEncoder().encode("MZ\x90\x00not a pdf");
    const result = validateSyllabusUpload("fake.pdf", bytes);
    expect(result.valid).toBe(false);
  });

  it("accepts a valid DOCX ZIP signature", () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(validateSyllabusUpload("plano.DOCX", bytes)).toEqual({
      valid: true,
      extension: "docx",
    });
  });

  it("rejects text files containing null bytes", () => {
    const bytes = new Uint8Array([0x41, 0x42, 0x00, 0x43]);
    expect(validateSyllabusUpload("notas.txt", bytes).valid).toBe(false);
  });

  it("accepts valid UTF-8 markdown", () => {
    const bytes = new TextEncoder().encode("# Ementa\n- Funções");
    expect(validateSyllabusUpload("ementa.md", bytes)).toEqual({
      valid: true,
      extension: "md",
    });
  });

  it("rejects empty and oversized files", () => {
    expect(validateSyllabusUpload("vazio.txt", new Uint8Array(0)).valid).toBe(
      false
    );
    const oversized = new Uint8Array(MAX_SYLLABUS_FILE_BYTES + 1);
    oversized.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(validateSyllabusUpload("grande.pdf", oversized).valid).toBe(false);
  });
});
