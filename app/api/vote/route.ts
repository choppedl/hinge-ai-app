import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { sessionId, questionId, option, voterId } = (await req.json()) as {
      sessionId?: string;
      questionId?: string;
      option?: string;
      voterId?: string;
    };
    if (!sessionId || !questionId || !voterId || !["A", "B", "C", "D"].includes(option ?? "")) {
      return NextResponse.json({ error: "Некорректный голос." }, { status: 400 });
    }
    const session = await db.session.findUnique({ where: { id: sessionId } });
    if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });
    if (session.status !== "open") {
      return NextResponse.json({ error: "Тест закрыт" }, { status: 403 });
    }

    await db.vote.upsert({
      where: {
        sessionId_questionId_voterId: { sessionId, questionId, voterId },
      },
      create: { sessionId, questionId, voterId, option: option! },
      update: { option: option! }, // переголосование разрешено, пока тест открыт
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Ошибка записи голоса." }, { status: 500 });
  }
}
