import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import { db } from "@/lib/db";
import { buildTestDoc } from "@/lib/export";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const session = await db.session.findUnique({
    where: { id: sessionId },
    include: { questions: { orderBy: { createdAt: "asc" } } },
  });
  if (!session) return new Response("Сессия не найдена.", { status: 404 });
  if (session.questions.length === 0) return new Response("В сессии нет вопросов.", { status: 404 });

  const doc = buildTestDoc(session, session.questions);

  const children: InstanceType<typeof Paragraph>[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(doc.title)] }),
    new Paragraph({ children: [new TextRun({ text: doc.meta, italics: true, color: "555555" })] }),
  ];

  doc.questions.forEach((q, i) => {
    children.push(
      new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: `${i + 1}. ${q.text}`, bold: true })] }),
    );
    for (const o of q.options) {
      children.push(
        new Paragraph({
          indent: { left: 360 },
          children: [new TextRun({ text: `${o.label}) ${o.text}`, bold: o.correct })],
        }),
      );
      if (o.misconception) {
        children.push(
          new Paragraph({
            indent: { left: 720 },
            children: [new TextRun({ text: `→ типичная ошибка: ${o.misconception}`, italics: true, size: 18 })],
          }),
        );
      }
    }
    children.push(new Paragraph({ children: [new TextRun(`Правильный ответ: ${q.correct}`)] }));
    if (q.rationale) {
      children.push(new Paragraph({ children: [new TextRun({ text: q.rationale, italics: true, color: "555555" })] }));
    }
  });

  const file = await Packer.toBuffer(new Document({ sections: [{ children }] }));

  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="hinge-test-${sessionId.slice(0, 8)}.docx"`,
    },
  });
}
