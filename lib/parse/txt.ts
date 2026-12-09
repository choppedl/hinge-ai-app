import type { ParsedFile } from "./index";

export async function parse(buffer: Buffer): Promise<ParsedFile> {
  const text = buffer.toString("utf8").trim();
  if (!text) throw new Error("Файл TXT пуст.");
  return { text, meta: {} };
}
