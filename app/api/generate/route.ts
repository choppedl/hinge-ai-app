import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { parseFile } from "@/lib/parse";
import { generateHingeQuestion } from "@/lib/llm";
import { checkQuota, clientIdFrom, consumeQuota } from "@/lib/quota";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const clientId = clientIdFrom(req);
    const quota = await checkQuota(clientId);
    if (!quota.ok) {
      return NextResponse.json(
        {
          error: `Достигнут суточный лимит генераций (${quota.left} осталось). Попробуйте завтра.`,
        },
        { status: 429 },
      );
    }

    const form = await req.formData();
    const subject = String(form.get("subject") ?? "").trim();
    const grade = String(form.get("grade") ?? "").trim();
    const topic = String(form.get("topic") ?? "").trim();
    const concept = String(form.get("concept") ?? "").trim();
    const pastedText = String(form.get("material") ?? "").trim();

    if (!subject || !grade || !topic || !concept) {
      return NextResponse.json(
        { error: "Заполните предмет, класс, тему и понятие." },
        { status: 400 },
      );
    }

    let material = pastedText;
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > 10 * 1024 * 1024)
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

    const generated = await generateHingeQuestion({
      subject,
      grade,
      topic,
      concept,
      material,
    });

    // Лимит списываем только после успешной генерации
    await consumeQuota(clientId);

    const session = await db.session.create({
      data: {
        subject,
        grade,
        topic,
        concept,
        materialText: material,
        questions: {
          create: {
            text: generated.question,
            options: generated.options,
            correct: generated.correct,
            rationale: generated.rationale,
            difficulty: generated.difficulty,
          },
        },
      },
      include: { questions: true },
    });

    return NextResponse.json({
      sessionId: session.id,
      questionId: session.questions[0].id,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Неизвестная ошибка";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
