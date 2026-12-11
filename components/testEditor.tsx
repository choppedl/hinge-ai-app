"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface OptionState {
  label: string;
  text: string;
}

export interface QuestionState {
  id: string;
  text: string;
  correct: string;
  options: OptionState[];
}

export default function TestEditor({
  sessionId,
  status,
  questions,
}: {
  sessionId: string;
  status: string;
  questions: QuestionState[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(questions);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  // сериализованный снапшот последнего сохранённого состояния каждого вопроса
  const savedRef = useRef<Map<string, string> | null>(null);
  if (savedRef.current === null) {
    savedRef.current = new Map(
      questions.map((q) => [q.id, JSON.stringify({ text: q.text, options: q.options })]),
    );
  }

  function snapshot(item: QuestionState): string {
    return JSON.stringify({ text: item.text, options: item.options });
  }

  function setItem(id: string, patch: Partial<QuestionState>) {
    setItems((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }

  function setOption(id: string, i: number, text: string) {
    setItems((prev) =>
      prev.map((q) =>
        q.id === id
          ? { ...q, options: q.options.map((o, j) => (j === i ? { ...o, text } : o)) }
          : q,
      ),
    );
  }

  async function saveQuestion(item: QuestionState) {
    const saved = savedRef.current;
    if (!saved || saved.get(item.id) === snapshot(item)) return;
    const text = item.text.trim();
    const options = item.options.map((o) => ({ label: o.label, text: o.text.trim() }));
    // невалидное (пустое) состояние молча не сохраняется — сохранится при следующем валидном blur
    if (!text || options.some((o) => !o.text)) return;
    try {
      const res = await fetch(`/api/question/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, options }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Ошибка сохранения");
      setItem(item.id, { text, options });
      saved.set(item.id, JSON.stringify({ text, options }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    }
  }

  async function openTest() {
    setOpening(true);
    setError("");
    try {
      const res = await fetch(`/api/session/${sessionId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "open" }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Не удалось открыть тест");
      router.push(`/results/${sessionId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
      setOpening(false);
    }
  }

  return (
    <>
      {items.map((item, index) => (
        <div className="card" key={item.id}>
          {index === 0 && <p className="muted">Изменения сохраняются автоматически</p>}
          <p className="muted">
            Вопрос {index + 1} из {items.length} · правильный ответ: <b>{item.correct}</b>
          </p>
          <label>Текст вопроса</label>
          <textarea
            value={item.text}
            onChange={(e) => setItem(item.id, { text: e.target.value })}
            onBlur={() => saveQuestion(item)}
          />
          {item.options.map((o, i) => (
            <div key={o.label} style={{ marginTop: 16 }}>
              <div className="option-row">
                <span className={`option-label${item.correct === o.label ? " correct" : ""}`}>
                  {o.label}
                </span>
                <input
                  value={o.text}
                  onChange={(e) => setOption(item.id, i, e.target.value)}
                  onBlur={() => saveQuestion(item)}
                  placeholder={`Текст варианта ${o.label}`}
                />
              </div>
            </div>
          ))}
        </div>
      ))}

      <div className="card">
        {status === "draft" ? (
          <button className="btn" onClick={openTest} disabled={opening}>
            {opening ? "Открываем…" : "Открыть тест"}
          </button>
        ) : (
          <a className="btn" href={`/results/${sessionId}`}>
            К дашборду →
          </a>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </>
  );
}
