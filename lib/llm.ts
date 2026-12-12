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

interface LlmProvider {
  name: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

// Цепочка провайдеров строится из env: Google (OPENAI_*) основной,
// OpenRouter (OPENROUTER_API_KEY + OPENROUTER_MODEL) — резерв, если ключ задан.
function providers(): LlmProvider[] {
  const list: LlmProvider[] = [];
  const primary = process.env.OPENAI_API_KEY;
  if (primary)
    list.push({
      name: "google",
      baseUrl: process.env.OPENAI_BASE_URL ?? "https://openrouter.ai/api/v1",
      model: process.env.OPENAI_MODEL ?? "openai/gpt-4o-mini",
      apiKey: primary,
    });
  const backup = process.env.OPENROUTER_API_KEY;
  const backupModel = process.env.OPENROUTER_MODEL;
  if (backup && backupModel)
    list.push({
      name: "openrouter",
      baseUrl: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
      model: backupModel,
      apiKey: backup,
    });
  return list;
}

// Провайдеры, чья дневная квота исчерпана, пропускаются до сброса.
const cooldowns = new Map<string, number>();
const QUOTA_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const RATE_COOLDOWN_MS = 30_000;
const QUOTA_RE = /quota|exhausted|rate.?limit|too many/i;

const ATTEMPTS_PER_PROVIDER = 2;
const PAUSE_MS = 1000;
const TIMEOUT_MS = 12_000;
const DEFAULT_BUDGET_MS = 45_000; // < maxDuration=60 API-роутов

function extractChoiceContent(data: unknown): string | undefined {
  if (!data || typeof data !== "object" || !("choices" in data) || !Array.isArray(data.choices))
    return undefined;
  const first = data.choices[0];
  if (!first || typeof first !== "object" || !("message" in first)) return undefined;
  const message = first.message;
  if (!message || typeof message !== "object" || !("content" in message)) return undefined;
  return typeof message.content === "string" && message.content ? message.content : undefined;
}

const sleep = (ms: number): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
};

/**
 * Один вызов LLM с ожиданием JSON-ответа. Валидация домена — на вызывающем.
 * Пытает провайдеров по цепочке: в каждом — до 2 попыток (429/5xx), пауза 1s,
 * таймаут попытки 12s; исчерпаны попытки или бюджет — следующий провайдер.
 * Итог всегда — дружелюбное сообщение, сырые тела провайдера наружу не уходят.
 */
export async function callLlmJson(
  prompt: string,
  opts?: { budgetMs?: number },
): Promise<unknown> {
  const chain = providers();
  if (chain.length === 0) throw new Error("OPENAI_API_KEY не задан (.env).");
  const deadline = Date.now() + (opts?.budgetMs ?? DEFAULT_BUDGET_MS);
  let lastRetryable = true; // по умолчанию — перегрузка
  let lastNonRetryable: Error | null = null;

  for (const p of chain) {
    if (Date.now() < (cooldowns.get(p.name) ?? 0)) continue;

    for (let attempt = 0; attempt < ATTEMPTS_PER_PROVIDER; attempt++) {
      if (attempt > 0) await sleep(PAUSE_MS);
      // бюджета на попытку нет — к следующему провайдеру
      const attemptTimeout = Math.min(TIMEOUT_MS, deadline - Date.now());
      if (attemptTimeout <= 1_000) break;

      let res: Response;
      try {
        res = await fetch(`${p.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${p.apiKey}`,
          },
          signal: AbortSignal.timeout(attemptTimeout),
          body: JSON.stringify({
            model: p.model,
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
        lastRetryable = true; // таймаут/сеть — пробуем следующую попытку/провайдера
        continue;
      }

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        if (res.status === 429) {
          // квота на день — провайдер отдыхает до сброса; иначе короткий cooldown
          cooldowns.set(
            p.name,
            Date.now() + (QUOTA_RE.test(body) ? QUOTA_COOLDOWN_MS : RATE_COOLDOWN_MS),
          );
          lastRetryable = true;
          break; // к следующему провайдеру, попытки не жечь
        }
        if (res.status >= 500) {
          lastRetryable = true;
          continue; // ретрай того же провайдера
        }
        lastRetryable = false;
        lastNonRetryable = new Error(`LLM API ${res.status}: ${body.slice(0, 300)}`);
        break; // конфиг/запрос — к следующему провайдеру
      }

      // чтение тела тоже под сигналом: зависший body даёт TimeoutError здесь
      let content: string | undefined;
      try {
        content = extractChoiceContent(await res.json());
      } catch {
        lastRetryable = true; // оборванное/битое тело — ретрай/следующий провайдер
        continue;
      }
      if (!content) throw new Error("LLM вернул пустой ответ.");
      return parseLlmJson(content);
    }
  }

  if (!lastRetryable && lastNonRetryable) throw lastNonRetryable;
  throw new Error("Сервис ИИ перегружен. Попробуйте ещё раз через минуту.");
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
