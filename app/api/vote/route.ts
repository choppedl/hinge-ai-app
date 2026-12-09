import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { sessionId, option, voterId } = (await req.json()) as {
      sessionId?: string;
      option?: string;
      voterId?: string;
    };
    if (!sessionId || !voterId || !["A", "B", "C", "D"].includes(option ?? "")) {
      return NextResponse.json({ error: "Некорректный голос." }, { status: 400 });
    }
    const session = await db.session.findUnique({ where: { id: sessionId } });
    if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });

    await db.vote.upsert({
      where: { sessionId_voterId: { sessionId, voterId } },
      create: { sessionId, voterId, option: option! },
      update: { option: option! }, // переголосование разрешено до конца сессии
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Ошибка записи голоса." }, { status: 500 });
  }
}
