import type { ParsedFile } from "./index";

// pdf-parse ломается при прямом require в бандлере — берём внутренний модуль
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
  buf: Buffer,
) => Promise<{ text: string; numpages: number }>;

export async function parse(buffer: Buffer): Promise<ParsedFile> {
  const res = await pdfParse(buffer);
  const text = res.text.trim();
  if (!text) throw new Error("PDF не содержит извлекаемого текста (скан без слоя OCR).");
  return { text, meta: { pages: res.numpages } };
}
