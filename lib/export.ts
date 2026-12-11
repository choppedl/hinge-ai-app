import type { Question, Session } from "@prisma/client";

export interface TestDoc {
  title: string;
  meta: string;
  questions: {
    text: string;
    options: { label: string; text: string; misconception: string | null; correct: boolean }[];
    correct: string;
    rationale: string;
  }[];
}

/** Единый документ теста: шапка (предмет/тема/сложность) + все вопросы с вариантами. */
export function buildTestDoc(session: Session, questions: Question[]): TestDoc {
  return {
    title: "Мини-тест (Hinge AI)",
    meta: `${session.subject} — тема: ${session.topic}${session.concept ? ` (${session.concept})` : ""} · уровень сложности: ${session.difficulty}`,
    questions: questions.map((q) => {
      const options = (q.options as { label: string; text: string; misconception: string | null }[]).map(
        (o) => ({ ...o, correct: o.label === q.correct }),
      );
      return { text: q.text, options, correct: q.correct, rationale: q.rationale };
    }),
  };
}
