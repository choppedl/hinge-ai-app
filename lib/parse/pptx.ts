import JSZip from "jszip";
import type { ParsedFile } from "./index";

export async function parse(buffer: Buffer): Promise<ParsedFile> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/\d+/)) - Number(b.match(/\d+/)));
  if (slideFiles.length === 0) throw new Error("В PPTX не найдено слайдов.");

  const pages: string[] = [];
  for (const name of slideFiles) {
    const xml = await zip.files[name].async("string");
    // текст лежит в <a:t>…</a:t>
    const runs = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) =>
      m[1]
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
    );
    const joined = runs.join("\n").trim();
    if (joined) pages.push(joined);
  }
  const text = pages.join("\n\n").trim();
  if (!text) throw new Error("PPTX не содержит текста на слайдах.");
  return { text, meta: { pages: pages.length } };
}
