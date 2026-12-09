import mammoth from "mammoth";
import type { ParsedFile } from "./index";

export async function parse(buffer: Buffer): Promise<ParsedFile> {
  const res = await mammoth.extractRawText({ buffer });
  const text = res.value.trim();
  if (!text) throw new Error("DOCX не содержит текста.");
  return { text, meta: {} };
}
