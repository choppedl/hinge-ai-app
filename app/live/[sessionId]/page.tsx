"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";

interface LiveOption {
  label: string;
  text: string;
}

interface LiveQuestion {
  id: string;
  text: string;
  options: LiveOption[];
}

interface LiveState {
  status: "draft" | "open" | "closed";
  questions: LiveQuestion[] | null;
  votes: Record<string, string> | null;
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
  const [state, setState] = useState<LiveState | null>(null);
  const [error, setError] = useState("");
  // Индекс показываемого вопроса: questions.length = экран «Готово»
  const [index, setIndex] = useState(0);
  const vidRef = useRef("");
  const initForRef = useRef<string>(""); // список вопросов, для которого уже выставлен стартовый индекс

  const load = useCallback(async () => {
    try {
      const vid = vidRef.current || (vidRef.current = voterId());
      const res = await fetch(`/api/live/${sessionId}?voterId=${encodeURIComponent(vid)}`);
      const data = (await res.json()) as LiveState & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Сессия не найдена");
      setState(data);
      setError("");
      if (data.questions) {
        const list = data.questions;
        const key = `${sessionId}:${list.length}`;
        if (initForRef.current !== key) {
          initForRef.current = key;
          const votesNow = data.votes ?? {};
          const firstUnanswered = list.findIndex((question) => !votesNow[question.id]);
          setIndex(firstUnanswered === -1 ? list.length : firstUnanswered);
        } else {
          setIndex((i) => Math.min(i, list.length)); // не выходим за пределы списка
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    }
  }, [sessionId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000); // учитель может открыть или закрыть тест
    return () => clearInterval(t);
  }, [load]);

  const questions = state?.questions ?? null;
  const votes = state?.votes ?? null;

  async function vote(question: LiveQuestion, option: string) {
    const res = await fetch("/api/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, questionId: question.id, option, voterId: voterId() }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? "Ошибка записи голоса");
      return;
    }
    setError("");
    setState((s) =>
      s && s.votes
        ? { ...s, votes: { ...s.votes, [question.id]: option } }
        : s,
    );
    // авто-переход только при первом ответе; переголосование оставляет на месте
    const wasAnswered = !!votes?.[question.id];
    setIndex((i) => (wasAnswered ? i : i + 1));
  }

  if (error) return <div className="card"><p className="error">{error}</p></div>;
  if (!state) return <div className="card"><p className="muted">Загрузка…</p></div>;

  if (state.status === "draft") {
    return (
      <div className="card">
        <p className="muted">Тест ещё не открыт — подождите учителя</p>
      </div>
    );
  }
  if (state.status === "closed") {
    return (
      <div className="card">
        <p className="muted">Тест завершён</p>
      </div>
    );
  }

  if (!questions || questions.length === 0) {
    return (
      <div className="card">
        <p className="muted">Вопросы ещё не готовы</p>
      </div>
    );
  }

  const done = index >= questions.length;

  // Полоса пилюль: клик = переход к вопросу; закрашена = отвечен; обведена = текущий
  const strip = (
    <div className="qnav">
      {questions.map((question, i) => (
        <button
          key={question.id}
          className={`qnav-btn${i === index && !done ? " current" : ""}${votes?.[question.id] ? " answered" : ""}`}
          onClick={() => setIndex(i)}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );

  if (done) {
    return (
      <div className="card">
        <h2>Готово! Ответы сохранены.</h2>
        <p className="muted">Можно вернуться к любому вопросу по номеру и переголосовать.</p>
        {strip}
      </div>
    );
  }

  const q = questions[index];
  const chosen = votes?.[q.id];

  return (
    <div className="card">
      {strip}
      <h2>{q.text}</h2>
      <div className="vote-grid">
        {q.options.map((o) => (
          <button
            key={o.label}
            className={`vote-btn${chosen === o.label ? " voted" : ""}`}
            onClick={() => vote(q, o.label)}
          >
            {o.label}. {o.text}
          </button>
        ))}
      </div>
      {chosen && (
        <p className="success">
          Текущий ответ «{chosen}». Можно переголосовать — выберите другой вариант.
        </p>
      )}
    </div>
  );
}
