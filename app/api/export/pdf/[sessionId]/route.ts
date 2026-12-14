import path from "path";
import PDFDocument from "pdfkit";
import { db } from "@/lib/db";
import { buildTestDoc } from "@/lib/export";

export const runtime = "nodejs";

const FONT_DIR = path.join(process.cwd(), "lib", "fonts");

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
  // pdfmake в Node ESM нестабилен — используем pdfkit напрямую; Roboto нужен для кириллицы
  const pdf = new PDFDocument({ size: "A4", margin: 50 });
  pdf.registerFont("Regular", path.join(FONT_DIR, "Roboto-Regular.ttf"));
  pdf.registerFont("Bold", path.join(FONT_DIR, "Roboto-Medium.ttf"));
  pdf.registerFont("Italic", path.join(FONT_DIR, "Roboto-Italic.ttf"));

  pdf.font("Bold").fontSize(16).text(doc.title);
  pdf.moveDown(0.2).font("Italic").fontSize(10).fillColor("#555555").text(doc.meta);

  doc.questions.forEach((q, i) => {
    pdf.moveDown().font("Regular").fontSize(12).fillColor("#111111").text(`${i + 1}. ${q.text}`);
    pdf.moveDown(0.4);

    for (const o of q.options) {
      pdf.font(o.correct ? "Bold" : "Regular").fontSize(11).text(`${o.label}) ${o.text}`, { indent: 20 });
      if (o.misconception) {
        pdf.font("Italic").fontSize(9).fillColor("#555555").text(`→ типичная ошибка: ${o.misconception}`, { indent: 34 });
        pdf.font(o.correct ? "Bold" : "Regular").fontSize(11).fillColor("#111111");
      }
      pdf.moveDown(0.15);
    }

    pdf.fontSize(10).text(`Правильный ответ: ${q.correct}`);
    if (q.rationale) pdf.font("Italic").fontSize(10).fillColor("#555555").text(q.rationale);
    pdf.font("Regular").fillColor("#111111");
  });

  pdf.end();

  const chunks: Uint8Array[] = [];
  const { promise: done, resolve, reject } = Promise.withResolvers<void>();
  pdf.on("data", (c: Uint8Array) => chunks.push(c));
  pdf.on("end", () => resolve());
  pdf.on("error", reject);
  await done;
  const pdfBuffer = Buffer.concat(chunks);

  return new Response(new Uint8Array(pdfBuffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="hinge-test-${sessionId.slice(0, 8)}.pdf"`,
    },
  });
}
