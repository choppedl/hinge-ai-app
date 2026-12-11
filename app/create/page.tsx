"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const SUPPORTED = ".txt,.pdf,.pptx,.docx";
const MAX_SIZE = 10 * 1024 * 1024;

export default function CreatePage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [material, setMaterial] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const fileInput = e.currentTarget.elements.namedItem("file") as HTMLInputElement | null;
    const file = fileInput?.files?.[0];

    if (!file && !material.trim()) {
      setError("Загрузите файл с материалом урока или вставьте текст.");
      return;
    }
    if (file && file.size > MAX_SIZE) {
      setError("Файл больше 10 МБ.");
      return;
    }

    setBusy(true);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      if (material.trim()) form.append("material", material.trim());

      const res = await fetch("/api/analyze", { method: "POST", body: form });
      // Не-JSON (например, 504 Vercel при исчерпании ретраев) — не падаем с "Unexpected token".
      const data = (await res.json().catch(() => ({}))) as {
        sessionId?: string;
        error?: string;
      };
      if (!res.ok || !data.sessionId)
        throw new Error(
          data.error ?? "Сервис ИИ перегружен. Попробуйте ещё раз через минуту.",
        );
      router.push(`/setup/${data.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Неизвестная ошибка");
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h1>Соберите мини-тест по материалу урока</h1>
      <p className="muted">
        Вставьте текст урока или загрузите файл — ИИ сам определит предмет и тему
        и предложит ключевые понятия. Останется выбрать, сколько вопросов нужно,
        и сгенерировать мини-тест.
      </p>
      <form onSubmit={onSubmit}>
        <label>Материал урока — файл ({SUPPORTED.replaceAll(".", "").toUpperCase()})</label>
        <input
          type="file"
          name="file"
          accept={SUPPORTED}
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
        />
        {fileName && <p className="muted">Выбран файл: {fileName}</p>}

        <label>…или вставьте текст урока/конспекта</label>
        <textarea
          name="material"
          value={material}
          onChange={(e) => setMaterial(e.target.value)}
          placeholder="Текст учебника, конспект или описание темы"
        />

        <button type="submit" disabled={busy}>
          {busy ? "Анализируем материал…" : "Анализировать материал"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    </div>
  );
}
