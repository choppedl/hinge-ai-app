import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildGeneratePrompt } from "@/lib/prompt";
import { generateTest, callLlmJson } from "@/lib/llm";
import type { RawQuestion } from "@/lib/llm";
import { checkQuota, clientIdFrom, consumeQuota } from "@/lib/quota";

export const runtime = "nodejs";
export const maxDuration = 60;

const LABELS = ["A", "B", "C", "D"];

function validateQuestion(q: RawQuestion): void {
  if (!q.question || typeof q.question !== "string")
    throw new Error("LLM: нет текста вопроса.");
  if (!Array.isArray(q.options) || q.options.length !== 4)
    throw new Error("LLM: вариантов ответа не 4.");
  for (const [i, o] of q.options.entries()) {
    if (o.label !== LABELS[i])
      throw new Error(`LLM: вариант ${i + 1} имеет метку "${o.label}", ожидалась ${LABELS[i]}.`);
    if (!o.text) throw new Error(`LLM: пустой текст варианта ${o.label}.`);
  }
  if (!LABELS.includes(q.correct)) throw new Error(`LLM: неверная метка correct="${q.correct}".`);
  q.options = q.options.map((o) => ({ ...o, misconception: o.misconception || null }));
}

/** Fallback: по одному вопросу за вызов, промпт тот же + уточнение в конце. */
async function generateOneByOne(
  input: { subject: string; topic: string; concept: string; material: string; difficulty: string },
  count: number,
  perCallBudgetMs: number,
): Promise<RawQuestion[]> {
  const questions: RawQuestion[] = [];
  for (let i = 1; i <= count; i++) {
    const prompt =
      buildGeneratePrompt({ ...input, count: 1, material: input.material.slice(0, 8000) }) +
      `\nСоставь вопрос ${i} из ${count}; уровень тот же.`;
    const raw = await callLlmJson(prompt, { budgetMs: perCallBudgetMs });
    const list =
      raw && typeof raw === "object" && "questions" in raw && Array.isArray(raw.questions)
        ? raw.questions
        : [];
    if (list.length !== 1) throw new Error(`LLM: fallback — ожидался 1 вопрос, получено ${list.length}.`);
    const q = list[0] as RawQuestion;
    validateQuestion(q);
    questions.push(q);
  }
  return questions;
}

export async function POST(req: Request) {
  try {
    const clientId = clientIdFrom(req);
    const quota = await checkQuota(clientId);
    if (!quota.ok) {
      return NextResponse.json(
        {
          error: `Достигнут суточный лимит генераций (${quota.left} осталось). Попробуйте завтра.`,
        },
        { status: 429 },
      );
    }

    const body = (await req.json()) as {
      sessionId?: string;
      count?: number;
      difficulty?: string;
      concept?: string;
      subject?: string;
      topic?: string;
    };
    const sessionId = String(body.sessionId ?? "").trim();
    const count = Math.floor(Number(body.count ?? 5));
    const difficulty = String(body.difficulty ?? "средний").trim();
    if (!sessionId)
      return NextResponse.json({ error: "Не указана сессия." }, { status: 400 });
    if (!Number.isFinite(count) || count < 1 || count > 10)
      return NextResponse.json({ error: "Число вопросов — от 1 до 10." }, { status: 400 });
    if (!["базовый", "средний", "сложный"].includes(difficulty))
      return NextResponse.json({ error: "Неверный уровень сложности." }, { status: 400 });

    const session = await db.session.findUnique({ where: { id: sessionId } });
    if (!session) return NextResponse.json({ error: "Сессия не найдена." }, { status: 404 });

    const concept =
      body.concept !== undefined ? String(body.concept).trim() : session.concept;
    const subject = String(body.subject ?? "").trim() || session.subject;
    const topic = String(body.topic ?? "").trim() || session.topic;

    const input = {
      subject,
      topic,
      concept,
      material: session.materialText,
      difficulty,
    };

    // общий бюджет роута ~55s из maxDuration=60: батч до 45s, остаток — на fallback
    const routeStart = Date.now();
    let questions: RawQuestion[];
    try {
      questions = await generateTest({ ...input, count });
    } catch (e) {
      const elapsed = Date.now() - routeStart;
      const perCall = Math.floor((55_000 - elapsed) / count);
      if (perCall < 8_000) throw e; // на fallback по вопросам времени нет — ошибка наружу
      questions = await generateOneByOne(input, count, perCall);
    }

    // Лимит списываем только после успешной генерации (одно списание на тест, даже при fallback)
    await consumeQuota(clientId);

    // Перегенерация затирает существующие вопросы сессии
    await db.question.deleteMany({ where: { sessionId } });
    await db.question.createMany({
      data: questions.map((q, i) => ({
        sessionId,
        text: q.question,
        options: q.options,
        correct: q.correct,
        rationale: q.rationale,
        // явный порядок: createMany даёт равные now() и порядок сортировки теряется
        createdAt: new Date(Date.now() + i),
      })),
    });
    await db.session.update({
      where: { id: sessionId },
      data: { subject, topic, difficulty, questionCount: count, concept, status: "draft" },
    });

    return NextResponse.json({ sessionId, count });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Неизвестная ошибка";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
