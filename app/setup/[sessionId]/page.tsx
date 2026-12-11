import { db } from "@/lib/db";
import { notFound } from "next/navigation";
import SetupForm from "@/components/setupForm";

export const dynamic = "force-dynamic";

export default async function SetupPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({ where: { id: sessionId } });
  if (!session) notFound();

  const concepts = Array.isArray(session.concepts)
    ? (session.concepts as string[]).filter((c) => typeof c === "string" && c.trim())
    : [];

  return (
    <SetupForm
      sessionId={session.id}
      subject={session.subject}
      topic={session.topic}
      concepts={concepts}
    />
  );
}
