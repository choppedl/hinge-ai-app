"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";

interface Results {
  question: {
    id: string;
    text: string;
    correct: string;
    options: { label: string; text: string; misconception: string | null; count: number }[];
  };
  total: number;
  correctPct: number;
  byMisconception: { option: string; misconception: string; count: number; pct: number }[];
  recommendation: { kind: string; title: string; detail: string };
}

const REC_CLASS: Record<string, string> = { go: "rec-go", reteach: "rec-reteach", groups: "rec-groups" };

export default function ResultsPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<Results | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");
  const [qr, setQr] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const load = useCallback(async () => {
    const res = await fetch(`/api/results/${sessionId}`);
    if (res.ok) setData((await res.json()) as Results);
    else setError("Сессия не найдена.");
  }, [sessionId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load]);

  // QR генерируем на сервере после появления origin
  useEffect(() => {
    if (!origin) return;
    fetch(`/api/qr?u=${encodeURIComponent(`${origin}/live/${sessionId}`)}`)
      .then((r) => r.text())
      .then(setQr)
      .catch(() => setQr(""));
  }, [origin, sessionId]);

  if (error) return <div className="card"><p className="error">{error}</p></div>;
  if (!data) return <div className="card"><p className="muted">Загрузка…</p></div>;

  const maxCount = Math.max(1, ...data.question.options.map((o) => o.count));

  return (
    <>
      <div className="card">
        <h2>{data.question.text}</h2>
        {data.question.options.map((o) => (
          <div key={o.label}>
            <div className="stat-row">
              <span className={`option-label${o.label === data.question.correct ? " correct" : ""}`}>{o.label}</span>
              <div className="bar-track">
                <div className="bar" style={{ width: `${(o.count / maxCount) * 100}%` }} />
              </div>
              <span className="muted">{o.count} ({data.total ? Math.round((o.count / data.total) * 100) : 0}%)</span>
            </div>
            <p className="option-row muted" style={{ margin: "0 0 8px 44px" }}>{o.text}</p>
            {o.misconception && o.label !== data.question.correct && (
              <p className="misconception">→ типичная ошибка: {o.misconception}</p>
            )}
          </div>
        ))}
        <p className="muted" style={{ marginTop: 12 }}>
          Всего ответов: {data.total} · верно: {data.correctPct}%
        </p>
        <div className={`recommendation ${REC_CLASS[data.recommendation.kind] ?? ""}`}>
          {data.recommendation.title}: {data.recommendation.detail}
        </div>
      </div>

      <div className="card">
        <h3>Live-режим для класса</h3>
        <p>Ученики открывают ссылку или сканируют QR — и голосуют с телефона, без логина:</p>
        <p><a href={`/live/${sessionId}`} target="_blank" rel="noreferrer">{origin}/live/{sessionId}</a></p>
        {qr && <img className="qr" src={qr} alt="QR-код на live-голосование" width={180} height={180} />}
        <p className="muted">Персональная ссылка на результаты (у каждого класса своя): {origin}/results/{sessionId}</p>
        <a className="btn secondary" href={`/api/export/pdf/${data.question.id}`}>Скачать PDF</a>{" "}
        <a className="btn secondary" href={`/api/export/docx/${data.question.id}`}>Скачать DOCX</a>
      </div>
    </>
  );
}
