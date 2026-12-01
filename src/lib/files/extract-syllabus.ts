import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";
import { validateSyllabusUpload } from "@/lib/security/file-validation";
import { sanitizePlainText } from "@/lib/security/sanitize";

export interface ExtractedSyllabusResult {
  text: string;
  filename: string;
  charCount: number;
}

export async function extractSyllabusFromBuffer(
  filename: string,
  arrayBuffer: ArrayBuffer
): Promise<ExtractedSyllabusResult> {
  const uint8 = new Uint8Array(arrayBuffer);
  const validation = validateSyllabusUpload(filename, uint8);

  if (!validation.valid || !validation.extension) {
    throw new Error(validation.error || "Arquivo de ementa inválido.");
  }

  let rawText = "";

  if (validation.extension === "pdf") {
    const pdf = await getDocumentProxy(uint8);
    const extracted = await extractText(pdf, { mergePages: true });
    rawText = extracted.text || "";
  } else if (validation.extension === "docx") {
    const buffer = Buffer.from(arrayBuffer);
    const result = await mammoth.extractRawText({ buffer });
    rawText = result.value || "";
  } else {
    rawText = new TextDecoder("utf-8", { fatal: false }).decode(uint8);
  }

  const cleaned = sanitizePlainText(rawText, 60000).replace(
    /[ \t]+\n/g,
    "\n"
  );

  if (cleaned.length < 20) {
    throw new Error(
      "Não foi possível extrair texto suficiente do arquivo. Se for um PDF escaneado como imagem, cole o conteúdo no campo de texto."
    );
  }

  return {
    text: cleaned,
    filename,
    charCount: cleaned.length,
  };
}
