"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";

interface LiveQuestion {
  question: string;
  options: { label: string; text: string }[];
  subject: string;
  topic: string;
}

function voterId(): string {
  let id = localStorage.getItem("hinge-voter-id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("hinge-voter-id", id);
  }
  return id;
}

export default function LivePage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [q, setQ] = useState<LiveQuestion | null>(null);
  const [error, setError] = useState("");
  const [voted, setVoted] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/live/${sessionId}`);
      const data = (await res.json()) as LiveQuestion & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Сессия не найдена");
      setQ(data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    }
  }, [sessionId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000); // учитель может обновить вопрос
    return () => clearInterval(t);
  }, [load]);

  async function vote(option: string) {
    const res = await fetch("/api/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, option, voterId: voterId() }),
    });
    if (res.ok) setVoted(option);
  }

  if (error) return <div className="card"><p className="error">{error}</p></div>;
  if (!q) return <div className="card"><p className="muted">Загрузка…</p></div>;

  return (
    <div className="card">
      <p className="muted">{q.subject} · {q.topic}</p>
      <h2>{q.question}</h2>
      <div className="vote-grid">
        {q.options.map((o) => (
          <button
            key={o.label}
            className={`vote-btn${voted === o.label ? " voted" : ""}`}
            onClick={() => vote(o.label)}
          >
            {o.label}. {o.text}
          </button>
        ))}
      </div>
      {voted && <p className="success">Ответ «{voted}» записан. Можно переголосовать.</p>}
    </div>
  );
}
