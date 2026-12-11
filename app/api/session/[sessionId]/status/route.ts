import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

/** Переключение статуса теста (open/closed). Авторизация — только секретность session ID. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const body = await req.json().catch(() => null);
  const status = body?.status;
  if (status !== "open" && status !== "closed") {
    return NextResponse.json({ error: "Некорректный статус." }, { status: 400 });
  }
  const session = await db.session.findUnique({ where: { id: sessionId }, select: { id: true } });
  if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });
  await db.session.update({ where: { id: sessionId }, data: { status } });
  return NextResponse.json({ ok: true });
}
