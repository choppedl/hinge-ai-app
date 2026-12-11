import { db } from "@/lib/db";
import { notFound } from "next/navigation";
import TestEditor from "@/components/testEditor";

export const dynamic = "force-dynamic";

export default async function TestPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { createdAt: "asc" } } },
  });
  if (!session) notFound();

  return (
    <>
      <h1>Проверьте тест</h1>
      <p className="muted">
        {session.subject} — {session.topic}
        {session.concept ? ` · ${session.concept}` : ""} · {session.difficulty} уровень ·{" "}
        {session.questions.length} вопрос(ов)
      </p>
      <TestEditor
        sessionId={session.id}
        questions={session.questions.map((q) => ({
          id: q.id,
          text: q.text,
          correct: q.correct,
          rationale: q.rationale,
          options: (
            q.options as { label: string; text: string; misconception: string | null }[]
          ).map((o) => ({ label: o.label, text: o.text, misconception: o.misconception ?? "" })),
        }))}
      />
    </>
  );
}
