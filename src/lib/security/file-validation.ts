export const MAX_SYLLABUS_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

export type SupportedSyllabusExtension = "pdf" | "docx" | "txt" | "md";

export interface FileValidationResult {
  valid: boolean;
  extension?: SupportedSyllabusExtension;
  error?: string;
}

function startsWithBytes(bytes: Uint8Array, prefix: number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

export function validateSyllabusUpload(
  filename: string,
  bytes: Uint8Array
): FileValidationResult {
  if (bytes.byteLength === 0) {
    return { valid: false, error: "O arquivo enviado está vazio." };
  }
  if (bytes.byteLength > MAX_SYLLABUS_FILE_BYTES) {
    return {
      valid: false,
      error: "O arquivo ultrapassa o limite máximo de 4 MB.",
    };
  }

  const lower = filename.trim().toLowerCase();
  const ext = lower.split(".").pop();

  if (ext === "pdf") {
    // %PDF-
    if (!startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      return {
        valid: false,
        error: "O arquivo selecionado não é um PDF válido.",
      };
    }
    return { valid: true, extension: "pdf" };
  }

  if (ext === "docx") {
    // ZIP/DOCX PK\x03\x04 signature
    if (!startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
      return {
        valid: false,
        error: "O arquivo selecionado não é um DOCX válido.",
      };
    }
    return { valid: true, extension: "docx" };
  }

  if (ext === "txt" || ext === "md") {
    // Reject binary files containing null bytes
    const sampleLength = Math.min(bytes.length, 4096);
    for (let i = 0; i < sampleLength; i++) {
      if (bytes[i] === 0x00) {
        return {
          valid: false,
          error: "O arquivo de texto contém conteúdo binário inválido.",
        };
      }
    }
    return { valid: true, extension: ext };
  }

  return {
    valid: false,
    error: "Formato não suportado. Envie um arquivo PDF, DOCX, TXT ou MD.",
  };
}
