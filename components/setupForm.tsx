"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const DIFFICULTIES = ["базовый", "средний", "сложный"];

interface Props {
  sessionId: string;
  subject: string;
  topic: string;
  concepts: string[];
}

export default function SetupForm({ sessionId, subject, topic, concepts }: Props) {
  const router = useRouter();
  const [subjectValue, setSubjectValue] = useState(subject);
  const [topicValue, setTopicValue] = useState(topic);
  const [concept, setConcept] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState("средний");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const selectedConcepts = concept.split(/,\s*/).filter(Boolean);

  function toggleConcept(c: string) {
    setConcept((prev) => {
      const parts = prev.split(/,\s*/).filter(Boolean);
      if (parts.includes(c)) return parts.filter((p) => p !== c).join(", ");
      return parts.length ? `${parts.join(", ")}, ${c}` : c;
    });
  }

  function clampCount(value: string) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 5;
    return Math.min(10, Math.max(1, Math.round(n)));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          subject: subjectValue.trim(),
          topic: topicValue.trim(),
          count,
          difficulty,
          concept: concept.trim(),
        }),
      });
      // Не-JSON (например, 504 Vercel при исчерпании ретраев) — не падаем с "Unexpected token".
      const data = (await res.json().catch(() => ({}))) as {
        sessionId?: string;
        error?: string;
      };
      if (!res.ok || !data.sessionId)
        throw new Error(
          data.error ?? "Сервис ИИ перегружен. Попробуйте ещё раз через минуту.",
        );
      router.push(`/test/${sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Неизвестная ошибка");
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h1>Проверьте параметры теста</h1>
      <p className="muted">
        ИИ определил предмет и тему по материалу. Поправьте, если нужно, — и задайте
        число вопросов и сложность.
      </p>
      <form onSubmit={onSubmit}>
        <label>Предмет</label>
        <input
          value={subjectValue}
          onChange={(e) => setSubjectValue(e.target.value)}
          required
          placeholder="Математика"
        />

        <label>Тема урока</label>
        <input
          value={topicValue}
          onChange={(e) => setTopicValue(e.target.value)}
          required
          placeholder="Обыкновенные дроби"
        />

        <label>
          Уточнить понятие <span className="muted">(необязательно)</span>
        </label>
        <input
          value={concept}
          onChange={(e) => setConcept(e.target.value)}
          placeholder="Например: сложение дробей с разными знаменателями"
        />
        {concepts.length > 0 && (
          <div className="chip-row">
            {concepts.map((c) => (
              <button
                key={c}
                type="button"
                className={`chip${selectedConcepts.includes(c) ? " chip-active" : ""}`}
                onClick={() => toggleConcept(c)}
              >
                {c}
              </button>
            ))}
          </div>
        )}

        <label>Число вопросов (1–10)</label>
        <input
          type="number"
          min={1}
          max={10}
          value={count}
          onChange={(e) => setCount(clampCount(e.target.value))}
        />

        <label>Сложность</label>
        <div className="difficulty-row">
          {DIFFICULTIES.map((d) => (
            <label key={d} className="radio-label">
              <input
                type="radio"
                name="difficulty"
                value={d}
                checked={difficulty === d}
                onChange={() => setDifficulty(d)}
              />
              {d}
            </label>
          ))}
        </div>

        <button type="submit" disabled={busy}>
          {busy ? "Генерируем тест…" : "Сгенерировать тест"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}
