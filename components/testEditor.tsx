"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface OptionState {
  label: string;
  text: string;
  misconception: string;
}

export interface QuestionState {
  id: string;
  text: string;
  correct: string;
  rationale: string;
  options: OptionState[];
}

export default function TestEditor({
  sessionId,
  questions,
}: {
  sessionId: string;
  questions: QuestionState[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(questions);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  function changed(item: QuestionState, original: QuestionState): boolean {
    return (
      item.text !== original.text ||
      item.options.some((o, i) => o.text !== original.options[i].text)
    );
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

  async function save() {
    setSaving(true);
    setError("");
    setSaved("");
    try {
      const changedItems = items.filter((item, i) => changed(item, questions[i]));
      if (changedItems.length === 0) {
        setSaved("Изменений нет.");
        return;
      }
      for (const item of changedItems) {
        if (!item.text.trim() || item.options.some((o) => !o.text.trim())) {
          throw new Error("Текст вопроса и все варианты должны быть непустыми.");
        }
        const res = await fetch(`/api/question/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: item.text.trim(),
            options: item.options.map((o) => ({ label: o.label, text: o.text.trim() })),
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Ошибка сохранения");
      }
      setSaved("Сохранено.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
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
          <p className="muted">
            Вопрос {index + 1} из {items.length} · правильный ответ: <b>{item.correct}</b>
          </p>
          <label>Текст вопроса</label>
          <textarea
            value={item.text}
            onChange={(e) => setItem(item.id, { text: e.target.value })}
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
                  placeholder={`Текст варианта ${o.label}`}
                />
              </div>
              {o.misconception && (
                <p className="muted">Типичная ошибка: {o.misconception}</p>
              )}
            </div>
          ))}
          {item.rationale && (
            <p className="muted">Какой ключевой шаг проверяет: {item.rationale}</p>
          )}
        </div>
      ))}

      <div className="card">
        <button onClick={save} disabled={saving}>
          {saving ? "Сохраняем…" : "Сохранить изменения"}
        </button>{" "}
        <button className="btn" onClick={openTest} disabled={opening}>
          {opening ? "Открываем…" : "Открыть тест"}
        </button>{" "}
        <a className="btn secondary" href={`/results/${sessionId}`}>
          К дашборду →
        </a>
        {saved && <p className="success">{saved}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    </>
  );
}
