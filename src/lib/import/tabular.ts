import * as XLSX from "@e965/xlsx";
import type { Definition, Question, Section, Type } from "../form";
import type { Block } from "./blocks";
import { guess } from "./classify";

const XLSFORM: Record<string, Type> = {
  text: "text", integer: "integer", decimal: "decimal", date: "date", time: "time", datetime: "datetime",
  select_one: "select_one", select_multiple: "select_multiple", geopoint: "gps", image: "photo", audio: "audio",
  video: "video", file: "file", barcode: "barcode", calculate: "calculate", note: "note", acknowledge: "consent", start_geopoint: "gps",
};
type Row = Record<string, any>;
const lower = (rows: Row[]) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase().trim(), v])));
const pick = (r: Row, ...keys: RegExp[]) => {
  for (const re of keys) { const k = Object.keys(r).find((x) => re.test(x)); if (k && String(r[k]).trim()) return String(r[k]).trim(); }
  return "";
};

function xlsForm(survey: Row[], choices: Row[], title: string): Definition {
  const lists: Record<string, { value: string; label: string }[]> = {};
  for (const c of choices) {
    const list = pick(c, /^list[_ ]name$/);
    if (list) (lists[list] ??= []).push({ value: pick(c, /^name$/, /^value$/), label: pick(c, /^label/, /^name$/) });
  }
  const sections: Section[] = [];
  let current: Section | null = null;
  const section = (t: string, repeatable = false) => { current = { title: t, repeatable, questions: [] }; sections.push(current); };
  for (const r of survey) {
    const [kind, list] = pick(r, /^type$/).replace(/^select one/, "select_one").replace(/^begin[_ ]/, "begin_").replace(/^end[_ ]/, "end_").split(/\s+/);
    const name = pick(r, /^name$/), label = pick(r, /^label/);
    if (kind === "begin_group" || kind === "begin_repeat") { section(label || name, kind === "begin_repeat"); continue; }
    if (kind.startsWith("end_")) { current = null; continue; }
    const type = XLSFORM[kind];
    if (!type) continue;
    if (!current) section("Informations générales");
    const relevant = pick(r, /^relevant$/).match(/^(?:selected\()?\$\{(\w+)\}\s*,?\s*(!=|=|>|<)?\s*'?([^')]*)'?\)?$/);
    current!.questions.push({
      name, label: label || name, type, required: /^(yes|true|oui|true\(\))$/i.test(pick(r, /^required$/)),
      hint: pick(r, /^hint/) || undefined, choices: list ? lists[list] : undefined,
      calculation: pick(r, /^calculation$/) || undefined,
      visibleIf: relevant ? { question: relevant[1], op: (relevant[2] as any) ?? "=", value: relevant[3] } : null,
    });
  }
  return { title, sections: sections.filter((s) => s.questions.length) };
}

const TYPE_WORDS: [RegExp, Type][] = [
  [/multi|plusieurs/, "select_multiple"], [/oui.*non|bool/, "yes_no"], [/liste|déroul/, "dropdown"], [/choix|unique/, "select_one"],
  [/entier/, "integer"], [/déci|num|nombre/, "decimal"], [/date/, "date"], [/heure/, "time"], [/photo|image/, "photo"],
  [/gps|géo/, "gps"], [/signature/, "signature"], [/long|paragraphe/, "long_text"], [/texte/, "text"],
];

/** Classeur Excel ou CSV : XLSForm, liste de questions, ou tableau de données (une colonne = une question). */
export function fromWorkbook(data: Buffer, isCsv: boolean, title: string): Definition | Block[] {
  const wb = isCsv ? XLSX.read(new TextDecoder(isUtf8(data) ? "utf-8" : "windows-1252").decode(data), { type: "string", raw: true }) : XLSX.read(data);
  const sheet = (n: string) => wb.SheetNames.find((s) => s.toLowerCase() === n);
  const rowsOf = (n: string) => lower(XLSX.utils.sheet_to_json<Row>(wb.Sheets[n], { defval: "", raw: false }));
  const survey = sheet("survey");
  if (survey) {
    const settings = sheet("settings");
    return xlsForm(rowsOf(survey), sheet("choices") ? rowsOf(sheet("choices")!) : [], (settings && pick(rowsOf(settings)[0] ?? {}, /form_title/)) || title);
  }

  const sections: Section[] = [];
  const blocks: Block[] = [];
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], { header: 1, defval: "", raw: false, blankrows: false })
      .map((r) => r.map((c) => String(c).trim()));
    if (!grid.length) continue;
    const headAt = grid.findIndex((r) => r.some((c) => /^(questions?|libell[ée]s?|intitul[ée]s?)$/i.test(c)));
    if (headAt >= 0) {
      const head = grid[headAt].map((h) => h.toLowerCase());
      const col = (re: RegExp) => head.findIndex((h) => re.test(h));
      const q = col(/^(questions?|libell|intitul)/), t = col(/type/), c = col(/choix|r[ée]ponses|modalit|options/), s = col(/section|rubrique|partie/), o = col(/oblig|requis/);
      let current: Section | undefined;
      for (const r of grid.slice(headAt + 1)) {
        if (!r[q]) { if (s >= 0 && r[s]) sections.push((current = { title: r[s], questions: [] })); continue; }
        const st = (s >= 0 && r[s]) || (current?.title ?? name);
        if (!current || current.title !== st) sections.push((current = { title: st, questions: [] }));
        const choices = c >= 0 && r[c] ? r[c].split(/\s*[;|\/\n]\s*|,\s+/).filter(Boolean).map((label) => ({ label, value: "" })) : undefined;
        const declared = t >= 0 ? TYPE_WORDS.find(([re]) => re.test(r[t].toLowerCase()))?.[1] : undefined;
        const type = declared ?? (choices ? (choices.length === 2 && /oui/i.test(r[c]) ? "yes_no" : "select_one") : guess(r[q]));
        current.questions.push({ name: "", label: r[q], type, choices, required: o >= 0 && /oui|yes|1|x|vrai/i.test(r[o]) });
      }
      continue;
    }
    const [head, ...body] = grid;
    if (head.filter(Boolean).length >= 3) {
      const questions: Question[] = [];
      head.forEach((label, i) => {
        if (!label) return;
        const values = body.map((r) => r[i]).filter(Boolean);
        const distinct = [...new Set(values)];
        let type = guess(label);
        let choices: Question["choices"];
        if (values.length >= 4 && distinct.length <= 8 && distinct.length <= values.length / 2 && distinct.some((v) => !/^-?[\d\s.,]+$/.test(v))) {
          choices = distinct.map((label) => ({ label, value: "" }));
          type = distinct.length === 2 && distinct.every((v) => /^(oui|non)$/i.test(v)) ? "yes_no" : "select_one";
        } else if (type === "text" && values.length && values.every((v) => /^-?\d+$/.test(v))) type = "integer";
        questions.push({ name: "", label, type, choices, required: false });
      });
      sections.push({ title: name, questions });
    } else {
      // mise en page libre : analysée comme un document
      blocks.push({ kind: "heading", text: name });
      for (const r of grid) blocks.push({ kind: "line", text: r.filter(Boolean).join(" : ") });
    }
  }
  return sections.length ? { title, sections } : blocks;
}

function isUtf8(b: Buffer) { try { new TextDecoder("utf-8", { fatal: true }).decode(b); return true; } catch { return false; } }
