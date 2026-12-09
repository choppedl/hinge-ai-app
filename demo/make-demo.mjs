// Генератор демо-файлов demo.docx, demo.pptx, demo.pdf (одноразовый, запуск: node demo/make-demo.mjs)
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import JSZip from "jszip";
import { writeFile } from "fs/promises";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const dir = dirname(fileURLToPath(import.meta.url));

const paragraphs = [
  "Физика, 7 класс. Тема: плотность вещества. Понятие перед изучением: расчёт массы по плотности и объёму.",
  "",
  "Плотность показывает, какая масса вещества приходится на единицу объёма: ρ = m / V.",
  "Единица плотности в СИ — кг/м³. Например, плотность воды 1000 кг/м³: 1 кубический метр воды имеет массу 1000 кг.",
  "Тело из вещества с большой плотностью при том же объёме тяжелее: свинец (11300 кг/м³) тяжелее алюминия (2700 кг/м³) при равном объёме.",
  "Из формулы ρ = m/V следует: m = ρ·V и V = m/ρ. Это позволяет найти массу, зная плотность и объём, и наоборот.",
  "Плотность — свойство вещества, а не формы или размера предмета: гвоздь и слиток из одного железа имеют одну плотность.",
  "Типичные затруднения: путают плотность и массу; забывают переводить г/см³ в кг/м³; делят объём на плотность вместо умножения.",
  "Вопрос для контроля: что ученик должен понимать, чтобы на следующем уроке решать задачи на расчёт массы по плотности?",
];

// --- DOCX ---
const doc = new Document({
  sections: [
    {
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Плотность вещества (материал урока)")] }),
        ...paragraphs.filter(Boolean).map((t) => new Paragraph({ children: [new TextRun(t)] })),
      ],
    },
  ],
});
await writeFile(join(dir, "demo.docx"), await Packer.toBuffer(doc));
console.log("demo.docx ok");

// --- PPTX (минимальный валидный пакет: один слайд = slideN.xml с <a:t>) ---
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slideXml = (title, lines) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/>
<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${esc(title)}</a:t></a:r></a:p></p:txBody></p:sp>
<p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/>
<p:txBody><a:bodyPr/><a:lstStyle/>${lines.map((l) => `<a:p><a:r><a:t>${esc(l)}</a:t></a:r></a:p>`).join("")}</p:txBody></p:sp>
</p:spTree></p:cSld></p:sld>`;

const slides = [
  ["Биология, 6 класс. Фотосинтез", ["Тема: фотосинтез. Понятие перед изучением: роль света в фотосинтезе."]],
  ["Что такое фотосинтез", [
    "Фотосинтез — процесс, при котором растение создаёт органические вещества из воды и углекислого газа.",
    "Происходит в хлоропластах при участии хлорофилла и солнечного света.",
    "Уравнение кратко: вода + углекислый газ + свет → глюкоза + кислород.",
  ]],
  ["Роль света", [
    "Свет — источник энергии для фотосинтеза.",
    "Без света фотосинтез останавливается: на свету растение выделяет кислород, в темноте — нет.",
    "Опыт: одно растение в свету, другое в тёмном шкафу; газообразование различается.",
  ]],
  ["Типичные затруднения", [
    "Считают, что растение питается только «из земли».",
    "Не различают дыхание и фотосинтез.",
    "Думают, что фотосинтез идёт круглосуточно.",
  ]],
  ["Вопрос для контроля", ["Что ученик должен понимать, чтобы изучить роль света в фотосинтезе?"]],
];

const [title1, ...rest] = slides;
const zip = new JSZip();
zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("\n")}
</Types>`);
zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`);
zip.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("")}</p:sldIdLst>
</p:presentation>`);
zip.file("ppt/_rels/presentation.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${slides.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("\n")}
</Relationships>`);
slides.forEach(([t, lines], i) => zip.file(`ppt/slides/slide${i + 1}.xml`, slideXml(t, lines)));
await writeFile(join(dir, "demo.pptx"), await zip.generateAsync({ type: "nodebuffer" }));
console.log("demo.pptx ok");
void title1;

// --- PDF (pdfkit + Roboto из lib/fonts) ---
const { default: PDFDocument } = await import("pdfkit");
// compress:false: парсер pdf-parse (старый pdf.js) спотыкается о сжатые xref-таблицы pdfkit
const pdf = new PDFDocument({ size: "A4", margin: 50, compress: false });
pdf.registerFont("Regular", join(dir, "..", "lib", "fonts", "Roboto-Regular.ttf"));
pdf.registerFont("Bold", join(dir, "..", "lib", "fonts", "Roboto-Medium.ttf"));
pdf.registerFont("Italic", join(dir, "..", "lib", "fonts", "Roboto-Italic.ttf"));
pdf.font("Bold").fontSize(16).text("История, 6 класс. Тема: Крещение Руси");
pdf.font("Italic").fontSize(11).fillColor("#555555").text("Понятие перед изучением: причины принятия христианства на Руси");
pdf.font("Regular").fontSize(11).fillColor("#111111");
pdf.moveDown().text("К концу X века Русь объединила племена восточных славян. Князь Владимир искал единую религию, которая укрепила бы государство и связи с соседями.");
pdf.text("В 988 году Владимир принял христианство из Византии и крестил Киевлян в Днепре. Выбор Византии объяснялся торговыми и культурными связями, а также союзом с империей.");
pdf.text("Принятие христианства изменило культуру: появились письменность, каменные храмы, иконопись, укрепилась власть князя.");
pdf.text("Типичные затруднения: путают даты 988 и 1147; считают, что христианство пришло «из Рима»; смешивают крещение Руси и поход на Византию.");
pdf.font("Bold").text("Вопрос для контроля: что нужно понимать, чтобы объяснить причины выбора христианства?");
pdf.end();
const pdfChunks = [];
const { promise: pdfDone, resolve: pdfResolve, reject: pdfReject } = Promise.withResolvers();
pdf.on("data", (c) => pdfChunks.push(c));
pdf.on("end", () => pdfResolve());
pdf.on("error", pdfReject);
await pdfDone;
await writeFile(join(dir, "demo.pdf"), Buffer.concat(pdfChunks));
console.log("demo.pdf ok");
