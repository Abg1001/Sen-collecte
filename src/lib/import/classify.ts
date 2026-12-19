import type { Choice, Definition, Question, Section, Type } from "../form";
import type { Block } from "./blocks";

const BOX = /[☐□▢❑❒○◯⚪⬜☑☒]|\[\s*\]|\(\s{1,3}\)/;
const BOX_G = new RegExp(BOX.source, "g");
const BLANK = /(\.{3,}|…+|_{3,})/g;
const NUMBERING = /^\s*(?:q(?:uestion)?\s*)?\d+(?:\.\d+)*\s*[.)\-:/°]?\s+|^\s*[a-z][.)]\s+/i;
const BULLET = /^\s*[-–•▪◦*➢✓]\s+/;
/** « A. IDENTIFICATION », « B) Habitat », « A.1 Localisation », « II. Santé » : code du groupe + titre. */
export const CODED = /^((?:[A-Z]|[IVX]{1,5})(?:\.\d{1,2})?)(?:\s*[.)\-:]\s+|(?<=\d)\s+)(\S.*)$/;
const CAPS_TITLE = /^(?:[A-Z]|[IVX]{1,5})(?:\.\d{1,2})?\s*[.)\-:]\s+[A-ZÀ-Ü][A-ZÀ-Ü0-9\s'’,\-/&()]{3,}$/;
export function parseHeading(text: string): { code?: string; title: string } {
  const t = text.replace(/^(?:section|partie|module|chapitre|volet|rubrique)\s+/i, "").trim();
  const m = CODED.exec(t);
  if (!m) return { title: t };
  let title = m[2].trim();
  if (title === title.toUpperCase() && title.length > 3) title = title.charAt(0) + title.slice(1).toLowerCase();
  return { code: m[1], title };
}
const SECTION = /^(?:section|partie|module|chapitre|volet|rubrique)\b|^[IVX]{1,5}\s*[.)\-:]\s+\S/i;

const clean = (s: string) => s.replace(BLANK, " ").replace(BOX_G, " ").replace(/\s+/g, " ").replace(/\s*:\s*$/, "").trim();
const choice = (label: string): Choice => ({ label: clean(label), value: "" });

