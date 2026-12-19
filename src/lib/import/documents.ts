import path from "node:path";
import JSZip from "jszip";
import mammoth from "mammoth";
import { parse, type HTMLElement } from "node-html-parser";
import type { Block } from "./blocks";

export const textBlocks = (text: string): Block[] =>
  text.split(/\r?\n/).map((l) => {
    const md = l.match(/^(#{1,3})\s+(.*)/);
    return md ? { kind: md[1].length === 1 ? "title" : "heading", text: md[2] } : { kind: "line", text: l };
  });

function walk(root: HTMLElement): Block[] {
  const out: Block[] = [];
  const text = (e: HTMLElement) => e.structuredText.replace(/\s*\n\s*/g, " ").trim();
  const visit = (e: HTMLElement, inList = false) => {
    const tag = e.rawTagName?.toLowerCase();
    if (tag === "table") {
      out.push({ kind: "table", rows: e.querySelectorAll("tr").map((tr) => tr.querySelectorAll("td,th").map(text)) });
    } else if (tag === "h1") out.push({ kind: "title", text: text(e) });
    else if (/^h[2-6]$/.test(tag ?? "")) out.push({ kind: "heading", text: text(e) });
    else if (tag === "p") out.push({ kind: "line", text: text(e), list: inList });
    else if (tag === "li") {
      const own = e.childNodes.filter((c) => !/^(ul|ol)$/i.test((c as HTMLElement).rawTagName ?? "")).map((c) => c.text).join("").trim();
      if (own) out.push({ kind: "line", text: own, list: true });
      e.childNodes.filter((c) => /^(ul|ol)$/i.test((c as HTMLElement).rawTagName ?? "")).forEach((c) => visit(c as HTMLElement, true));
    } else e.childNodes.forEach((c) => (c as HTMLElement).rawTagName && visit(c as HTMLElement, inList || tag === "ul" || tag === "ol"));
  };
  visit(root);
  return out;
}

export const htmlBlocks = (html: string) => walk(parse(html));

export async function docxBlocks(data: Buffer): Promise<Block[]> {
  const { value } = await mammoth.convertToHtml({ buffer: data }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Titre'] => h1:fresh"], convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
  return htmlBlocks(value);
}

export async function docBlocks(data: Buffer): Promise<Block[]> {
  const { default: WordExtractor } = await import("word-extractor");
  return textBlocks((await new WordExtractor().extract(data)).getBody());
}

export async function odtBlocks(data: Buffer): Promise<Block[]> {
  const xml = await (await JSZip.loadAsync(data)).file("content.xml")!.async("string");
  return htmlBlocks(xml
    .replace(/<text:h [^>]*>/g, "<h2>").replace(/<\/text:h>/g, "</h2>")
    .replace(/<text:p[^>]*\/>/g, "").replace(/<text:p[^>]*>/g, "<p>").replace(/<\/text:p>/g, "</p>")
    .replace(/<text:(tab|s)[^>]*\/>/g, " ").replace(/<table:table [^>]*>/g, "<table>").replace(/<\/table:table>/g, "</table>")
    .replace(/<table:table-row[^>]*>/g, "<tr>").replace(/<\/table:table-row>/g, "</tr>")
    .replace(/<table:table-cell[^>]*\/>/g, "<td></td>").replace(/<table:table-cell[^>]*>/g, "<td>").replace(/<\/table:table-cell>/g, "</td>")
    .replace(/<text:list(-item)?[^>]*>|<\/text:list(-item)?>/g, ""));
}

export const rtfText = (data: Buffer) => data.toString("latin1")
  .replace(/\{\\(\*|fonttbl|colortbl|stylesheet|info|pict)(?:[^{}]|\{[^{}]*\})*\}/g, "")
  .replace(/\\(par|line|row)\b ?/g, "\n").replace(/\\(tab|cell)\b ?/g, "  ")
  .replace(/\\'([0-9a-f]{2})/gi, (_, h) => new TextDecoder("windows-1252").decode(Uint8Array.of(parseInt(h, 16))))
  .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
  .replace(/\\[a-z]+-?\d* ?|[{}]/gi, "");

/** OCR en français, avec les données de langue installées localement (aucun envoi sur Internet). */
export async function ocr(images: Buffer[]): Promise<Block[]> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("fra", 1, {
    langPath: path.join(process.cwd(), "node_modules/@tesseract.js-data/fra/4.0.0_best_int"), cacheMethod: "none", gzip: true,
  });
  try {
    const out: Block[] = [];
    for (const image of images) out.push(...textBlocks((await worker.recognize(image)).data.text));
    return out;
  } finally { await worker.terminate(); }
}

export async function pdfBlocks(data: Buffer): Promise<{ blocks: Block[]; scanned: boolean }> {
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const blocks: Block[] = [];
  let chars = 0;
  const pages = Math.min(pdf.numPages, 40);
  for (let n = 1; n <= pages; n++) {
    const items = (await (await pdf.getPage(n)).getTextContent()).items as { str: string; transform: number[]; width: number; height: number }[];
    const lines: { y: number; h: number; parts: typeof items }[] = [];
    for (const it of items.filter((i) => i.str.trim())) {
      const y = it.transform[5];
      const line = lines.find((l) => Math.abs(l.y - y) < 4);
      if (line) line.parts.push(it); else lines.push({ y, h: it.height, parts: [it] });
    }
    lines.sort((a, b) => b.y - a.y);
    let table: string[][] = [];
    const flush = () => { if (table.length >= 2) blocks.push({ kind: "table", rows: table }); else table.forEach((r) => blocks.push({ kind: "line", text: r.join("  ") })); table = []; };
    for (const line of lines) {
      line.parts.sort((a, b) => a.transform[4] - b.transform[4]);
      const cells: string[] = [];
      let end = -Infinity;
      for (const p of line.parts) {
        if (p.transform[4] - end > 40) cells.push(p.str.trim()); else cells[cells.length - 1] += (p.transform[4] - end > 1 ? " " : "") + p.str;
        end = p.transform[4] + p.width;
      }
      chars += cells.join("").length;
      if (cells.length >= 2) table.push(cells); else { flush(); blocks.push({ kind: line.h >= 15 ? "title" : "line", text: cells[0] }); }
    }
    flush();
  }
  if (chars > 40 * pages) return { blocks, scanned: false };

  const images: Buffer[] = [];
  for (let n = 1; n <= Math.min(pages, 15); n++)
    images.push(Buffer.from(await renderPageAsImage(new Uint8Array(data), n, { canvasImport: () => import("@napi-rs/canvas"), scale: 2.5 })));
  return { blocks: await ocr(images), scanned: true };
}
