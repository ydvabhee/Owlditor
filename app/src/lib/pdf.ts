/**
 * B6 (D9) · Local PDF → text, no AI involved (owner: agent 001). Server-only.
 * Uses unpdf (MIT, pdf.js serverless build; runs in Node and Workers — https://github.com/unjs/unpdf).
 * Scanned PDFs have no text layer → we say so instead of guessing.
 */
import { extractText, getDocumentProxy } from "unpdf";

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB is plenty for an order form

export class PdfError extends Error {
  constructor(message: string, public fix?: string) {
    super(message);
  }
}

export async function pdfToText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  if (bytes.byteLength > MAX_PDF_BYTES) throw new PdfError("That PDF is larger than 10 MB.", "Upload the signed order form only.");
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
    throw new PdfError("That file isn't a PDF.", "Upload a .pdf file, or paste the contract text.");
  }
  let pdf;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch {
    throw new PdfError("Couldn't open that PDF. It may be encrypted or damaged.", "Export it again without a password, or paste the text.");
  }
  const { totalPages, text } = await extractText(pdf, { mergePages: true });
  const tidy = tidyPdfText(text);
  if (tidy.replace(/\s/g, "").length < 50) {
    throw new PdfError("This PDF has no readable text — it looks like a scan.", "Use a text PDF, paste the text, or set PDF_PARSER=ai with Anthropic to read scans.");
  }
  return { text: tidy, pages: totalPages };
}

/** Joins lines that pdf.js broke mid-sentence so clause quotes stay findable; keeps clause numbers on new lines. */
export function tidyPdfText(text: string): string {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .reduce<string[]>((out, line) => {
      const prev = out[out.length - 1];
      const startsBlock = /^(\d+(\.\d+)*\.?\s|[A-Z][A-Z ]{3,}|Signed|Order Form)/.test(line);
      if (prev !== undefined && !startsBlock && !/[.:;)]$/.test(prev)) out[out.length - 1] = `${prev} ${line}`;
      else out.push(line);
      return out;
    }, [])
    .join("\n");
}
