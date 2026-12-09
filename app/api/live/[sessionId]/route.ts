import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

/** Текущий вопрос live-сессии для голосующих (без меток ошибок!). */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });
  const q = session.questions[0];
  if (!q) return NextResponse.json({ error: "В сессии нет вопроса." }, { status: 404 });

  const options = (q.options as { label: string; text: string }[]).map((o) => ({
    label: o.label,
    text: o.text,
  }));
  return NextResponse.json({
    question: q.text,
    options,
    subject: session.subject,
    topic: session.topic,
  });
}
