import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

type Option = { label: string; text: string; misconception: string | null };

/** Агрегация голосов по всем вопросам: только количественные данные. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { createdAt: "asc" } } },
  });
  if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });

  const votes = await db.vote.findMany({ where: { sessionId } });

  // уникальные ученики сессии
  const voters = new Set(votes.map((v) => v.voterId)).size;

  const questions = [];
  const perQuestion = [];

  for (const q of session.questions) {
    const options = q.options as Option[];
    const qVotes = votes.filter((v) => v.questionId === q.id);
    const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (const v of qVotes) counts[v.option] = (counts[v.option] ?? 0) + 1;

    const total = qVotes.length;
    const correctCount = counts[q.correct] ?? 0;
    const correctPct = total ? Math.round((correctCount / total) * 100) : 0;

    questions.push({
      id: q.id,
      text: q.text,
      correct: q.correct,
      options: options.map((o) => ({
        label: o.label,
        text: o.text,
        count: counts[o.label] ?? 0,
      })),
    });
    perQuestion.push({ id: q.id, correctPct });
  }

  // средний correctPct по вопросам, на которые хоть кто-то ответил
  const answered = perQuestion.filter((p) =>
    votes.some((v) => v.questionId === p.id),
  );
  const correctPct = answered.length
    ? Math.round(answered.reduce((s, p) => s + p.correctPct, 0) / answered.length)
    : 0;

  return NextResponse.json({
    status: session.status,
    subject: session.subject,
    topic: session.topic,
    questionCount: session.questionCount,
    voters,
    questions,
    perQuestion,
    correctPct,
  });
}
