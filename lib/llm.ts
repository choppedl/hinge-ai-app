import { buildAnalyzePrompt, buildGeneratePrompt } from "./prompt";

export interface RawQuestion {
  question: string;
  options: { label: string; text: string; misconception: string | null }[];
  correct: string;
  rationale: string;
}

export interface MaterialAnalysis {
  subject: string;
  topic: string;
  concepts: string[];
}

const BASE_URL = process.env.OPENAI_BASE_URL ?? "https://openrouter.ai/api/v1";
const MODEL = process.env.OPENAI_MODEL ?? "openai/gpt-4o-mini";

/** Один вызов LLM с ожиданием JSON-ответа. Валидация домена — на вызывающем. */
export async function callLlmJson(prompt: string): Promise<unknown> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY не задан (.env).");

  // До 3 попыток; ретраи только на 429/5xx (у провайдера они секундные).
  // Худший случай: 3×15s + 1s + 3s ≈ 49s < maxDuration=60 API-роутов.
  const ATTEMPTS = 3;
  const PAUSES = [1000, 3000];
  const TIMEOUT_MS = 15_000;
  const sleep = (ms: number): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, ms);
    return promise;
  };

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(PAUSES[attempt - 1]);

    let res: Response;
    try {
      res = await fetch(`${BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        body: JSON.stringify({
          model: MODEL,
          temperature: 0.4,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "Ты возвращаешь только валидный JSON без markdown-обёрток и пояснений.",
            },
            { role: "user", content: prompt },
          ],
        }),
      });
    } catch {
      // Таймаут/сеть на попытке: ретрай; на последней — понятное сообщение вместо сырой ошибки.
      if (attempt === ATTEMPTS - 1)
        throw new Error("Сервис ИИ перегружен. Попробуйте ещё раз через минуту.");
      continue;
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if ((res.status === 429 || res.status >= 500) && attempt < ATTEMPTS - 1) {
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        throw new Error(
          `Сервис ИИ перегружен (LLM API ${res.status}). Попробуйте ещё раз через минуту.`,
        );
      }
      throw new Error(`LLM API ${res.status}: ${body.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("LLM вернул пустой ответ.");
    return parseLlmJson(content);
  }
  throw new Error("LLM API: попытки исчерпаны."); // недостижимо, для TS
}

function parseLlmJson(content: string): unknown {
  // некоторые модели оборачивают JSON в ```json …```
  const cleaned = content.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const raw = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(raw) as unknown;
}

const LABELS = ["A", "B", "C", "D"];

/** Проверки одного элемента: 4 опции, метки A–D, непустые тексты, корректная correct. */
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

/** Анализ материала: предмет, тема и 3–5 вариантов ключевых понятий. */
export async function analyzeMaterial(material: string): Promise<MaterialAnalysis> {
  const raw = (await callLlmJson(buildAnalyzePrompt(material))) as Record<string, unknown>;
  const subject = raw.subject;
  const topic = raw.topic;
  const concepts = raw.concepts;
  if (!subject || typeof subject !== "string")
    throw new Error("LLM: не удалось определить предмет.");
  if (!topic || typeof topic !== "string")
    throw new Error("LLM: не удалось определить тему урока.");
  if (
    !Array.isArray(concepts) ||
    concepts.length < 3 ||
    concepts.length > 5 ||
    !concepts.every((c) => typeof c === "string" && c.trim())
  ) {
    throw new Error("LLM: ожидался массив из 3–5 ключевых понятий.");
  }
  return {
    subject: subject.trim(),
    topic: topic.trim(),
    concepts: concepts.map((c) => c.trim()),
  };
}

/** Генерация мини-теста: count вопросов за один вызов LLM. */
export async function generateTest(input: {
  subject: string;
  topic: string;
  concept: string;
  material: string;
  difficulty: string;
  count: number;
}): Promise<RawQuestion[]> {
  // материалы длиннее ~8000 знаков не улучшают генерацию, но ломают лимит токенов
  const material = input.material.slice(0, 8000);
  const raw = (await callLlmJson(buildGeneratePrompt({ ...input, material }))) as {
    questions?: unknown;
  };
  const list = raw.questions;
  if (!Array.isArray(list) || list.length !== input.count)
    throw new Error(`LLM: ожидалось ${input.count} вопросов в поле "questions".`);

  const questions: RawQuestion[] = list.map((q) => {
    validateQuestion(q as RawQuestion);
    return q as RawQuestion;
  });
  return questions;
}