/** Devine le type à partir du libellé. */
export function guess(label: string): Type {
  const l = label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/signature|emargement/.test(l)) return "signature";
  if (/consent|acceptez[- ]vous de (participer|repondre)/.test(l)) return "consent";
  if (/\bphoto/.test(l)) return "photo";
  if (/\baudio\b|enregistrement vocal/.test(l)) return "audio";
  if (/\bvideo\b/.test(l)) return "video";
  if (/\bgps\b|geolocalisation|coordonnees geo|position geographique|latitude|longitude/.test(l)) return "gps";
  if (/code[- ]barres?|qr ?code/.test(l)) return "barcode";
  if (/date et heure/.test(l)) return "datetime";
  if (/\bdate\b|ne\(?e?\)? le\b/.test(l)) return "date";
  if (/^heure\b|\bheure (de|du|d')/.test(l)) return "time";
  if (/observation|commentaire|description|decrivez|expliquez|precisez|remarque|suggestion/.test(l)) return "long_text";
  if (/^(nombre|combien|age\b)|\bnombre d|\bage\b|\bquantite\b|effectif/.test(l)) return "integer";
  if (/montant|revenu|superficie|surface|distance|poids|longueur|largeur|hauteur|prix|cout|depense|\(fcfa|\(m2|\(km/.test(l)) return "decimal";
  return "text";
}

/** Reconnaît une question oui/non ou « cochez plusieurs ». */
function finish(q: Question): Question {
  const l = q.label.toLowerCase();
  if (q.choices?.length && q.type !== "matrix") {
    const labels = q.choices.map((c) => c.label.toLowerCase());
    if (labels.length === 2 && labels.includes("oui") && labels.includes("non")) return { ...q, type: q.type === "consent" ? "consent" : "yes_no", choices: undefined };
    const many = /plusieurs|cochez toutes|choix multiples?|lesquel(le)?s/.test(l);
    return { ...q, type: many ? "select_multiple" : q.choices.length > 8 ? "dropdown" : "select_one" };
  }
  return q;
}

function question(label: string, type?: Type): Question {
  const required = /\*\s*$|\(obligatoire\)/i.test(label);
  const hint = label.match(/\(([^()]{8,})\)\s*[?:]?\s*$/)?.[1];
  const text = clean(label.replace(/\*\s*$|\(obligatoire\)/gi, ""));
  return { name: "", label: text, type: type ?? guess(text), required, hint: hint && /cochez|préciser|indiquer|choix/i.test(hint) ? hint : undefined };
}

/** « Sexe : ☐ M ☐ F » ou « Sexe : M / F » → libellé + choix. */
function inline(line: string): Question | null {
  if (BOX.test(line)) {
    const parts = line.split(BOX_G);
    const after = parts.slice(1).map(clean).filter(Boolean);
    if (parts[0].trim() && after.length >= 2) return finish({ ...question(parts[0]), choices: after.map(choice) });
  }
  const yn = line.match(/^(.*?)[\s:?(]+oui\s*(?:\/|ou|-|,)\s*non\)?\s*[.…_]*$/i);
  if (yn?.[1].trim()) return { ...question(yn[1] + (line.includes("?") ? " ?" : "")), type: guess(yn[1]) === "consent" ? "consent" : "yes_no" };
  const slash = line.match(/^(.+?)\s*[:?]\s*([^:?/.]{1,30}(?:\s*\/\s*[^:?/.]{1,30})+)\s*$/);
  if (slash) return finish({ ...question(slash[1]), choices: slash[2].split("/").map(choice) });
  return null;
}

function fromTable(rows: string[][]): Question[] {
  const grid = rows.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim())).filter((r) => r.some(Boolean));
  if (!grid.length) return [];
  const [head, ...body] = grid;
  const emptyCell = (c: string) => !clean(c);
  const width = Math.max(...grid.map((r) => r.length));

  // Tableau à cocher : en-tête = réponses, première colonne = lignes
  if (width >= 3 && body.length && head.slice(1).every(Boolean) && body.every((r) => r[0] && r.slice(1).every(emptyCell)) && head.slice(1).every((h) => h.length < 30)) {
    return [{ name: "", label: head[0] || "Tableau", type: "matrix", required: false, rows: body.map((r) => clean(r[0])), choices: head.slice(1).map(choice) }];
  }
  // Fiche « libellé | case vide »
  if (width === 2) {
    return grid.filter((r) => clean(r[0] ?? "")).map((r) => {
      const found = inline(`${r[0].replace(/\s*:\s*$/, "")} : ${r[1] ?? ""}`);
      return found?.choices || found?.type === "yes_no" ? found : question(r[0]);
    });
  }
  // Liste « N° | Question | Réponse »
  const col = head.findIndex((h) => /question|libell|intitul/i.test(h));
  if (col >= 0) return body.filter((r) => clean(r[col] ?? "")).map((r) => inline(r[col]) ?? question(r[col]));
  // Grille à remplir : une colonne = une question
  return head.filter((h) => clean(h) && !/^n[°o]?$/i.test(h)).map((h) => question(h));
}

export function classify(blocks: Block[], fallbackTitle: string): Definition {
  let title = "";
  const intro: string[] = [];
  const sections: Section[] = [];
  let current: Section | null = null;
  let last: Question | null = null;
  let collecting = false; // les lignes suivantes sont les choix de « last »

  const section = (t: string) => { const h = parseHeading(t); if (h.code) { current = { code: h.code, title: clean(h.title) || t, questions: [] }; sections.push(current); last = null; collecting = false; return; } current = { title: clean(t.replace(NUMBERING, "").replace(/^(?:section|partie|module|chapitre|volet|rubrique)\s*[\w]{0,4}\s*[:.\-–)]\s*/i, "")) || t, questions: [] }; sections.push(current); last = null; collecting = false; };
  const add = (q: Question) => { if (!q.label) return; if (!current) section("Informations générales"); current!.questions.push(q); last = q; collecting = false; };
  const addChoice = (label: string) => {
    if (!last || !clean(label)) return;
    last.choices = [...(last.choices ?? []), choice(label)];
    collecting = true;
  };

  for (const b of blocks) {
    if (b.kind === "title") { if (!title) title = b.text.trim(); else section(b.text); continue; }
    if (b.kind === "heading") { section(b.text); continue; }
    if (b.kind === "table") {
      // un tableau qui suit une question avec une ligne de titres la complète
      const qs = fromTable(b.rows);
      if (qs.length === 1 && qs[0].type === "matrix" && last && !(last as Question).choices) {
        current!.questions.pop(); qs[0].label = (last as Question).label;
      }
      qs.forEach(add);
      last = null;
      continue;
    }

    const raw = b.text.replace(/\t/g, "  ").trim();
    if (!raw) continue;
    const numbered = NUMBERING.test(raw);
    const body = raw.replace(NUMBERING, "").replace(BULLET, "").trim();
    if (!body) continue;
    const startsBox = new RegExp(`^(?:${BOX.source})`).test(body);

    if (startsBox) { body.split(BOX_G).forEach(addChoice); continue; }
    const found = inline(body);
    if (found) { add(found); continue; }
    if ((SECTION.test(raw) || CAPS_TITLE.test(raw)) && raw.length < 90 && !/[?…]|\.{3}|_{3}/.test(raw)) { section(raw); continue; }
    if (!title && !current && !numbered && raw === raw.toUpperCase() && raw.length < 120) { title = raw; continue; }
    if (raw.length > 3 && raw.length < 80 && raw === raw.toUpperCase() && /[A-ZÀ-Ü]{4}/.test(raw) && !/[:?…_]/.test(raw)) { section(raw); continue; }

    const blank = /(\.{3,}|…|_{3,})/.test(body);
    const asks = /[?:]\s*(\([^)]*\))?\s*\*?$/.test(body) || blank;
    const listLike = BULLET.test(raw) || (b.list && !asks) || (collecting && !asks && (!numbered || /^\s*[A-Za-z][.)]\s+/.test(raw)) && body.length < 60);
    const awaiting = last !== null && !(last as Question).rows && /[?:]|cochez|choix|laquelle|lequel|quel/i.test((last as Question).label + ((last as Question).hint ?? "") + "|" + (collecting ? ":" : ""));
    if (listLike && !asks && (collecting || awaiting || BULLET.test(raw)) && last) { addChoice(body); continue; }

    // plusieurs champs sur la même ligne : « Nom : ……  Prénom : …… »
    const fields = body.split(/(?<=\.{3,}|…|_{3,})\s+(?=\p{Lu})/u).filter((p) => clean(p));
    if (fields.length > 1) { fields.forEach((f) => add(question(f))); continue; }

    if (asks || numbered || b.list) { add(question(body)); collecting = /:\s*$/.test(raw.trim()) && !/_{3}|\.{3}|…/.test(raw); if (/[?:]\s*(\([^)]*\))?\s*\*?$/.test(body) && last) (last as Question).hint ??= undefined; continue; }
    if (!current) intro.push(body);
    else if (body.length < 60 && !/[.!]$/.test(body) && (current as Section).questions.length) section(body);
    else add({ name: "", label: body, type: "note", required: false });
  }

  // une question terminée par « : » puis suivie de choix a gardé son libellé avec « ? » ou « : »
  for (const s of sections) s.questions = s.questions.map(finish);
  const kept = sections.filter((s) => s.questions.length);
  if (!title) title = fallbackTitle;
  return { title: title.slice(0, 200), instructions: intro.join("\n").slice(0, 4000) || undefined, sections: kept };
}
