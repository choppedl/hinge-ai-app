import { parse as parseTxt } from "./txt";
import { parse as parsePdf } from "./pdf";
import { parse as parsePptx } from "./pptx";
import { parse as parseDocx } from "./docx";

export interface ParsedFile {
  text: string;
  meta: { pages?: number };
}

export type ParseFn = (buffer: Buffer) => Promise<ParsedFile>;

export const parsers: Record<string, ParseFn> = {
  "text/plain": parseTxt,
  "application/pdf": parsePdf,
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    parsePptx,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    parseDocx,
};

const EXT_MAP: Record<string, string> = {
  txt: "text/plain",
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const MIME_ALIAS: Record<string, string> = {
  // некоторые клиенты/ОС отдают неточные mime
  "application/octet-stream": "", // решаем по расширению
};

export async function parseFile(file: File): Promise<ParsedFile> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = MIME_ALIAS[file.type] || file.type || "";
  const key = parsers[mime] ? mime : EXT_MAP[ext];
  const parser = key ? parsers[key] : undefined;
  if (!parser) {
    throw new Error(
      `Неподдерживаемый формат файла: "${file.name}". Поддерживаются: TXT, PDF, PPTX, DOCX.`,
    );
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  return parser(buffer);
}
