"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface OptionState {
  label: string;
  text: string;
  misconception: string;
}

interface Props {
  id: string;
  initial: { text: string; difficulty: string; options: OptionState[]; correct: string };
  versions: { id: string; createdAt: string; text: string }[];
  sessionMeta: string;
  sessionId: string;
}

export default function Editor({ id, initial, versions, sessionMeta, sessionId }: Props) {
  const router = useRouter();
  const [text, setText] = useState(initial.text);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [options, setOptions] = useState<OptionState[]>(initial.options);
  const [correct, setCorrect] = useState(initial.correct);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  function setOption(i: number, patch: Partial<OptionState>) {
    setOptions((prev) => prev.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  }

  async function save() {
    setSaving(true);
    setError("");
    setSaved("");
    try {
      const res = await fetch(`/api/questions/${id}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, difficulty, options: options.map((o) => ({ ...o, misconception: o.misconception || null })) }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Ошибка сохранения");
      setSaved("Сохранено. Версия добавлена в историю.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Неизвестная ошибка");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="card">
        <p className="muted">{sessionMeta}</p>
        <label>Текст вопроса</label>
        <textarea value={text} onChange={(e) => setText(e.target.value)} />

        <label>Уровень сложности</label>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="базовый">базовый</option>
          <option value="средний">средний</option>
          <option value="сложный">сложный</option>
        </select>

        {options.map((o, i) => (
          <div key={o.label} style={{ marginTop: 16 }}>
            <div className="option-row">
              <span
                className={`option-label${correct === o.label ? " correct" : ""}`}
                role="button"
                title="Сделать правильным ответом"
                onClick={() => setCorrect(o.label)}
              >
                {o.label}
              </span>
              <input
                value={o.text}
                onChange={(e) => setOption(i, { text: e.target.value })}
                placeholder={`Текст варианта ${o.label}`}
              />
            </div>
            <input
              value={o.misconception}
              onChange={(e) => setOption(i, { misconception: e.target.value })}
              placeholder="Типичная ошибка (для неверных вариантов)"
            />
          </div>
        ))}

        <button onClick={save} disabled={saving}>
          {saving ? "Сохраняем…" : "Сохранить версию"}
        </button>{" "}
        <a className="btn" href={`/results/${sessionId}`}>Перейти к live-режиму →</a>
        {saved && <p className="success">{saved}</p>}
        {error && <p className="error">{error}</p>}
      </div>

      <div className="card">
        <h3>История версий ({versions.length})</h3>
        {versions.length === 0 ? (
          <p className="muted">Пока нет сохранённых версий — исходная версия от ИИ.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Когда</th><th>Текст вопроса</th></tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id}>
                  <td>{new Date(v.createdAt).toLocaleString("ru-RU")}</td>
                  <td>{v.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>Экспорт</h3>
        <a className="btn secondary" href={`/api/export/pdf/${id}`}>Скачать PDF</a>{" "}
        <a className="btn secondary" href={`/api/export/docx/${id}`}>Скачать DOCX</a>
      </div>
    </>
  );
}
