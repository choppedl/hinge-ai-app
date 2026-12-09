import { db } from "@/lib/db";
import { notFound } from "next/navigation";
import Editor from "@/components/editor";

export const dynamic = "force-dynamic";

export default async function EditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const q = await db.question.findUnique({
    where: { id },
    include: { session: true, versions: { orderBy: { createdAt: "desc" } } },
  });
  if (!q) notFound();

  const options = q.options as { label: string; text: string; misconception: string | null }[];

  return (
    <>
      <Editor
        id={q.id}
        initial={{
          text: q.text,
          difficulty: q.difficulty,
          options: options.map((o) => ({ label: o.label, text: o.text, misconception: o.misconception ?? "" })),
          correct: q.correct,
        }}
        versions={q.versions.map((v) => {
          const d = v.data as { text: string };
          return {
            id: v.id,
            createdAt: v.createdAt.toISOString(),
            text: d.text,
          };
        })}
        sessionMeta={`${q.session.subject}, ${q.session.grade} класс — ${q.session.topic}`}
        sessionId={q.sessionId}
      />
    </>
  );
}
