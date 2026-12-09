import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

/** Агрегация голосов + рекомендация «что делать дальше». */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: {
      questions: { orderBy: { createdAt: "desc" }, take: 1 },
      votes: true,
    },
  });
  if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });
  const q = session.questions[0];
  if (!q) return NextResponse.json({ error: "В сессии нет вопроса." }, { status: 404 });

  const options = q.options as { label: string; text: string; misconception: string | null }[];
  const counts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const v of session.votes) counts[v.option] = (counts[v.option] ?? 0) + 1;

  const total = session.votes.length;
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

  const topError = byMisconception[0];
  let recommendation: { kind: "go" | "reteach" | "groups"; title: string; detail: string };
  if (total === 0) {
    recommendation = { kind: "go", title: "Нет голосов", detail: "Дождитесь ответов класса." };
  } else if (correctPct >= 80) {
    recommendation = { kind: "go", title: "Идти дальше", detail: `${correctPct}% класса ответили верно — понимание сформировано.` };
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
    question: {
      id: q.id,
      text: q.text,
      correct: q.correct,
      options: options.map((o) => ({
        label: o.label,
        text: o.text,
        misconception: o.misconception,
        count: counts[o.label] ?? 0,
      })),
    },
    total,
    correctPct,
    byMisconception,
    recommendation,
  });
}
