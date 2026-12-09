import { db } from "@/lib/db";
import { buildQuestionDoc } from "@/lib/export";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const q = await db.question.findUnique({ where: { id }, include: { session: true } });
  if (!q) return new Response("Вопрос не найден.", { status: 404 });

  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import("docx");
  const doc = buildQuestionDoc(q, q.session);

  const children: InstanceType<typeof Paragraph>[] = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(doc.title)] }),
    new Paragraph({ children: [new TextRun({ text: doc.meta, italics: true, color: "555555" })] }),
    new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: doc.question, bold: true })] }),
    ...doc.options.flatMap((o) => [
      new Paragraph({
        indent: { left: 360 },
        children: [new TextRun({ text: `${o.label}) ${o.text}`, bold: o.correct })],
      }),
      ...(o.misconception
        ? [new Paragraph({
            indent: { left: 720 },
            children: [new TextRun({ text: `→ типичная ошибка: ${o.misconception}`, italics: true, size: 18 })],
          })]
        : []),
    ]),
    new Paragraph({ spacing: { before: 200 }, children: [new TextRun(`Уровень сложности: ${doc.difficulty}  ·  Правильный ответ: ${doc.correct}`)] }),
    ...(doc.rationale
      ? [new Paragraph({ children: [new TextRun({ text: doc.rationale, italics: true, color: "555555" })] })]
      : []),
  ];

  const file = await Packer.toBuffer(new Document({ sections: [{ children }] }));

  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="hinge-question-${id.slice(0, 8)}.docx"`,
    },
  });
}
