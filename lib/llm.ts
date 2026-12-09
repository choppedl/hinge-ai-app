import { buildGeneratePrompt } from "./prompt";

export interface GeneratedQuestion {
  question: string;
  options: { label: string; text: string; misconception: string | null }[];
  correct: string;
  difficulty: string;
  rationale: string;
}

const BASE_URL = process.env.OPENAI_BASE_URL ?? "https://openrouter.ai/api/v1";
const MODEL = process.env.OPENAI_MODEL ?? "openai/gpt-4o-mini";

export async function generateHingeQuestion(input: {
  subject: string;
  grade: string;
  topic: string;
  concept: string;
  material: string;
}): Promise<GeneratedQuestion> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY не задан (.env).");

  // материалы длиннее ~8000 знаков не улучшают генерацию, но ломают лимит токенов
  const material = input.material.slice(0, 8000);

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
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
        { role: "user", content: buildGeneratePrompt({ ...input, material }) },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`LLM API ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("LLM вернул пустой ответ.");
  return parseLlmJson(content);
}

function parseLlmJson(content: string): GeneratedQuestion {
  // некоторые модели оборачивают JSON в ```json …```
  const cleaned = content.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const raw = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const obj = JSON.parse(raw) as GeneratedQuestion;
  validate(obj);
  return obj;
}

const LABELS = ["A", "B", "C", "D"];

function validate(q: GeneratedQuestion): void {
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
