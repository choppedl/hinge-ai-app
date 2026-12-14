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
  // Диагностический тест-режим: LLM_PRIMARY=openrouter ставит openrouter первым.
  if (process.env.LLM_PRIMARY === "openrouter") {
    const or = list.findIndex((p) => p.name === "openrouter");
    if (or > 0) [list[0], list[or]] = [list[or], list[0]];
  }
  return list;
}

// Провайдеры, чья дневная квота исчерпана, пропускаются до сброса.
const cooldowns = new Map<string, number>();
const QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const RATE_COOLDOWN_MS = 60_000; // окно поминутного rate-limit
const TIMEOUT_COOLDOWN_MS = 30_000; // зависший провайдер не пробуем 30s
const QUOTA_RE = /quota|exhausted/i;

const ATTEMPTS_PER_PROVIDER = 2;
const PAUSE_MS = 1000;
const TIMEOUT_MS = 30_000;
const DEFAULT_BUDGET_MS = 55_000; // < maxDuration=60 API-роутов

// Reasoning-модели (nemotron и др.) тратят десятки секунд на «раздумья» и не
// влезают в бюджет. LLM_REASONING_EFFORT=none/low/... включает параметр
// reasoning.effort в запросе; по умолчанию параметр не отправляется —
// провайдеры, которые его не понимают, не сломаются.
const REASONING_EFFORT = process.env.LLM_REASONING_EFFORT;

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
  const chainStart = Date.now();
  const deadline = chainStart + (opts?.budgetMs ?? DEFAULT_BUDGET_MS);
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
            ...(REASONING_EFFORT && { reasoning: { effort: REASONING_EFFORT } }),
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
        // таймаут/сеть — ретрай, но провайдер ненадолго отдыхает
        console.log("[llm] provider=%s отказ: timeout", p.name);
        cooldowns.set(p.name, Date.now() + TIMEOUT_COOLDOWN_MS);
        lastRetryable = true;
        continue;
      }

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        if (res.status === 429) {
          const reason = QUOTA_RE.test(body) ? "429-quota" : "429-rate";
          console.log("[llm] provider=%s отказ: %s", p.name, reason);
          cooldowns.set(
            p.name,
            Date.now() + (reason === "429-quota" ? QUOTA_COOLDOWN_MS : RATE_COOLDOWN_MS),
          );
          lastRetryable = true;
          break; // к следующему провайдеру, попытки не жечь
        }
        if (res.status >= 500) {
          console.log("[llm] provider=%s отказ: 5xx", p.name);
          lastRetryable = true;
          continue; // ретрай того же провайдера
        }
        console.log("[llm] provider=%s отказ: status %d", p.name, res.status);
        lastRetryable = false;
        lastNonRetryable = new Error(`LLM API ${res.status}: ${body.slice(0, 300)}`);
        break; // конфиг/запрос — к следующему провайдеру
      }

      // чтение тела тоже под сигналом: зависший body даёт TimeoutError здесь
      let content: string | undefined;
      try {
        content = extractChoiceContent(await res.json());
      } catch {
        // зависшее/оборванное тело — ретрай, но провайдер ненадолго отдыхает
        console.log("[llm] provider=%s отказ: timeout", p.name);
        cooldowns.set(p.name, Date.now() + TIMEOUT_COOLDOWN_MS);
        lastRetryable = true;
        continue;
      }
      if (!content) throw new Error("LLM вернул пустой ответ.");
      console.log("[llm] успех через %s за %dms", p.name, Date.now() - chainStart);
      return parseLlmJson(content);
    }
    // попытки/бюджет кончились — переключаемся на следующего провайдера
    const idx = chain.indexOf(p);
    const next = chain
      .slice(idx + 1)
      .find((q) => Date.now() >= (cooldowns.get(q.name) ?? 0));
    console.log("[llm] переключаюсь: %s → %s", p.name, next?.name ?? "нет");
  }

  if (!lastRetryable && lastNonRetryable) throw lastNonRetryable;
  console.log("[llm] все провайдеры недоступны");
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

// Смесь кириллицы и латиницы внутри слова («захватилmarshala») — дефект генерации.
const MIXED_SCRIPT_RE = /[а-яё][a-z]|[a-z][а-яё]/i;

/** Все тексты вопроса — чистая кириллица (латиница внутри русских слов недопустима). */
function textsAreRussian(q: RawQuestion): boolean {
  return (
    !MIXED_SCRIPT_RE.test(q.question) &&
    q.options.every(
      (o) =>
        !MIXED_SCRIPT_RE.test(o.text) && !(o.misconception && MIXED_SCRIPT_RE.test(o.misconception)),
    )
  );
}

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
  const startedAt = Date.now();

  // структурные ошибки валидации (битый JSON, не то число вопросов) лечатся
  // одним перегоном; на повтор остаётся столько бюджета, сколько не потратила
  // первая попытка. Смесь кириллицы и латиницы НЕ бракует тест: редкая вставка
  // правится учителем в редакторе, а ошибка при успешной генерации хуже.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const budget =
        attempt === 0 ? undefined : DEFAULT_BUDGET_MS - (Date.now() - startedAt);
      if (budget !== undefined && budget < 15_000)
        throw new Error("Сервис ИИ перегружен. Попробуйте ещё раз через минуту.");
      const raw = (await callLlmJson(buildGeneratePrompt({ ...input, material }), {
        budgetMs: budget,
      })) as { questions?: unknown };
      const list = raw.questions;
      if (!Array.isArray(list) || list.length !== input.count)
        throw new Error(`LLM: ожидалось ${input.count} вопросов в поле "questions".`);

      const questions: RawQuestion[] = list.map((q) => {
        validateQuestion(q as RawQuestion);
        return q as RawQuestion;
      });
      const flawed = questions.filter((q) => !textsAreRussian(q));
      if (flawed.length > 0)
        console.log(
          "[llm] качество: %d/%d вопросов со смесью кириллицы и латиницы — пропускаю учителю: %s",
          flawed.length,
          questions.length,
          flawed.map((q) => q.question.slice(0, 80)).join(" | "),
        );
      return questions;
    } catch (e) {
      if (attempt === 1) throw e;
      console.log(
        "[llm] перегенерация после структурной ошибки: %s",
        e instanceof Error ? e.message : e,
      );
    }
  }
  throw new Error("Сервис ИИ перегружен. Попробуйте ещё раз через минуту."); // недостижимо
}
