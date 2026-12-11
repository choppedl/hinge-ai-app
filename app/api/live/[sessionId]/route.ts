import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

interface LiveOption {
  label: string;
  text: string;
}

interface LiveQuestion {
  id: string;
  text: string;
  options: LiveOption[];
}

/** Мини-тест для голосующих: список вопросов и голоса конкретного ученика. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { createdAt: "asc" } } },
  });
  if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });

  if (session.status !== "open") {
    return NextResponse.json({ status: session.status, questions: null, votes: null });
  }

  const voterId = new URL(req.url).searchParams.get("voterId") ?? "";
  const votes = await db.vote.findMany({
    where: { sessionId, voterId },
    select: { questionId: true, option: true },
  });

  const questions: LiveQuestion[] = session.questions.map((q) => ({
    id: q.id,
    text: q.text,
    options: (q.options as { label: string; text: string }[]).map((o) => ({
      label: o.label,
      text: o.text,
    })), // misconception не отдаём — ученик не должен видеть метки ошибок
  }));

  return NextResponse.json({
    status: "open",
    questions,
    votes: Object.fromEntries(votes.map((v) => [v.questionId, v.option])),
  });
}
