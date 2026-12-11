import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

const LABELS = ["A", "B", "C", "D"];

/** Лёгкий редактор: правим только текст вопроса и тексты вариантов; misconception и correct остаются из БД. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const question = await db.question.findUnique({ where: { id } });
    if (!question) return NextResponse.json({ error: "Вопрос не найден." }, { status: 404 });

    const body = (await req.json()) as {
      text?: unknown;
      options?: unknown;
    };
    const text = String(body.text ?? "").trim();
    if (!text)
      return NextResponse.json({ error: "Текст вопроса не может быть пустым." }, { status: 400 });

    const options = body.options;
    const valid =
      Array.isArray(options) &&
      options.length === 4 &&
      options.every((o, i) => {
        if (o === null || typeof o !== "object") return false;
        const rec = o as Record<string, unknown>; // форма проверена выше, читаем поля варианта
        return rec.label === LABELS[i] && typeof rec.text === "string" && rec.text.trim();
      });
    if (!valid) {
      return NextResponse.json(
        { error: "Нужно ровно 4 варианта с метками A–D и непустыми текстами." },
        { status: 400 },
      );
    }

    // misconception и correct сохраняются прежними из БД
    const prev = question.options as { label: string; text: string; misconception: string | null }[];
    const merged = LABELS.map((label, i) => ({
      label,
      text: (options[i] as { text: string }).text.trim(),
      misconception: prev[i]?.misconception ?? null,
    }));

    await db.question.update({ where: { id }, data: { text, options: merged } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Неизвестная ошибка";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
