import type { Question, Session } from "@prisma/client";

export interface QuestionDoc {
  title: string;
  meta: string;
  question: string;
  options: { label: string; text: string; misconception: string | null; correct: boolean }[];
  correct: string;
  difficulty: string;
  rationale: string;
}

export function buildQuestionDoc(q: Question, session: Session): QuestionDoc {
  const options = (q.options as { label: string; text: string; misconception: string | null }[]).map(
    (o) => ({ ...o, correct: o.label === q.correct }),
  );
  return {
    title: "Вопрос-шарнир (Hinge AI)",
    meta: `${session.subject}, ${session.grade} класс — тема: ${session.topic} (${session.concept})`,
    question: q.text,
    options,
    correct: q.correct,
    difficulty: q.difficulty,
    rationale: q.rationale,
  };
}
