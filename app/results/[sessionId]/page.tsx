"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";

interface Results {
  status: string;
  subject: string;
  topic: string;
  questionCount: number;
  voters: number;
  questions: {
    id: string;
    text: string;
    correct: string;
    options: { label: string; text: string; count: number }[];
  }[];
  perQuestion: { id: string; correctPct: number }[];
  correctPct: number;
}

export default function ResultsPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [data, setData] = useState<Results | null>(null);
  const [error, setError] = useState("");
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);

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

  async function setStatus(status: "open" | "closed") {
    setBusy(true);
    const res = await fetch(`/api/session/${sessionId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await load();
    else setError("Не удалось изменить статус теста.");
    setBusy(false);
  }

  if (error && !data) return <div className="card"><p className="error">{error}</p></div>;
  if (!data) return <div className="card"><p className="muted">Загрузка…</p></div>;

  // % верных по каждому вопросу
  const pctOf = new Map(data.perQuestion.map((p) => [p.id, p.correctPct]));

  return (
    <>
      <div className="card">
        <h1>{data.subject} — {data.topic}</h1>
        <p className="muted">Вопросов в тесте: {data.questions.length} · Учеников прошло: {data.voters} · Средний % верных: {data.correctPct}%</p>
        {data.voters > 0 && (
          <div className="summary">
            {data.questions.map((q, i) => {
              const pct = pctOf.get(q.id) ?? 0;
              const tone = pct >= 80 ? "success" : pct >= 50 ? "warning" : "error";
              return (
                <a className="summary-row" href={`#q-${i}`} key={q.id}>
                  <span className="muted">В{i + 1}</span>
                  <div className="bar-track">
                    <div className={`bar bar-${tone}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="muted">{pct}%</span>
                </a>
              );
            })}
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          {data.status === "draft" && (
            <button className="btn" disabled={busy} onClick={() => setStatus("open")}>Открыть тест</button>
          )}
          {data.status === "open" && (
            <button className="btn" disabled={busy} onClick={() => setStatus("closed")}>Закрыть тест</button>
          )}
          {data.status === "closed" && <p className="muted">Тест закрыт</p>}
          <a className="btn secondary" href={`/api/export/pdf/${sessionId}`}>Скачать тест (PDF)</a>
          <a className="btn secondary" href={`/api/export/docx/${sessionId}`}>Скачать тест (DOCX)</a>
        </div>
      </div>

      <div className="card">
        <h3>Live-режим для класса</h3>
        <p>Ученики открывают ссылку или сканируют QR — и проходят тест с телефона, без логина:</p>
        <p><a href={`/live/${sessionId}`} target="_blank" rel="noreferrer">{origin}/live/{sessionId}</a></p>
        {origin && (
          <img
            className="qr"
            src={`/api/qr?u=${encodeURIComponent(`${origin}/live/${sessionId}`)}`}
            alt="QR-код на тест"
            width={180}
            height={180}
          />
        )}
        <p className="muted">Персональная ссылка на результаты (у каждого класса своя): {origin}/results/{sessionId}</p>
      </div>

      {data.questions.map((q, i) => {
        const pct = pctOf.get(q.id) ?? 0;
        const maxCount = Math.max(1, ...q.options.map((o) => o.count));
        return (
          <div className="card" key={q.id} id={`q-${i}`}>
            <p className="muted">Вопрос {i + 1}</p>
            <h2>{q.text}</h2>
            {q.options.map((o) => (
              <div key={o.label}>
                <div className="stat-row">
                  <span className={`option-label${o.label === q.correct ? " correct" : ""}`}>{o.label}</span>
                  <div className="bar-track">
                    <div className="bar" style={{ width: `${(o.count / maxCount) * 100}%` }} />
                  </div>
                  <span className="muted">{o.count} ({data.voters ? Math.round((o.count / data.voters) * 100) : 0}%)</span>
                </div>
                <p className="option-row muted" style={{ margin: "0 0 8px 44px" }}>{o.text}</p>
              </div>
            ))}
            <p className="muted" style={{ marginTop: 12 }}>
              % верных: {pct}%
            </p>
          </div>
        );
      })}
    </>
  );
}
