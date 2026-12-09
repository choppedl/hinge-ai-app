import path from "path";
import { db } from "@/lib/db";
import { buildQuestionDoc } from "@/lib/export";

export const runtime = "nodejs";

const FONT_DIR = path.join(process.cwd(), "lib", "fonts");

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const q = await db.question.findUnique({ where: { id }, include: { session: true } });
  if (!q) return new Response("Вопрос не найден.", { status: 404 });

  const doc = buildQuestionDoc(q, q.session);
  // pdfmake в Node ESM нестабилен — используем pdfkit напрямую; Roboto нужен для кириллицы
  const PDFDocument = (await import("pdfkit")).default;
  const pdf = new PDFDocument({ size: "A4", margin: 50 });
  pdf.registerFont("Regular", path.join(FONT_DIR, "Roboto-Regular.ttf"));
  pdf.registerFont("Bold", path.join(FONT_DIR, "Roboto-Medium.ttf"));
  pdf.registerFont("Italic", path.join(FONT_DIR, "Roboto-Italic.ttf"));

  pdf.font("Bold").fontSize(16).text(doc.title);
  pdf.moveDown(0.2).font("Italic").fontSize(10).fillColor("#555555").text(doc.meta);
  pdf.moveDown().font("Regular").fontSize(12).fillColor("#111111").text(doc.question);
  pdf.moveDown(0.4);

  for (const o of doc.options) {
    pdf.font(o.correct ? "Bold" : "Regular").text(`${o.label}) ${o.text}`, { indent: 20 });
    if (o.misconception) {
      pdf.font("Italic").fontSize(9).fillColor("#555555").text(`→ типичная ошибка: ${o.misconception}`, { indent: 34 });
      pdf.font(o.correct ? "Bold" : "Regular").fontSize(11).fillColor("#111111");
    }
    pdf.moveDown(0.15);
  }

  pdf.moveDown(0.4).fontSize(11).text(`Уровень сложности: ${doc.difficulty}  ·  Правильный ответ: ${doc.correct}`);
  if (doc.rationale) pdf.font("Italic").fontSize(10).fillColor("#555555").text(doc.rationale);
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
      "Content-Disposition": `attachment; filename="hinge-question-${id.slice(0, 8)}.pdf"`,
    },
  });
}
