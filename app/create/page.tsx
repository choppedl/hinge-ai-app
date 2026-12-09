"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const SUPPORTED = ".txt,.pdf,.pptx,.docx";

export default function CreatePage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const form = new FormData(e.currentTarget);
      const res = await fetch("/api/generate", { method: "POST", body: form });
      const data = (await res.json()) as { questionId?: string; error?: string };
      if (!res.ok || !data.questionId) throw new Error(data.error ?? "Ошибка генерации");
      router.push(`/edit/${data.questionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Неизвестная ошибка");
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h1>Создать проверку понимания</h1>
      <p className="muted">
        Заполните карточку урока и загрузите материал — ИИ сгенерирует вопрос-шарнир,
        где каждый неверный вариант подписан типичной ошибкой учеников.
      </p>
      <form onSubmit={onSubmit}>
        <label>Предмет</label>
        <input name="subject" required placeholder="Математика" />

        <label>Класс</label>
        <select name="grade" defaultValue="5" required>
          {[4, 5, 6, 7, 8, 9, 10, 11].map((g) => (
            <option key={g} value={g}>{g} класс</option>
          ))}
        </select>

        <label>Тема урока</label>
        <input name="topic" required placeholder="Обыкновенные дроби" />

        <label>Понятие, которое проверяем (перед изучением)</label>
        <input name="concept" required placeholder="Сложение дробей с разными знаменателями" />

        <label>Материал урока — файл ({SUPPORTED.replaceAll(".", "").toUpperCase()})</label>
        <input
          type="file"
          name="file"
          accept={SUPPORTED}
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
        />
        {fileName && <p className="muted">Выбран файл: {fileName}</p>}

        <label>…или вставьте текст материала</label>
        <textarea name="material" placeholder="Текст учебника, конспект или описание темы" />

        <button type="submit" disabled={busy}>
          {busy ? "Генерируем вопрос…" : "Сгенерировать вопрос"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}
