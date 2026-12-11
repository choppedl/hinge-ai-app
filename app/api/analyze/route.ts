import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseFile } from "@/lib/parse";
import { analyzeMaterial } from "@/lib/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_SIZE = 10 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const form = await req.formData();

    let material = String(form.get("material") ?? "").trim();
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_SIZE)
        return NextResponse.json({ error: "Файл больше 10 МБ." }, { status: 400 });
      const parsed = await parseFile(file);
      material = parsed.text;
    }
    if (!material) {
      return NextResponse.json(
        { error: "Загрузите файл с материалом урока (TXT/PDF/PPTX/DOCX) или вставьте текст." },
        { status: 400 },
      );
    }

    const materialForLlm = material.slice(0, 8000);
    const analysis = await analyzeMaterial(materialForLlm);

    const session = await db.session.create({
      data: {
        subject: analysis.subject,
        topic: analysis.topic,
        concepts: analysis.concepts,
        materialText: material,
        status: "draft",
      },
    });

    return NextResponse.json({
      sessionId: session.id,
      subject: session.subject,
      topic: session.topic,
      concepts: analysis.concepts,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Неизвестная ошибка";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
