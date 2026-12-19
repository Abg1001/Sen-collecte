import { HttpError } from "../api";
import { normalize, type Definition } from "../form";
import { definitionSchema } from "../schemas";
import { aiEnabled, aiExtract } from "./ai";
import type { Block } from "./blocks";
import { classify } from "./classify";
import { docBlocks, docxBlocks, htmlBlocks, ocr, odtBlocks, pdfBlocks, rtfText, textBlocks } from "./documents";
import { fromWorkbook } from "./tabular";

export const MIME: Record<string, string> = {
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text", rtf: "application/rtf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel", ods: "application/vnd.oasis.opendocument.spreadsheet", csv: "text/csv", txt: "text/plain", md: "text/markdown",
  html: "text/html", htm: "text/html", json: "application/json", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
};

export async function importFile(filename: string, data: Buffer): Promise<{ definition: Definition; method: string; warnings: string[] }> {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const mime = MIME[ext];
  if (!mime) throw new HttpError(415, `Format .${ext} non pris en charge. Exportez le document en PDF, Word ou Excel.`);
  const fallback = filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  const warnings: string[] = [];
  let blocks: Block[] = [];
  let direct: Definition | undefined;
  let method = "Analyse automatique";
  try {
    if (ext === "json") direct = JSON.parse(data.toString("utf8"));
    else if (["xlsx", "xls", "ods", "csv"].includes(ext)) {
      const r = fromWorkbook(data, ext === "csv", fallback);
      if (Array.isArray(r)) blocks = r; else direct = r;
    } else if (ext === "docx") blocks = await docxBlocks(data);
    else if (ext === "doc") blocks = await docBlocks(data);
    else if (ext === "odt") blocks = await odtBlocks(data);
    else if (ext === "rtf") blocks = textBlocks(rtfText(data));
    else if (ext === "html" || ext === "htm") blocks = htmlBlocks(data.toString("utf8"));
    else if (ext === "txt" || ext === "md") blocks = textBlocks(data.toString("utf8"));
    else if (ext === "pdf") {
      const r = await pdfBlocks(data);
      blocks = r.blocks;
      if (r.scanned) { method = "Lecture optique (OCR)"; warnings.push("Document numérisé : relisez attentivement, la lecture optique peut se tromper."); }
    } else {
      blocks = await ocr([data]);
      method = "Lecture optique (OCR)";
      warnings.push("Photo ou image : relisez attentivement, la lecture optique peut se tromper.");
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error(e);
    throw new HttpError(422, "Fichier illisible, protégé ou endommagé.");
  }

  let definition: Definition | undefined;
  if (aiEnabled() && ext !== "json") {
    try { definition = definitionSchema.parse(normalize(await aiExtract(data, mime, blocks))) as Definition; method = "Analyse par IA"; }
    catch (e) { console.error(e); warnings.push("L'analyse par IA a échoué : l'analyse automatique a été utilisée."); }
  }
  if (!definition) {
    const parsed = definitionSchema.safeParse(normalize(direct ?? classify(blocks, fallback)));
    if (!parsed.success) throw new HttpError(422, "Aucune structure de questionnaire exploitable n'a été trouvée.");
    definition = parsed.data as Definition;
  }
  if (!definition.sections.some((s) => s.questions.length)) throw new HttpError(422, "Aucune question détectée dans ce document.");
  return { definition, method, warnings };
}
