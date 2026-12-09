import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

// [key: string] — чтобы тип проходил по Prisma.InputJsonObject (индексная сигнатура)
interface OptionInput {
  label: string;
  text: string;
  misconception: string | null;
  [key: string]: string | null;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = (await req.json()) as {
      text: string;
      options: OptionInput[];
      difficulty: string;
    };

    if (!body.text?.trim()) return NextResponse.json({ error: "Пустой вопрос." }, { status: 400 });
    if (!Array.isArray(body.options) || body.options.length !== 4)
      return NextResponse.json({ error: "Должно быть 4 варианта." }, { status: 400 });

    // Prisma Json требует индексную сигнатуру — нормализуем через сериализацию
    const snapshotJson = JSON.parse(
      JSON.stringify({
        text: body.text.trim(),
        options: body.options,
        difficulty: body.difficulty,
      }),
    ) as { text: string; options: OptionInput[]; difficulty: string };

    const [question] = await db.$transaction([
      db.question.update({
        where: { id },
        data: snapshotJson,
      }),
      db.questionVersion.create({
        data: { questionId: id, data: snapshotJson },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      versions: await db.questionVersion.count({ where: { questionId: id } }),
      questionId: question.id,
    });
  } catch {
    return NextResponse.json({ error: "Вопрос не найден." }, { status: 404 });
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const versions = await db.questionVersion.findMany({
    where: { questionId: id },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ versions });
}
