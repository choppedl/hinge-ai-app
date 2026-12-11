import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

type Option = { label: string; text: string; misconception: string | null };

/** Агрегация голосов по всем вопросам + сводная рекомендация «что делать дальше». */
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

  let totalVotes = 0;
  const questions = [];
  const perQuestion = [];

  for (const q of session.questions) {
    const options = q.options as Option[];
    const qVotes = votes.filter((v) => v.questionId === q.id);
    const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
    for (const v of qVotes) counts[v.option] = (counts[v.option] ?? 0) + 1;
    totalVotes += qVotes.length;

    const total = qVotes.length;
    const correctCount = counts[q.correct] ?? 0;
    const correctPct = total ? Math.round((correctCount / total) * 100) : 0;

    // по каждой ошибке — доля выбравших её вариант
    const byMisconception = options
      .filter((o) => o.label !== q.correct && o.misconception && counts[o.label] > 0)
      .map((o) => ({
        option: o.label,
        misconception: o.misconception!,
        count: counts[o.label],
        pct: Math.round((counts[o.label] / total) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    questions.push({
      id: q.id,
      text: q.text,
      correct: q.correct,
      options: options.map((o) => ({
        label: o.label,
        text: o.text,
        misconception: o.misconception,
        count: counts[o.label] ?? 0,
      })),
    });
    perQuestion.push({ id: q.id, correctPct, byMisconception });
  }

  // сводная рекомендация: средний correctPct по вопросам, те же пороги
  const answered = perQuestion.filter((p) => {
    const q = session.questions.find((x) => x.id === p.id)!;
    return votes.some((v) => v.questionId === q.id);
  });
  const correctPct = answered.length
    ? Math.round(answered.reduce((s, p) => s + p.correctPct, 0) / answered.length)
    : 0;

  // самая частая ошибка по всем вопросам
  const topError = answered
    .flatMap((p) => p.byMisconception)
    .sort((a, b) => b.count - a.count)[0];

  let recommendation: { kind: "go" | "reteach" | "groups"; title: string; detail: string };
  if (totalVotes === 0) {
    recommendation = { kind: "go", title: "Нет голосов", detail: "Дождитесь ответов класса." };
  } else if (correctPct >= 80) {
    recommendation = { kind: "go", title: "Идти дальше", detail: `${correctPct}% ответов верны — понимание сформировано.` };
  } else if (topError && topError.pct >= (100 - correctPct) * 0.6) {
    recommendation = {
      kind: "reteach",
      title: "Объяснить заново",
      detail: `Основная ошибка класса — «${topError.misconception}» (${topError.pct}% выбрали ${topError.option}). Разберите именно её.`,
    };
  } else {
    recommendation = {
      kind: "groups",
      title: "Разделить на группы",
      detail: "Ошибки размазаны по разным вариантам — классу нужны разные виды поддержки. Сгруппируйте учеников по выбранному варианту.",
    };
  }

  return NextResponse.json({
    status: session.status,
    subject: session.subject,
    topic: session.topic,
    questionCount: session.questionCount,
    voters,
    questions,
    perQuestion,
    correctPct,
    recommendation,
  });
}
